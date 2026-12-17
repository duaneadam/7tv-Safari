import { describe, expect, it } from 'vitest';
import type { Emote, ProviderId } from '@/domain/emote';
import { tokenize } from '@/domain/tokenize';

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

const PEPEGA = makeEmote('7TV', '1', 'Pepega');
const KEKW = makeEmote('7TV', '2', 'KEKW');
const SANTA_HAT = makeEmote('BTTV', '3', 'SantaHat', { zeroWidth: true });
const ICE_COLD = makeEmote('BTTV', '4', 'IceCold', { zeroWidth: true });
const CTOR = makeEmote('7TV', '5', 'constructor');

const EMOJI_GRIN = makeEmote('EMOJI', '1f600', 'grinning-face', { insertText: '😀' });
const EMOJI_THUMB = makeEmote('EMOJI', '1f44d', 'thumbs-up', { insertText: '👍' });
const EMOJI_THUMB_MED = makeEmote('EMOJI', '1f44d-1f3fd', 'thumbs-up:-medium-skin-tone', {
  insertText: '👍🏽',
});
const EMOJI_WOMAN = makeEmote('EMOJI', '1f469', 'woman', { insertText: '👩' });
const EMOJI_LAPTOP = makeEmote('EMOJI', '1f4bb', 'laptop', { insertText: '💻' });
const EMOJI_DEV = makeEmote('EMOJI', '1f469-200d-1f4bb', 'woman-technologist', {
  insertText: '👩‍💻',
});
const EMOJI_HEART = makeEmote('EMOJI', '2764-fe0f', 'red-heart', { insertText: '❤️' });
const EMOJI_RAINBOW = makeEmote('EMOJI', '1f3f3-fe0f-200d-1f308', 'rainbow-flag', {
  insertText: '🏳️‍🌈',
});

const fullCatalog = {
  chat: new Map<string, Emote>([
    [PEPEGA.name, PEPEGA],
    [KEKW.name, KEKW],
    [SANTA_HAT.name, SANTA_HAT],
    [ICE_COLD.name, ICE_COLD],
    [CTOR.name, CTOR],
  ]),
  emojiByChar: new Map<string, Emote>([
    [EMOJI_GRIN.insertText, EMOJI_GRIN],
    [EMOJI_THUMB.insertText, EMOJI_THUMB],
    [EMOJI_THUMB_MED.insertText, EMOJI_THUMB_MED],
    [EMOJI_WOMAN.insertText, EMOJI_WOMAN],
    [EMOJI_LAPTOP.insertText, EMOJI_LAPTOP],
    [EMOJI_DEV.insertText, EMOJI_DEV],
    [EMOJI_HEART.insertText, EMOJI_HEART],
    [EMOJI_RAINBOW.insertText, EMOJI_RAINBOW],
  ]),
};

describe('tokenize', () => {
  it('preserves exact source round-trip invariant across diverse inputs', () => {
    const samples = [
      '',
      ' ',
      '   \t\n  ',
      'hello world',
      'Pepega',
      '  Pepega   ',
      'Pepega SantaHat',
      'Pepega   SantaHat   IceCold  ',
      'SantaHat IceCold',
      'hi Pepega SantaHat there KEKW!',
      'hi hi Pepega hi Pepega hi',
      '😀👍🏽👩‍💻❤️🏳️‍🌈',
      'prefix😀mid👍🏽suffix',
      'Pepega😀',
      'constructor toString __proto__',
      'grinning-face woman-technologist',
    ];

    for (const input of samples) {
      const segments = tokenize(input, fullCatalog);
      expect(segments.map((s) => s.source).join('')).toBe(input);
    }
  });

  it('stacks consecutive zero-width emotes onto the preceding emote including whitespace in source', () => {
    const segments = tokenize('hi Pepega  SantaHat IceCold bye', fullCatalog);

    expect(segments).toEqual([
      { type: 'text', source: 'hi ' },
      {
        type: 'emote',
        source: 'Pepega  SantaHat IceCold',
        emote: PEPEGA,
        overlays: [SANTA_HAT, ICE_COLD],
      },
      { type: 'text', source: ' bye' },
    ]);
  });

  it('renders a zero-width emote standalone when there is no preceding emote', () => {
    expect(tokenize('SantaHat', fullCatalog)).toEqual([
      { type: 'emote', source: 'SantaHat', emote: SANTA_HAT, overlays: [] },
    ]);

    expect(tokenize('hello SantaHat', fullCatalog)).toEqual([
      { type: 'text', source: 'hello ' },
      { type: 'emote', source: 'SantaHat', emote: SANTA_HAT, overlays: [] },
    ]);

    expect(tokenize('😀 SantaHat', fullCatalog)).toEqual([
      { type: 'emoji', source: '😀', emote: EMOJI_GRIN },
      { type: 'text', source: ' ' },
      { type: 'emote', source: 'SantaHat', emote: SANTA_HAT, overlays: [] },
    ]);
  });

  it('handles repeated words accurately without indexOf neighbor bugs', () => {
    const segments = tokenize('lol lol Pepega lol Pepega SantaHat lol', fullCatalog);

    expect(segments).toEqual([
      { type: 'text', source: 'lol lol ' },
      { type: 'emote', source: 'Pepega', emote: PEPEGA, overlays: [] },
      { type: 'text', source: ' lol ' },
      { type: 'emote', source: 'Pepega SantaHat', emote: PEPEGA, overlays: [SANTA_HAT] },
      { type: 'text', source: ' lol' },
    ]);
  });

  it('matches longest known Unicode emoji grapheme sequences (skin tones, ZWJ, variation selectors)', () => {
    const segments = tokenize('👍 👍🏽 👩‍💻 ❤️ 🏳️‍🌈', fullCatalog);

    expect(segments).toEqual([
      { type: 'emoji', source: '👍', emote: EMOJI_THUMB },
      { type: 'text', source: ' ' },
      { type: 'emoji', source: '👍🏽', emote: EMOJI_THUMB_MED },
      { type: 'text', source: ' ' },
      { type: 'emoji', source: '👩‍💻', emote: EMOJI_DEV },
      { type: 'text', source: ' ' },
      { type: 'emoji', source: '❤️', emote: EMOJI_HEART },
      { type: 'text', source: ' ' },
      { type: 'emoji', source: '🏳️‍🌈', emote: EMOJI_RAINBOW },
    ]);
  });

  it('never splits unknown skin-tone or ZWJ graphemes into partial emojis', () => {
    // Only base emojis are registered; modified skin-tone and ZWJ sequences are absent
    const partialCatalog = {
      chat: new Map<string, Emote>(),
      emojiByChar: new Map<string, Emote>([
        [EMOJI_THUMB.insertText, EMOJI_THUMB],
        [EMOJI_WOMAN.insertText, EMOJI_WOMAN],
        [EMOJI_LAPTOP.insertText, EMOJI_LAPTOP],
      ]),
    };

    expect(tokenize('👍🏽', partialCatalog)).toEqual([{ type: 'text', source: '👍🏽' }]);
    expect(tokenize('👩‍💻', partialCatalog)).toEqual([{ type: 'text', source: '👩‍💻' }]);
    expect(tokenize('👍 👍🏽 👩 👩‍💻', partialCatalog)).toEqual([
      { type: 'emoji', source: '👍', emote: EMOJI_THUMB },
      { type: 'text', source: ' 👍🏽 ' },
      { type: 'emoji', source: '👩', emote: EMOJI_WOMAN },
      { type: 'text', source: ' 👩‍💻' },
    ]);
  });

  it('never matches emoji text names and only matches exact whitespace-delimited emote tokens', () => {
    expect(tokenize('grinning-face red-heart', fullCatalog)).toEqual([
      { type: 'text', source: 'grinning-face red-heart' },
    ]);

    expect(tokenize('Pepega! (KEKW) Pepega😀', fullCatalog)).toEqual([
      { type: 'text', source: 'Pepega! (KEKW) Pepega' },
      { type: 'emoji', source: '😀', emote: EMOJI_GRIN },
    ]);
  });

  it('handles prototype key emote names safely', () => {
    expect(tokenize('constructor toString', fullCatalog)).toEqual([
      { type: 'emote', source: 'constructor', emote: CTOR, overlays: [] },
      { type: 'text', source: ' toString' },
    ]);
  });
});
