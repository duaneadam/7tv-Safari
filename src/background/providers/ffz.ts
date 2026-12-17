import type { Author, ChannelRef, Emote, EmoteScope, EmoteSet, RasterSource } from '../../domain/emote';
import { sanitizeImageUrl } from '../../domain/providers';
import { RpcCallError, type HttpClient } from '../http';
import type { RemoteProviderAdapter } from './types';

const FFZ_GLOBAL_URL = 'https://api.frankerfacez.com/v1/set/global';
const FFZ_CHANNEL_URL = (channelId: string) => `https://api.frankerfacez.com/v1/room/id/${channelId}`;

interface FfzOwner {
  readonly name?: unknown;
  readonly display_name?: unknown;
}

interface FfzEmoticon {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly width?: unknown;
  readonly height?: unknown;
  readonly modifier?: unknown;
  readonly owner?: FfzOwner | null;
  readonly urls?: Record<string, unknown> | null;
  readonly animated?: Record<string, unknown> | null;
}

interface FfzSet {
  readonly id?: unknown;
  readonly title?: unknown;
  readonly emoticons?: unknown;
}

interface FfzGlobalResponse {
  readonly default_sets?: unknown;
  readonly sets?: Record<string, unknown> | null;
}

interface FfzRoomResponse {
  readonly room?: { readonly set?: unknown } | null;
  readonly sets?: Record<string, unknown> | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPositiveNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function extractFfzAuthor(owner: FfzOwner | null | undefined): Author | null {
  if (!isRecord(owner)) {
    return null;
  }
  const displayName =
    typeof owner.display_name === 'string' && owner.display_name.trim().length > 0
      ? owner.display_name.trim()
      : typeof owner.name === 'string' && owner.name.trim().length > 0
        ? owner.name.trim()
        : '';

  if (displayName.length === 0) {
    return null;
  }

  return {
    displayName,
    color: null,
  };
}

function parseUrlMap(rawMap: unknown): RasterSource[] {
  if (!isRecord(rawMap)) {
    return [];
  }

  const sources: RasterSource[] = [];
  for (const [scaleKey, rawUrl] of Object.entries(rawMap)) {
    const scale = Number(scaleKey);
    if (!Number.isFinite(scale) || scale <= 0 || typeof rawUrl !== 'string') {
      continue;
    }
    const url = sanitizeImageUrl(rawUrl, 'FFZ');
    if (url !== null) {
      sources.push({ scale, url });
    }
  }

  sources.sort((a, b) => a.scale - b.scale);
  return sources;
}

function normalizeFfzEmote(raw: unknown): Emote | null {
  if (!isRecord(raw)) {
    return null;
  }
  const emote = raw as FfzEmoticon;

  if (emote.modifier === true) {
    return null;
  }

  const rawId = emote.id;
  const id =
    typeof rawId === 'number' && Number.isFinite(rawId)
      ? String(rawId)
      : typeof rawId === 'string' && rawId.length > 0
        ? rawId
        : null;
  const name = typeof emote.name === 'string' && emote.name.length > 0 ? emote.name : null;

  if (id === null || name === null) {
    return null;
  }

  const animatedSources = parseUrlMap(emote.animated);
  const staticSources = parseUrlMap(emote.urls);
  const sources = animatedSources.length > 0 ? animatedSources : staticSources;
  if (sources.length === 0) {
    return null;
  }
  const staticUrl = animatedSources.length > 0 ? (staticSources[0]?.url ?? null) : null;

  return {
    key: `FFZ:${id}`,
    id,
    provider: 'FFZ',
    name,
    originalName: null,
    author: extractFfzAuthor(emote.owner),
    zeroWidth: false,
    insertText: name,
    image: {
      kind: 'raster',
      width: toPositiveNumber(emote.width),
      height: toPositiveNumber(emote.height),
      sources,
      ...(staticUrl !== null ? { staticUrl } : {}),
    },
  };
}

function normalizeFfzSet(
  rawSet: unknown,
  scope: EmoteScope,
  fallbackId: string,
  fallbackName: string,
): EmoteSet | null {
  if (!isRecord(rawSet)) {
    return null;
  }
  const set = rawSet as FfzSet;
  const rawEmotes = Array.isArray(set.emoticons) ? set.emoticons : [];
  const emotes: Emote[] = [];

  for (const item of rawEmotes) {
    const normalized = normalizeFfzEmote(item);
    if (normalized !== null) {
      emotes.push(normalized);
    }
  }

  if (emotes.length === 0) {
    return null;
  }

  const id =
    typeof set.id === 'number' && Number.isFinite(set.id)
      ? String(set.id)
      : typeof set.id === 'string' && set.id.length > 0
        ? set.id
        : fallbackId;
  const name =
    typeof set.title === 'string' && set.title.trim().length > 0 ? set.title.trim() : fallbackName;

  return {
    id,
    provider: 'FFZ',
    scope,
    name,
    iconUrl: null,
    emotes,
  };
}

export const ffzProvider: RemoteProviderAdapter = {
  id: 'FFZ',

  async loadGlobal(http: HttpClient): Promise<EmoteSet[]> {
    const res = await http.getJson<FfzGlobalResponse>(FFZ_GLOBAL_URL);
    if (!res.ok) {
      throw new RpcCallError(res.error);
    }
    if (res.notFound) {
      return [];
    }
    if (!isRecord(res.data) || !isRecord(res.data.sets)) {
      throw new RpcCallError({ code: 'malformed' });
    }

    const setsMap = res.data.sets;
    const defaultIds = Array.isArray(res.data.default_sets) ? res.data.default_sets : null;

    const selectedKeys =
      defaultIds !== null && defaultIds.length > 0
        ? defaultIds
            .map((id) => (typeof id === 'number' || typeof id === 'string' ? String(id) : null))
            .filter((key): key is string => key !== null && Object.prototype.hasOwnProperty.call(setsMap, key))
        : Object.keys(setsMap);

    const sets: EmoteSet[] = [];
    for (const key of selectedKeys) {
      const normalized = normalizeFfzSet(setsMap[key], 'GLOBAL', `ffz-global-${key}`, 'FFZ Global');
      if (normalized !== null) {
        sets.push(normalized);
      }
    }

    return sets;
  },

  async loadChannel(http: HttpClient, channel: ChannelRef): Promise<EmoteSet[]> {
    const res = await http.getJson<FfzRoomResponse>(FFZ_CHANNEL_URL(channel.id));
    if (!res.ok) {
      throw new RpcCallError(res.error);
    }
    if (res.notFound) {
      return [];
    }
    if (!isRecord(res.data)) {
      throw new RpcCallError({ code: 'malformed' });
    }
    if (!isRecord(res.data.sets)) {
      return [];
    }

    const setsMap = res.data.sets;
    const primarySetId =
      isRecord(res.data.room) &&
      (typeof res.data.room.set === 'number' || typeof res.data.room.set === 'string')
        ? String(res.data.room.set)
        : null;

    const orderedKeys: string[] = [];
    if (primarySetId !== null && Object.prototype.hasOwnProperty.call(setsMap, primarySetId)) {
      orderedKeys.push(primarySetId);
    }
    for (const key of Object.keys(setsMap)) {
      if (key !== primarySetId) {
        orderedKeys.push(key);
      }
    }

    const fallbackName = channel.displayName || channel.login || 'FFZ Channel';
    const sets: EmoteSet[] = [];
    for (const key of orderedKeys) {
      const normalized = normalizeFfzSet(setsMap[key], 'CHANNEL', `ffz-channel-${key}`, fallbackName);
      if (normalized !== null) {
        sets.push(normalized);
      }
    }

    return sets;
  },
};
