import { describe, expect, it } from 'vitest';
import { buildCatalog } from '@/domain/catalog';
import type { ChannelRef, Emote, EmoteSet, ProviderId, RemoteProvider } from '@/domain/emote';
import { createInitialState, reduceState, type AppState } from '@/domain/state';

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

function makeSet(
  provider: ProviderId,
  scope: 'CHANNEL' | 'GLOBAL',
  id: string,
  emotes: readonly Emote[],
): EmoteSet {
  return {
    id,
    provider,
    scope,
    name: `${provider} ${scope}`,
    iconUrl: null,
    emotes,
  };
}

const CHANNEL_A: ChannelRef = { id: '100', login: 'alpha', displayName: 'Alpha' };
const CHANNEL_B: ChannelRef = { id: '200', login: 'beta', displayName: 'Beta' };

describe('state reducer and catalog builder', () => {
  it('applies deterministic chat precedence: 7TV ch > FFZ ch > BTTV ch > 7TV gl > FFZ gl > BTTV gl', () => {
    const ordered: readonly [RemoteProvider, 'CHANNEL' | 'GLOBAL', string][] = [
      ['7TV', 'CHANNEL', '7tv-ch'],
      ['FFZ', 'CHANNEL', 'ffz-ch'],
      ['BTTV', 'CHANNEL', 'bttv-ch'],
      ['7TV', 'GLOBAL', '7tv-gl'],
      ['FFZ', 'GLOBAL', 'ffz-gl'],
      ['BTTV', 'GLOBAL', 'bttv-gl'],
    ];

    for (let winnerIdx = 0; winnerIdx < ordered.length; winnerIdx += 1) {
      let state = reduceState(createInitialState(), { type: 'channel-changed', ref: CHANNEL_A });

      for (let i = winnerIdx; i < ordered.length; i += 1) {
        const [provider, scope, id] = ordered[i]!;
        const set = makeSet(provider, scope, id, [makeEmote(provider, id, 'Clap')]);
        state =
          scope === 'CHANNEL'
            ? reduceState(state, {
                type: 'channel-slot',
                channelId: CHANNEL_A.id,
                provider,
                slot: { status: 'ready', sets: [set] },
              })
            : reduceState(state, {
                type: 'global-slot',
                provider,
                slot: { status: 'ready', sets: [set] },
              });
      }

      const catalog = buildCatalog(state);
      expect(catalog.chat.get('Clap')?.id).toBe(ordered[winnerIdx]![2]);
    }
  });

  it('excludes Twitch and Emoji names from chat while indexing twitchById, emojiByChar, and emoteByKey', () => {
    let state = reduceState(createInitialState(), { type: 'channel-changed', ref: CHANNEL_A });

    const twitchEmote = makeEmote('TWITCH', '425618', 'LUL');
    const emojiEmote = makeEmote('EMOJI', '1f600', 'grinning-face', { insertText: '😀' });
    const sevenTvEmote = makeEmote('7TV', '7tv-1', 'KEKW');

    state = reduceState(state, {
      type: 'twitch-sets',
      channelId: CHANNEL_A.id,
      sets: [makeSet('TWITCH', 'CHANNEL', 'tw-set', [twitchEmote])],
    });
    state = reduceState(state, {
      type: 'emoji-ready',
      sets: [makeSet('EMOJI', 'GLOBAL', 'em-set', [emojiEmote])],
    });
    state = reduceState(state, {
      type: 'global-slot',
      provider: '7TV',
      slot: { status: 'ready', sets: [makeSet('7TV', 'GLOBAL', '7tv-gl', [sevenTvEmote])] },
    });

    const catalog = buildCatalog(state);
    expect(catalog.chat.has('LUL')).toBe(false);
    expect(catalog.chat.has('grinning-face')).toBe(false);
    expect(catalog.chat.get('KEKW')).toBe(sevenTvEmote);
    expect(catalog.twitchById.get('425618')).toBe(twitchEmote);
    expect(catalog.emojiByChar.get('😀')).toBe(emojiEmote);
    expect(catalog.emoteByKey.get('TWITCH:425618')).toBe(twitchEmote);
    expect(catalog.emoteByKey.get('EMOJI:1f600')).toBe(emojiEmote);
    expect(catalog.emoteByKey.get('7TV:7tv-1')).toBe(sevenTvEmote);
  });

  it('handles JavaScript prototype keys like constructor and __proto__ safely', () => {
    const protoEmotes = [
      makeEmote('7TV', '1', 'constructor'),
      makeEmote('7TV', '2', '__proto__'),
      makeEmote('7TV', '3', 'toString'),
    ];
    let state = reduceState(createInitialState(), {
      type: 'global-slot',
      provider: '7TV',
      slot: { status: 'ready', sets: [makeSet('7TV', 'GLOBAL', 'g', protoEmotes)] },
    });
    const catalog = buildCatalog(state);

    expect(catalog.chat.get('constructor')?.id).toBe('1');
    expect(catalog.chat.get('__proto__')?.id).toBe('2');
    expect(catalog.chat.get('toString')?.id).toBe('3');
    expect(catalog.chat.get('valueOf')).toBeUndefined();

    state = createInitialState();
    const emptyCatalog = buildCatalog(state);
    expect(emptyCatalog.chat.get('constructor')).toBeUndefined();
    expect(emptyCatalog.chat.get('toString')).toBeUndefined();
  });

  it('drops late channel-slot and mismatched twitch-sets after channel switch while preserving globals and emoji', () => {
    const globalSet = makeSet('7TV', 'GLOBAL', 'g-7tv', [makeEmote('7TV', 'g1', 'OMEGALUL')]);
    const emojiSet = makeSet('EMOJI', 'GLOBAL', 'e1', [
      makeEmote('EMOJI', '1f600', 'grinning-face', { insertText: '😀' }),
    ]);
    const chASet = makeSet('7TV', 'CHANNEL', 'a-7tv', [makeEmote('7TV', 'a1', 'AlphaEmote')]);
    const chATwitch = makeSet('TWITCH', 'CHANNEL', 'a-tw', [makeEmote('TWITCH', 't1', 'alphaSub')]);

    let state: AppState = createInitialState();
    state = reduceState(state, {
      type: 'global-slot',
      provider: '7TV',
      slot: { status: 'ready', sets: [globalSet] },
    });
    state = reduceState(state, { type: 'emoji-ready', sets: [emojiSet] });
    state = reduceState(state, { type: 'channel-changed', ref: CHANNEL_A });
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_A.id,
      provider: '7TV',
      slot: { status: 'ready', sets: [chASet] },
    });
    state = reduceState(state, {
      type: 'twitch-sets',
      channelId: CHANNEL_A.id,
      sets: [chATwitch],
    });

    // Switch to Channel B: old channel slots and twitch sets clear atomically
    state = reduceState(state, { type: 'channel-changed', ref: CHANNEL_B });
    expect(state.channel?.ref).toEqual(CHANNEL_B);
    expect(state.channel?.slots['7TV']).toEqual({ status: 'loading' });
    expect(state.channel?.slots.FFZ).toEqual({ status: 'loading' });
    expect(state.channel?.slots.BTTV).toEqual({ status: 'loading' });
    expect(state.twitchChannelId).toBeNull();
    expect(state.twitch).toEqual([]);
    expect(state.globals['7TV']).toEqual({ status: 'ready', sets: [globalSet] });
    expect(state.emoji).toEqual([emojiSet]);

    // Late channel-slot and twitch-sets for Channel A must be ignored
    const beforeLate = state;
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_A.id,
      provider: 'FFZ',
      slot: { status: 'ready', sets: [makeSet('FFZ', 'CHANNEL', 'a-ffz', [])] },
    });
    state = reduceState(state, {
      type: 'twitch-sets',
      channelId: CHANNEL_A.id,
      sets: [chATwitch],
    });
    expect(state).toBe(beforeLate);

    // Leaving channel completely clears channel & twitch sets
    state = reduceState(state, { type: 'channel-changed', ref: null });
    expect(state.channel).toBeNull();
    expect(state.twitch).toEqual([]);
    expect(state.twitchChannelId).toBeNull();

    // Events arriving when channel is null are ignored
    const beforeNullDrop = state;
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_B.id,
      provider: '7TV',
      slot: { status: 'ready', sets: [] },
    });
    expect(state).toBe(beforeNullDrop);
  });

  it('handles A -> B -> A navigation race cleanly without leaking B state into A', () => {
    const chASet1 = makeSet('7TV', 'CHANNEL', 'a-1', [makeEmote('7TV', 'a1', 'OldA')]);
    const chBSet = makeSet('7TV', 'CHANNEL', 'b-1', [makeEmote('7TV', 'b1', 'BetaOnly')]);
    const chBTwitch = makeSet('TWITCH', 'CHANNEL', 'b-tw', [makeEmote('TWITCH', 'bt1', 'betaSub')]);
    const chASet2 = makeSet('7TV', 'CHANNEL', 'a-2', [makeEmote('7TV', 'a2', 'FreshA')]);

    let state = reduceState(createInitialState(), { type: 'channel-changed', ref: CHANNEL_A });
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_A.id,
      provider: '7TV',
      slot: { status: 'ready', sets: [chASet1] },
    });

    // Navigate A -> B
    state = reduceState(state, { type: 'channel-changed', ref: CHANNEL_B });
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_B.id,
      provider: '7TV',
      slot: { status: 'ready', sets: [chBSet] },
    });
    state = reduceState(state, {
      type: 'twitch-sets',
      channelId: CHANNEL_B.id,
      sets: [chBTwitch],
    });

    // Navigate B -> A: B's sets are wiped and A starts loading fresh
    state = reduceState(state, { type: 'channel-changed', ref: CHANNEL_A });
    expect(state.channel?.slots['7TV']).toEqual({ status: 'loading' });
    expect(state.twitch).toEqual([]);

    // Late B responses arriving while back on A are dropped
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_B.id,
      provider: 'BTTV',
      slot: { status: 'ready', sets: [chBSet] },
    });
    state = reduceState(state, {
      type: 'twitch-sets',
      channelId: CHANNEL_B.id,
      sets: [chBTwitch],
    });

    // Fresh A response lands cleanly
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_A.id,
      provider: '7TV',
      slot: { status: 'ready', sets: [chASet2] },
    });

    const catalog = buildCatalog(state);
    expect(catalog.chat.get('FreshA')?.id).toBe('a2');
    expect(catalog.chat.has('BetaOnly')).toBe(false);
    expect(catalog.chat.has('OldA')).toBe(false);
    expect(catalog.twitchById.size).toBe(0);
  });

  it('treats repeated identical channel-changed events as idempotent', () => {
    const chASet = makeSet('7TV', 'CHANNEL', 'a-1', [makeEmote('7TV', 'a1', 'Kept')]);
    let state = reduceState(createInitialState(), { type: 'channel-changed', ref: CHANNEL_A });
    state = reduceState(state, {
      type: 'channel-slot',
      channelId: CHANNEL_A.id,
      provider: '7TV',
      slot: { status: 'ready', sets: [chASet] },
    });

    const repeated = reduceState(state, {
      type: 'channel-changed',
      ref: { ...CHANNEL_A },
    });
    expect(repeated).toBe(state);
  });
});
