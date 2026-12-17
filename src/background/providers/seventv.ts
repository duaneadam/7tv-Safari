import { decimalToCssRgba } from '../../domain/color';
import type { Author, ChannelRef, Emote, EmoteScope, EmoteSet, RasterSource } from '../../domain/emote';
import { sanitizeImageUrl } from '../../domain/providers';
import { RpcCallError, type HttpClient } from '../http';
import type { RemoteProviderAdapter } from './types';

const SEVENTV_GLOBAL_URL = 'https://7tv.io/v3/emote-sets/global';
const SEVENTV_USER_URL = (channelId: string) => `https://7tv.io/v3/users/twitch/${channelId}`;
const SEVENTV_SET_URL = (setId: string) => `https://7tv.io/v3/emote-sets/${setId}`;

const VALID_SET_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SCALE_FILE_RE = /^(\d+(?:\.\d+)?)x\.[A-Za-z0-9]+$/i;

const ACTIVE_ZERO_WIDTH_FLAG = 1; // bit 0 on ActiveEmote.flags (NEVER bit 8 which is Pending)
const DATA_ZERO_WIDTH_FLAG = 256; // bit 8 on EmoteData.flags

interface SevenTvHostFile {
  readonly name?: unknown;
  readonly static_name?: unknown;
  readonly width?: unknown;
  readonly height?: unknown;
  readonly format?: unknown;
}

interface SevenTvHost {
  readonly url?: unknown;
  readonly files?: unknown;
}

interface SevenTvOwner {
  readonly username?: unknown;
  readonly display_name?: unknown;
  readonly style?: { readonly color?: unknown } | null;
}

interface SevenTvEmoteData {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly flags?: unknown;
  readonly owner?: SevenTvOwner | null;
  readonly host?: SevenTvHost | null;
}

interface SevenTvActiveEmote {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly flags?: unknown;
  readonly data?: SevenTvEmoteData | null;
}

interface SevenTvEmoteSetResponse {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly emotes?: unknown;
}

interface SevenTvUserResponse {
  readonly emote_set?: SevenTvEmoteSetResponse | null;
  readonly emote_set_id?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPositiveNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function toIntFlag(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function fileMatchesFormat(file: SevenTvHostFile, formats: readonly string[]): boolean {
  if (typeof file.format === 'string') {
    return formats.includes(file.format.toUpperCase());
  }
  if (typeof file.name === 'string') {
    const lower = file.name.toLowerCase();
    return formats.some((fmt) => lower.endsWith(`.${fmt.toLowerCase()}`));
  }
  return false;
}

function extractSevenTvAuthor(owner: SevenTvOwner | null | undefined): Author | null {
  if (!isRecord(owner)) {
    return null;
  }
  const displayRaw =
    typeof owner.display_name === 'string' && owner.display_name.trim().length > 0
      ? owner.display_name.trim()
      : typeof owner.username === 'string' && owner.username.trim().length > 0
        ? owner.username.trim()
        : '';
  if (displayRaw.length === 0) {
    return null;
  }

  const rawColor = isRecord(owner.style) && typeof owner.style.color === 'number'
    ? owner.style.color
    : null;
  return {
    displayName: displayRaw,
    color: decimalToCssRgba(rawColor),
  };
}

interface ExtractedImage {
  readonly width: number | null;
  readonly height: number | null;
  readonly sources: readonly RasterSource[];
  readonly staticUrl: string | null;
}

function extractSevenTvImage(host: SevenTvHost | null | undefined): ExtractedImage | null {
  if (!isRecord(host) || typeof host.url !== 'string' || !Array.isArray(host.files)) {
    return null;
  }

  const baseUrl = host.url.trim().replace(/\/+$/, '');
  if (baseUrl.length === 0) {
    return null;
  }

  const rawFiles = host.files.filter((file): file is SevenTvHostFile => isRecord(file));
  const webpFiles = rawFiles.filter((file) => fileMatchesFormat(file, ['WEBP']));
  const selectedFiles =
    webpFiles.length > 0
      ? webpFiles
      : rawFiles.filter((file) => fileMatchesFormat(file, ['PNG', 'GIF']));

  const byScale = new Map<
    number,
    { source: RasterSource; width: number | null; height: number | null; staticUrl: string | null }
  >();

  for (const file of selectedFiles) {
    if (typeof file.name !== 'string') {
      continue;
    }
    const match = SCALE_FILE_RE.exec(file.name);
    if (!match) {
      continue;
    }
    const scale = Number(match[1]);
    if (!Number.isFinite(scale) || scale <= 0) {
      continue;
    }
    const url = sanitizeImageUrl(`${baseUrl}/${file.name}`, '7TV');
    if (url === null) {
      continue;
    }
    const staticUrl =
      typeof file.static_name === 'string' && file.static_name.trim().length > 0
        ? sanitizeImageUrl(`${baseUrl}/${file.static_name.trim()}`, '7TV')
        : null;
    if (!byScale.has(scale)) {
      byScale.set(scale, {
        source: { scale, url },
        width: toPositiveNumber(file.width),
        height: toPositiveNumber(file.height),
        staticUrl,
      });
    }
  }

  if (byScale.size === 0) {
    return null;
  }

  const entries = [...byScale.entries()].sort((a, b) => a[0] - b[0]);
  const sources = entries.map(([, entry]) => entry.source);
  const oneX = byScale.get(1);
  const lowestEntry = entries[0]?.[1];

  return {
    width: oneX?.width ?? null,
    height: oneX?.height ?? null,
    sources,
    staticUrl: oneX?.staticUrl ?? lowestEntry?.staticUrl ?? null,
  };
}

function normalizeSevenTvEmote(raw: unknown): Emote | null {
  if (!isRecord(raw)) {
    return null;
  }
  const ae = raw as SevenTvActiveEmote;
  const data = isRecord(ae.data) ? (ae.data as SevenTvEmoteData) : null;

  const id =
    typeof ae.id === 'string' && ae.id.length > 0
      ? ae.id
      : typeof data?.id === 'string' && data.id.length > 0
        ? data.id
        : null;
  const name = typeof ae.name === 'string' && ae.name.length > 0 ? ae.name : null;

  if (id === null || name === null || data === null) {
    return null;
  }

  const image = extractSevenTvImage(data.host);
  if (image === null) {
    return null;
  }

  const activeFlags = toIntFlag(ae.flags);
  const dataFlags = toIntFlag(data.flags);
  const zeroWidth =
    (activeFlags & ACTIVE_ZERO_WIDTH_FLAG) !== 0 ||
    (dataFlags & DATA_ZERO_WIDTH_FLAG) !== 0;

  const dataName = typeof data.name === 'string' && data.name.length > 0 ? data.name : null;
  const originalName = dataName !== null && dataName !== name ? dataName : null;

  return {
    key: `7TV:${id}`,
    id,
    provider: '7TV',
    name,
    originalName,
    author: extractSevenTvAuthor(data.owner),
    zeroWidth,
    insertText: name,
    image: {
      kind: 'raster',
      width: image.width,
      height: image.height,
      sources: image.sources,
      ...(image.staticUrl !== null ? { staticUrl: image.staticUrl } : {}),
    },
  };
}

export function normalizeSevenTvSet(
  rawSet: unknown,
  scope: EmoteScope,
  fallbackId: string,
  fallbackName: string,
): EmoteSet[] {
  if (!isRecord(rawSet)) {
    throw new RpcCallError({ code: 'malformed' });
  }
  const set = rawSet as SevenTvEmoteSetResponse;
  const rawEmotes = Array.isArray(set.emotes) ? set.emotes : [];
  const emotes: Emote[] = [];

  for (const item of rawEmotes) {
    const normalized = normalizeSevenTvEmote(item);
    if (normalized !== null) {
      emotes.push(normalized);
    }
  }

  if (emotes.length === 0) {
    return [];
  }

  const id = typeof set.id === 'string' && set.id.length > 0 ? set.id : fallbackId;
  const name =
    typeof set.name === 'string' && set.name.trim().length > 0 ? set.name.trim() : fallbackName;

  return [
    {
      id,
      provider: '7TV',
      scope,
      name,
      iconUrl: null,
      emotes,
    },
  ];
}

export const seventvProvider: RemoteProviderAdapter = {
  id: '7TV',

  async loadGlobal(http: HttpClient): Promise<EmoteSet[]> {
    const res = await http.getJson<SevenTvEmoteSetResponse>(SEVENTV_GLOBAL_URL);
    if (!res.ok) {
      throw new RpcCallError(res.error);
    }
    if (res.notFound) {
      return [];
    }
    return normalizeSevenTvSet(res.data, 'GLOBAL', '7tv-global', '7TV Global');
  },

  async loadChannel(http: HttpClient, channel: ChannelRef): Promise<EmoteSet[]> {
    const userRes = await http.getJson<SevenTvUserResponse>(SEVENTV_USER_URL(channel.id));
    if (!userRes.ok) {
      throw new RpcCallError(userRes.error);
    }
    if (userRes.notFound) {
      return [];
    }
    if (!isRecord(userRes.data)) {
      throw new RpcCallError({ code: 'malformed' });
    }

    const fallbackName = channel.displayName || channel.login || '7TV Channel';

    if (isRecord(userRes.data.emote_set)) {
      return normalizeSevenTvSet(
        userRes.data.emote_set,
        'CHANNEL',
        `7tv-channel-${channel.id}`,
        fallbackName,
      );
    }

    const emoteSetId = userRes.data.emote_set_id;
    if (typeof emoteSetId !== 'string' || !VALID_SET_ID_RE.test(emoteSetId)) {
      return [];
    }

    const setRes = await http.getJson<SevenTvEmoteSetResponse>(SEVENTV_SET_URL(emoteSetId));
    if (!setRes.ok) {
      throw new RpcCallError(setRes.error);
    }
    if (setRes.notFound) {
      return [];
    }

    return normalizeSevenTvSet(setRes.data, 'CHANNEL', emoteSetId, fallbackName);
  },
};
