import type { Emote, EmoteSet, RasterSource } from '../domain/emote';
import { sanitizeImageUrl } from '../domain/providers';
import type { TwitchSetWire } from '../shared/bridge-protocol';

const TWITCH_SMILEY_MAP: ReadonlyMap<string, string> = new Map([
  ['\\:-?\\)', ':)'],
  [':-?\\)', ':)'],
  ['\\:-?\\(', ':('],
  [':-?\\(', ':('],
  ['\\:-?D', ':D'],
  [':-?D', ':D'],
  ['\\;-?\\)', ';)'],
  [';-?\\)', ';)'],
  ['\\:-?[pP]', ':P'],
  [':-?[pP]', ':P'],
  ['\\:-?(p|P)', ':P'],
  ['\\;-?[pP]', ';P'],
  ['\\<3', '<3'],
  ['&lt;3', '<3'],
  ['\\:-?\\/', ':/'],
  [':-?\\/', ':/'],
  ['\\:-?[\\\\/]', ':/'],
  ['\\:-?O', ':O'],
  [':-?O', ':O'],
  ['\\:-?[oO]', ':O'],
  ['\\:-?(o|O)', ':O'],
  ['\\:-?\\|', ':|'],
  [':-?\\|', ':|'],
  ['\\:-?[zZ\\|]', ':|'],
  ['B-?\\)', 'B)'],
  ['R-?\\)', 'R)'],
  ['\\>-?\\(', '>('],
  ['[oO](_|\\.)[oO]', 'o_O'],
]);

const LITERAL_SMILEYS: ReadonlySet<string> = new Set([
  ':)',
  ':(',
  ':D',
  ';)',
  ':P',
  ';P',
  '<3',
  ':/',
  ':O',
  ':|',
  'B)',
  'R)',
  '>(',
  'o_O',
]);

const REGEX_META_RE = /[\\^$.*+?()[\]{}|]/;

export function normalizeTwitchToken(rawToken: string): string | null {
  const token = rawToken.trim();
  if (token.length === 0) {
    return null;
  }

  const mapped = TWITCH_SMILEY_MAP.get(token);
  if (mapped !== undefined) {
    return mapped;
  }

  if (LITERAL_SMILEYS.has(token)) {
    return token;
  }

  if (REGEX_META_RE.test(token)) {
    return null;
  }

  return token;
}

export function buildTwitchEmoteSources(
  emoteId: string,
  theme: 'dark' | 'light',
): RasterSource[] {
  const encodedId = encodeURIComponent(emoteId);
  const scales: readonly [number, string][] = [
    [1, '1.0'],
    [2, '2.0'],
    [3, '3.0'],
  ];
  const sources: RasterSource[] = [];

  for (const [scale, suffix] of scales) {
    const rawUrl = `https://static-cdn.jtvnw.net/emoticons/v2/${encodedId}/default/${theme}/${suffix}`;
    const safeUrl = sanitizeImageUrl(rawUrl, 'TWITCH');
    if (safeUrl !== null) {
      sources.push({ scale, url: safeUrl });
    }
  }

  return sources;
}

interface SetAccumulator {
  readonly id: string;
  readonly scope: 'CHANNEL' | 'GLOBAL';
  readonly name: string;
  readonly iconUrl: string | null;
  readonly seenIds: Set<string>;
  readonly emotes: Emote[];
}

export function normalizeTwitchSets(
  sets: readonly TwitchSetWire[],
  theme: 'dark' | 'light' = 'dark',
): EmoteSet[] {
  const channelGroups = new Map<string, SetAccumulator>();
  let globalGroup: SetAccumulator | null = null;

  for (const wireSet of sets) {
    const owner = wireSet.owner;
    const isChannel = owner !== null;
    const displayName = isChannel ? owner.displayName.trim() : '';
    const groupKey = isChannel ? displayName || owner.id : '__global__';

    let acc: SetAccumulator;
    if (isChannel) {
      const existing = channelGroups.get(groupKey);
      if (existing !== undefined) {
        acc = existing;
      } else {
        const iconUrl =
          owner.avatarUrl.length > 0 ? sanitizeImageUrl(owner.avatarUrl, 'TWITCH') : null;
        acc = {
          id: `twitch:channel:${owner.id || groupKey}`,
          scope: 'CHANNEL',
          name: displayName || owner.id || 'Channel Emotes',
          iconUrl,
          seenIds: new Set<string>(),
          emotes: [],
        };
        channelGroups.set(groupKey, acc);
      }
    } else {
      if (globalGroup === null) {
        globalGroup = {
          id: 'twitch:global',
          scope: 'GLOBAL',
          name: 'Twitch Global',
          iconUrl: null,
          seenIds: new Set<string>(),
          emotes: [],
        };
      }
      acc = globalGroup;
    }

    const author = isChannel ? { displayName: acc.name, color: null } : null;

    for (const wireEmote of wireSet.emotes) {
      if (wireEmote.id.length === 0 || acc.seenIds.has(wireEmote.id)) {
        continue;
      }

      const name = normalizeTwitchToken(wireEmote.token);
      if (name === null) {
        continue;
      }

      const sources = buildTwitchEmoteSources(wireEmote.id, theme);
      if (sources.length === 0) {
        continue;
      }
      const staticUrl = sanitizeImageUrl(
        `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(wireEmote.id)}/static/${theme}/1.0`,
        'TWITCH',
      );

      acc.seenIds.add(wireEmote.id);
      acc.emotes.push({
        key: `TWITCH:${wireEmote.id}`,
        id: wireEmote.id,
        provider: 'TWITCH',
        name,
        originalName: null,
        author,
        zeroWidth: false,
        insertText: name,
        image: {
          kind: 'raster',
          width: null,
          height: null,
          sources,
          ...(staticUrl !== null ? { staticUrl } : {}),
        },
      });
    }
  }

  const result: EmoteSet[] = [];
  for (const acc of channelGroups.values()) {
    if (acc.emotes.length > 0) {
      result.push({
        id: acc.id,
        provider: 'TWITCH',
        scope: acc.scope,
        name: acc.name,
        iconUrl: acc.iconUrl,
        emotes: acc.emotes,
      });
    }
  }

  if (globalGroup !== null && globalGroup.emotes.length > 0) {
    result.push({
      id: globalGroup.id,
      provider: 'TWITCH',
      scope: globalGroup.scope,
      name: globalGroup.name,
      iconUrl: globalGroup.iconUrl,
      emotes: globalGroup.emotes,
    });
  }

  return result;
}
