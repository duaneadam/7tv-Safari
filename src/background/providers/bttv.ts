import {
  BTTV_ZERO_WIDTH_CODES,
  type Author,
  type ChannelRef,
  type Emote,
  type EmoteSet,
  type RasterSource,
} from '../../domain/emote';
import { sanitizeImageUrl } from '../../domain/providers';
import { RpcCallError, type HttpClient } from '../http';
import type { RemoteProviderAdapter } from './types';

const BTTV_GLOBAL_URL = 'https://api.betterttv.net/3/cached/emotes/global';
const BTTV_CHANNEL_URL = (channelId: string) =>
  `https://api.betterttv.net/3/cached/users/twitch/${channelId}`;

const VALID_EMOTE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const BTTV_SCALES = [1, 2, 3] as const;

interface BttvUser {
  readonly name?: unknown;
  readonly displayName?: unknown;
}

interface BttvEmote {
  readonly id?: unknown;
  readonly code?: unknown;
  readonly width?: unknown;
  readonly height?: unknown;
  readonly modifier?: unknown;
  readonly user?: BttvUser | null;
}

interface BttvChannelResponse {
  readonly channelEmotes?: unknown;
  readonly sharedEmotes?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPositiveNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function extractBttvUser(user: BttvUser | null | undefined): Author | null {
  if (!isRecord(user)) {
    return null;
  }
  const displayName =
    typeof user.displayName === 'string' && user.displayName.trim().length > 0
      ? user.displayName.trim()
      : typeof user.name === 'string' && user.name.trim().length > 0
        ? user.name.trim()
        : '';

  if (displayName.length === 0) {
    return null;
  }

  return {
    displayName,
    color: null,
  };
}

function buildBttvSources(id: string): RasterSource[] {
  const sources: RasterSource[] = [];
  for (const scale of BTTV_SCALES) {
    const url = sanitizeImageUrl(`https://cdn.betterttv.net/emote/${id}/${scale}x`, 'BTTV');
    if (url !== null) {
      sources.push({ scale, url });
    }
  }
  return sources;
}

function normalizeBttvEmote(raw: unknown, fallbackAuthor: Author | null): Emote | null {
  if (!isRecord(raw)) {
    return null;
  }
  const emote = raw as BttvEmote;

  if (emote.modifier === true) {
    return null;
  }

  const id = typeof emote.id === 'string' && VALID_EMOTE_ID_RE.test(emote.id) ? emote.id : null;
  const code = typeof emote.code === 'string' && emote.code.length > 0 ? emote.code : null;
  if (id === null || code === null) {
    return null;
  }

  const sources = buildBttvSources(id);
  if (sources.length === 0) {
    return null;
  }

  const author = extractBttvUser(emote.user) ?? fallbackAuthor;

  return {
    key: `BTTV:${id}`,
    id,
    provider: 'BTTV',
    name: code,
    originalName: null,
    author,
    zeroWidth: BTTV_ZERO_WIDTH_CODES.has(code),
    insertText: code,
    image: {
      kind: 'raster',
      width: toPositiveNumber(emote.width),
      height: toPositiveNumber(emote.height),
      sources,
    },
  };
}

export const bttvProvider: RemoteProviderAdapter = {
  id: 'BTTV',

  async loadGlobal(http: HttpClient): Promise<EmoteSet[]> {
    const res = await http.getJson<unknown[]>(BTTV_GLOBAL_URL);
    if (!res.ok) {
      throw new RpcCallError(res.error);
    }
    if (res.notFound) {
      return [];
    }
    if (!Array.isArray(res.data)) {
      throw new RpcCallError({ code: 'malformed' });
    }

    const emotes: Emote[] = [];
    for (const item of res.data) {
      const normalized = normalizeBttvEmote(item, null);
      if (normalized !== null) {
        emotes.push(normalized);
      }
    }

    if (emotes.length === 0) {
      return [];
    }

    return [
      {
        id: 'bttv-global',
        provider: 'BTTV',
        scope: 'GLOBAL',
        name: 'BTTV Global',
        iconUrl: null,
        emotes,
      },
    ];
  },

  async loadChannel(http: HttpClient, channel: ChannelRef): Promise<EmoteSet[]> {
    const res = await http.getJson<BttvChannelResponse>(BTTV_CHANNEL_URL(channel.id));
    if (!res.ok) {
      throw new RpcCallError(res.error);
    }
    if (res.notFound) {
      return [];
    }
    if (!isRecord(res.data)) {
      throw new RpcCallError({ code: 'malformed' });
    }

    const broadcasterName = (channel.displayName || channel.login).trim();
    const channelAuthor: Author | null =
      broadcasterName.length > 0 ? { displayName: broadcasterName, color: null } : null;

    const channelEmotes = Array.isArray(res.data.channelEmotes) ? res.data.channelEmotes : [];
    const sharedEmotes = Array.isArray(res.data.sharedEmotes) ? res.data.sharedEmotes : [];

    const emotes: Emote[] = [];
    for (const item of channelEmotes) {
      const normalized = normalizeBttvEmote(item, channelAuthor);
      if (normalized !== null) {
        emotes.push(normalized);
      }
    }
    for (const item of sharedEmotes) {
      const normalized = normalizeBttvEmote(item, null);
      if (normalized !== null) {
        emotes.push(normalized);
      }
    }

    if (emotes.length === 0) {
      return [];
    }

    return [
      {
        id: `bttv-channel-${channel.id}`,
        provider: 'BTTV',
        scope: 'CHANNEL',
        name: broadcasterName || 'BTTV Channel',
        iconUrl: null,
        emotes,
      },
    ];
  },
};
