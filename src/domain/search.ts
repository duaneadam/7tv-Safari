import type { Catalog } from './catalog';
import { PROVIDERS, type Emote, type EmoteSet, type ProviderId } from './emote';

export interface IndexedEmote {
  readonly emote: Emote;
  readonly nameLower: string;
  readonly originalLower: string | null;
  readonly normalizedName: string | null;
}

export interface IndexedSet {
  readonly set: EmoteSet;
  readonly entries: readonly IndexedEmote[];
}

export interface SearchIndex {
  readonly rows: Readonly<Record<ProviderId, readonly IndexedSet[]>>;
}

export interface MenuView {
  readonly query: string;
  readonly activeProvider: ProviderId;
  readonly visibleProviders: readonly ProviderId[];
  readonly sets: readonly EmoteSet[];
  readonly totalMatches: number;
}

type MatchRank = 0 | 1 | 2;

function normalizeSpaces(value: string): string {
  return value.replace(/-/g, ' ').replace(/\s+/g, ' ');
}

function rankText(candidate: string, query: string): MatchRank | null {
  if (candidate === query) {
    return 0;
  }
  if (candidate.startsWith(query)) {
    return 1;
  }
  if (candidate.includes(query)) {
    return 2;
  }
  return null;
}

function rankEntry(entry: IndexedEmote, query: string, normalizedQuery: string): MatchRank | null {
  let best = rankText(entry.nameLower, query);
  if (best === 0) {
    return 0;
  }

  if (entry.originalLower !== null) {
    const origRank = rankText(entry.originalLower, query);
    if (origRank !== null && (best === null || origRank < best)) {
      best = origRank;
      if (best === 0) {
        return 0;
      }
    }
  }

  if (entry.normalizedName !== null) {
    const emojiRank = rankText(entry.normalizedName, normalizedQuery);
    if (emojiRank !== null && (best === null || emojiRank < best)) {
      best = emojiRank;
    }
  }

  return best;
}

function buildProviderRows(provider: ProviderId, sets: readonly EmoteSet[]): readonly IndexedSet[] {
  const isEmoji = provider === 'EMOJI';
  return sets.map((set) => ({
    set,
    entries: set.emotes.map((emote) => {
      const nameLower = emote.name.toLowerCase();
      return {
        emote,
        nameLower,
        originalLower: emote.originalName !== null ? emote.originalName.toLowerCase() : null,
        normalizedName: isEmoji ? normalizeSpaces(nameLower) : null,
      };
    }),
  }));
}

export function buildSearchIndex(catalog: Catalog): SearchIndex {
  const rows = {} as Record<ProviderId, readonly IndexedSet[]>;
  for (const provider of PROVIDERS) {
    rows[provider] = buildProviderRows(provider, catalog.byProvider[provider]);
  }
  return { rows };
}

export function computeMenuView(
  index: SearchIndex,
  rawQuery: string,
  selectedProvider: ProviderId,
): MenuView {
  const query = rawQuery.trim().toLowerCase();

  if (query.length === 0) {
    let totalMatches = 0;
    for (const provider of PROVIDERS) {
      for (const row of index.rows[provider]) {
        totalMatches += row.set.emotes.length;
      }
    }

    const sets = index.rows[selectedProvider]
      .map((row) => row.set)
      .filter((set) => set.emotes.length > 0);

    return {
      query: '',
      activeProvider: selectedProvider,
      visibleProviders: PROVIDERS,
      sets,
      totalMatches,
    };
  }

  const normalizedQuery = normalizeSpaces(query);
  const filteredByProvider = {} as Record<ProviderId, readonly EmoteSet[]>;
  const countByProvider = {} as Record<ProviderId, number>;
  const visibleProviders: ProviderId[] = [];
  let totalMatches = 0;

  for (const provider of PROVIDERS) {
    const matchedSets: EmoteSet[] = [];
    let providerCount = 0;

    for (const row of index.rows[provider]) {
      const exact: Emote[] = [];
      const prefix: Emote[] = [];
      const substring: Emote[] = [];

      for (const entry of row.entries) {
        const rank = rankEntry(entry, query, normalizedQuery);
        if (rank === 0) {
          exact.push(entry.emote);
        } else if (rank === 1) {
          prefix.push(entry.emote);
        } else if (rank === 2) {
          substring.push(entry.emote);
        }
      }

      const matched = [...exact, ...prefix, ...substring];
      if (matched.length > 0) {
        matchedSets.push({ ...row.set, emotes: matched });
        providerCount += matched.length;
      }
    }

    filteredByProvider[provider] = matchedSets;
    countByProvider[provider] = providerCount;
    totalMatches += providerCount;
    if (providerCount > 0) {
      visibleProviders.push(provider);
    }
  }

  const activeProvider =
    countByProvider[selectedProvider] > 0
      ? selectedProvider
      : (visibleProviders[0] ?? selectedProvider);

  return {
    query,
    activeProvider,
    visibleProviders,
    sets: filteredByProvider[activeProvider],
    totalMatches,
  };
}
