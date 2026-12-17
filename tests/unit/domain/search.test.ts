import { describe, expect, it } from 'vitest';
import { buildCatalog } from '@/domain/catalog';
import { PROVIDERS, type Emote, type EmoteSet, type ProviderId } from '@/domain/emote';
import { buildSearchIndex, computeMenuView } from '@/domain/search';
import { createInitialState, reduceState } from '@/domain/state';

function makeEmote(
  provider: ProviderId,
  id: string,
  name: string,
  overrides: Partial<Emote> = {},
): Emote {
  return {
    key: `${provider}:${id}`,
    id,
    provider,
    name,
    originalName: null,
    author: null,
    zeroWidth: false,
    insertText: name,
    image:
      provider === 'EMOJI'
        ? { kind: 'sprite', glyph: id, shard: 0 }
        : {
            kind: 'raster',
            width: 32,
            height: 32,
            sources: [{ scale: 1, url: `https://cdn.7tv.app/emote/${id}/1x.webp` }],
          },
    ...overrides,
  };
}

function makeSet(provider: ProviderId, id: string, emotes: readonly Emote[]): EmoteSet {
  return {
    id,
    provider,
    scope: 'GLOBAL',
    name: `${provider} Set`,
    iconUrl: null,
    emotes,
  };
}

function createFixtureIndex() {
  let state = createInitialState();

  state = reduceState(state, {
    type: 'global-slot',
    provider: '7TV',
    slot: {
      status: 'ready',
      sets: [
        makeSet('7TV', '7tv-set', [
          makeEmote('7TV', '1', 'xCatJam'),
          makeEmote('7TV', '2', 'catJAM'),
          makeEmote('7TV', '3', 'cat'),
          makeEmote('7TV', '4', 'catWalk'),
          makeEmote('7TV', '5', 'myCat'),
          makeEmote('7TV', '6', 'AliasOnly', { originalName: 'catOriginal' }),
        ]),
        makeSet('7TV', '7tv-other', [makeEmote('7TV', '7', 'KEKW')]),
      ],
    },
  });

  state = reduceState(state, {
    type: 'global-slot',
    provider: 'FFZ',
    slot: {
      status: 'ready',
      sets: [makeSet('FFZ', 'ffz-set', [makeEmote('FFZ', 'f1', 'PepeHands')])],
    },
  });

  state = reduceState(state, {
    type: 'global-slot',
    provider: 'BTTV',
    slot: {
      status: 'ready',
      sets: [makeSet('BTTV', 'bttv-set', [makeEmote('BTTV', 'b1', 'MonkaS')])],
    },
  });

  state = reduceState(state, {
    type: 'emoji-ready',
    sets: [
      makeSet('EMOJI', 'emoji-smileys', [
        makeEmote('EMOJI', '1f600', 'grinning-face', { insertText: '😀' }),
        makeEmote('EMOJI', '1f603', 'grinning-face-with-big-eyes', { insertText: '😃' }),
        makeEmote('EMOJI', '1f44d', 'thumbs-up', { insertText: '👍' }),
      ]),
    ],
  });

  return buildSearchIndex(buildCatalog(state));
}

describe('search index and menu view', () => {
  it('ranks exact -> prefix -> substring matches and preserves source order on ties', () => {
    const index = createFixtureIndex();
    const view = computeMenuView(index, '  cat  ', '7TV');

    expect(view.query).toBe('cat');
    expect(view.activeProvider).toBe('7TV');
    // Second 7TV set ('KEKW') has no matches and is hidden
    expect(view.sets).toHaveLength(1);

    const names = view.sets[0]!.emotes.map((e) => e.name);
    expect(names).toEqual([
      'cat', // exact (rank 0)
      'catJAM', // prefix (rank 1, source idx 1)
      'catWalk', // prefix (rank 1, source idx 3)
      'AliasOnly', // prefix via originalName 'catOriginal' (rank 1, source idx 5)
      'xCatJam', // substring (rank 2, source idx 0)
      'myCat', // substring (rank 2, source idx 4)
    ]);
  });

  it('matches hyphenated emoji names using either spaces or hyphens', () => {
    const index = createFixtureIndex();

    const withSpaces = computeMenuView(index, 'grinning face', 'EMOJI');
    expect(withSpaces.activeProvider).toBe('EMOJI');
    expect(withSpaces.sets[0]!.emotes.map((e) => e.name)).toEqual([
      'grinning-face',
      'grinning-face-with-big-eyes',
    ]);

    const withHyphens = computeMenuView(index, 'grinning-face', 'EMOJI');
    expect(withHyphens.sets[0]!.emotes.map((e) => e.name)).toEqual([
      'grinning-face',
      'grinning-face-with-big-eyes',
    ]);

    const exactThumb = computeMenuView(index, 'thumbs up', '7TV');
    expect(exactThumb.activeProvider).toBe('EMOJI');
    expect(exactThumb.sets[0]!.emotes.map((e) => e.name)).toEqual(['thumbs-up']);
  });

  it('hides empty providers while filtering, auto-switches derived provider, and snaps back on clear', () => {
    const index = createFixtureIndex();
    const selected: ProviderId = '7TV';

    // Query matches only BTTV -> derived activeProvider switches to BTTV
    const filtered = computeMenuView(index, 'monka', selected);
    expect(filtered.visibleProviders).toEqual(['BTTV']);
    expect(filtered.activeProvider).toBe('BTTV');
    expect(filtered.totalMatches).toBe(1);
    expect(filtered.sets[0]!.emotes.map((e) => e.name)).toEqual(['MonkaS']);

    // Clearing the query returns to the untouched selected provider ('7TV') and restores all tabs
    const cleared = computeMenuView(index, '', selected);
    expect(cleared.activeProvider).toBe('7TV');
    expect(cleared.visibleProviders).toEqual(PROVIDERS);
    expect(cleared.sets).toHaveLength(2);
  });

  it('stays on selectedProvider when no provider matches the query', () => {
    const index = createFixtureIndex();
    const view = computeMenuView(index, 'does-not-exist', 'FFZ');

    expect(view.activeProvider).toBe('FFZ');
    expect(view.visibleProviders).toEqual([]);
    expect(view.sets).toEqual([]);
    expect(view.totalMatches).toBe(0);
  });

  it('keeps selectedProvider when it has matches alongside other providers', () => {
    const index = createFixtureIndex();
    // Both 7TV ('KEKW') and BTTV ('MonkaS') don't overlap, test 'e' which hits 7TV, FFZ, EMOJI
    const view = computeMenuView(index, 'e', 'FFZ');

    expect(view.visibleProviders).toEqual(['7TV', 'FFZ', 'EMOJI']);
    expect(view.activeProvider).toBe('FFZ');
    expect(view.sets[0]!.emotes.map((e) => e.name)).toEqual(['PepeHands']);
  });
});
