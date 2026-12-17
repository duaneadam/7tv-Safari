import { describe, expect, it, vi } from 'vitest';
import { loadEmojiIndex, loadEmojiShard } from '@/background/emoji-assets';
import { createHttpClient, getJson, RpcCallError, type HttpClient, type HttpJsonResult } from '@/background/http';
import { REMOTE_PROVIDERS } from '@/background/providers';
import { bttvProvider } from '@/background/providers/bttv';
import { ffzProvider } from '@/background/providers/ffz';
import { seventvProvider } from '@/background/providers/seventv';
import type { ChannelRef } from '@/domain/emote';

const CHANNEL: ChannelRef = {
  id: '22484632',
  login: 'forsen',
  displayName: 'forsen',
};

function makeMockHttp(routes: Record<string, HttpJsonResult<unknown>>): {
  http: HttpClient;
  calls: string[];
} {
  const calls: string[] = [];
  const http: HttpClient = {
    async getJson<T = unknown>(url: string): Promise<HttpJsonResult<T>> {
      calls.push(url);
      const hit = routes[url];
      if (!hit) {
        return { ok: true, notFound: true };
      }
      return hit as HttpJsonResult<T>;
    },
  };
  return { http, calls };
}

describe('http client', () => {
  it('sends plain GET without custom headers and maps status, malformed, network, and timeout', async () => {
    const fetchCalls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchOk: typeof fetch = async (input, init) => {
      fetchCalls.push({ url: String(input), init });
      return new Response(JSON.stringify({ hello: 'world' }), { status: 200 });
    };

    const okRes = await getJson<{ hello: string }>('https://7tv.io/v3/emote-sets/global', 1000, fetchOk);
    expect(okRes).toEqual({ ok: true, notFound: false, data: { hello: 'world' } });
    expect(fetchCalls[0]?.init?.method).toBe('GET');
    expect(fetchCalls[0]?.init?.headers).toBeUndefined();
    expect(fetchCalls[0]?.init?.signal).toBeInstanceOf(AbortSignal);

    const notFoundRes = await getJson(
      'https://7tv.io/v3/users/twitch/1',
      1000,
      async () => new Response('Not Found', { status: 404 }),
    );
    expect(notFoundRes).toEqual({ ok: true, notFound: true });

    const httpErrRes = await getJson(
      'https://7tv.io/v3/users/twitch/1',
      1000,
      async () => new Response('Server Error', { status: 503 }),
    );
    expect(httpErrRes).toEqual({ ok: false, error: { code: 'http', status: 503 } });

    const malformedRes = await getJson(
      'https://7tv.io/v3/users/twitch/1',
      1000,
      async () => new Response('{not valid json', { status: 200 }),
    );
    expect(malformedRes).toEqual({ ok: false, error: { code: 'malformed' } });

    const networkRes = await getJson('https://7tv.io/v3/users/twitch/1', 1000, async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(networkRes).toEqual({ ok: false, error: { code: 'network' } });

    const timeoutRes = await getJson('https://7tv.io/v3/users/twitch/1', 15, (_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    expect(timeoutRes).toEqual({ ok: false, error: { code: 'timeout' } });

    const client = createHttpClient(fetchOk, 500);
    expect(await client.getJson('https://7tv.io/v3/emote-sets/global')).toEqual({
      ok: true,
      notFound: false,
      data: { hello: 'world' },
    });
  });
});

describe('REMOTE_PROVIDERS registry', () => {
  it('maps each RemoteProvider id to its adapter', () => {
    expect(REMOTE_PROVIDERS['7TV']).toBe(seventvProvider);
    expect(REMOTE_PROVIDERS.FFZ).toBe(ffzProvider);
    expect(REMOTE_PROVIDERS.BTTV).toBe(bttvProvider);
  });
});

describe('7TV provider', () => {
  it('uses embedded emote_set directly, handles zero-width flags accurately, decodes RGBA color, alias, and WEBP allowlist', async () => {
    const userUrl = `https://7tv.io/v3/users/twitch/${CHANNEL.id}`;
    const { http, calls } = makeMockHttp({
      [userUrl]: {
        ok: true,
        notFound: false,
        data: {
          emote_set_id: 'set-123',
          emote_set: {
            id: 'set-123',
            name: 'Forsen Main',
            emotes: [
              {
                // Active bit 0 (1) => zeroWidth: true; aliased name; signed negative RGBA color
                id: 'e1',
                name: 'MyAlias',
                flags: 1,
                data: {
                  id: 'e1',
                  name: 'OriginalName',
                  flags: 0,
                  owner: {
                    username: 'author_login',
                    display_name: 'AuthorDisplay',
                    style: { color: -16711681 }, // 0xff00ffff -> rgba(255, 0, 255, 1)
                  },
                  host: {
                    url: '//cdn.7tv.app/emote/e1',
                    files: [
                      { name: '2x.webp', width: 64, height: 64, format: 'WEBP' },
                      { name: '1x.webp', width: 32, height: 24, format: 'WEBP' },
                      { name: '1x.avif', width: 32, height: 24, format: 'AVIF' },
                    ],
                  },
                },
              },
              {
                // Active bit 8 (256 = Pending) must NOT mark zeroWidth!
                id: 'e2',
                name: 'PendingEmote',
                flags: 256,
                data: {
                  id: 'e2',
                  name: 'PendingEmote',
                  flags: 0,
                  owner: null,
                  host: {
                    url: 'https://cdn.7tv.app/emote/e2',
                    files: [{ name: '1x.png', width: 28, height: 28, format: 'PNG' }],
                  },
                },
              },
              {
                // Data bit 8 (256 = ZeroWidth on EmoteData) => zeroWidth: true
                id: 'e3',
                name: 'DataZeroWidth',
                flags: 0,
                data: {
                  id: 'e3',
                  name: 'DataZeroWidth',
                  flags: 256,
                  owner: { username: 'only_login' },
                  host: {
                    url: '//cdn.7tv.app/emote/e3',
                    files: [{ name: '1x.webp', width: 32, height: 32, format: 'WEBP' }],
                  },
                },
              },
              {
                // Evil CDN host must be dropped
                id: 'e4',
                name: 'EvilHost',
                flags: 0,
                data: {
                  id: 'e4',
                  name: 'EvilHost',
                  flags: 0,
                  host: {
                    url: 'https://evil.example/emote/e4',
                    files: [{ name: '1x.webp', width: 32, height: 32, format: 'WEBP' }],
                  },
                },
              },
            ],
          },
        },
      },
    });

    const sets = await seventvProvider.loadChannel(http, CHANNEL);
    expect(calls).toEqual([userUrl]);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.id).toBe('set-123');
    expect(sets[0]?.scope).toBe('CHANNEL');
    expect(sets[0]?.emotes).toHaveLength(3);

    const [e1, e2, e3] = sets[0]!.emotes;
    expect(e1).toEqual({
      key: '7TV:e1',
      id: 'e1',
      provider: '7TV',
      name: 'MyAlias',
      originalName: 'OriginalName',
      author: { displayName: 'AuthorDisplay', color: 'rgba(255, 0, 255, 1)' },
      zeroWidth: true,
      insertText: 'MyAlias',
      image: {
        kind: 'raster',
        width: 32,
        height: 24,
        sources: [
          { scale: 1, url: 'https://cdn.7tv.app/emote/e1/1x.webp' },
          { scale: 2, url: 'https://cdn.7tv.app/emote/e1/2x.webp' },
        ],
      },
    });

    expect(e2?.zeroWidth).toBe(false);
    expect(e2?.originalName).toBeNull();
    expect(e2?.author).toBeNull();
    expect(e2?.image).toEqual({
      kind: 'raster',
      width: 28,
      height: 28,
      sources: [{ scale: 1, url: 'https://cdn.7tv.app/emote/e2/1x.png' }],
    });

    expect(e3?.zeroWidth).toBe(true);
    expect(e3?.author).toEqual({ displayName: 'only_login', color: null });
  });

  it('falls back to /v3/emote-sets/:id only when embedded emote_set is null and id is valid', async () => {
    const userUrl = `https://7tv.io/v3/users/twitch/${CHANNEL.id}`;
    const setUrl = 'https://7tv.io/v3/emote-sets/01ABC_def-9';
    const { http, calls } = makeMockHttp({
      [userUrl]: {
        ok: true,
        notFound: false,
        data: {
          emote_set: null,
          emote_set_id: '01ABC_def-9',
        },
      },
      [setUrl]: {
        ok: true,
        notFound: false,
        data: {
          id: '01ABC_def-9',
          name: 'Fallback Set',
          emotes: [
            {
              id: 'fb1',
              name: 'Clap',
              flags: 0,
              data: {
                id: 'fb1',
                name: 'Clap',
                flags: 0,
                host: {
                  url: '//cdn.7tv.app/emote/fb1',
                  files: [{ name: '1x.webp', width: 32, height: 32, format: 'WEBP' }],
                },
              },
            },
          ],
        },
      },
    });

    const sets = await seventvProvider.loadChannel(http, CHANNEL);
    expect(calls).toEqual([userUrl, setUrl]);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.emotes[0]?.name).toBe('Clap');

    // Invalid emote_set_id must NOT trigger a fallback fetch
    const badMock = makeMockHttp({
      [userUrl]: {
        ok: true,
        notFound: false,
        data: {
          emote_set: null,
          emote_set_id: '../admin',
        },
      },
    });
    expect(await seventvProvider.loadChannel(badMock.http, CHANNEL)).toEqual([]);
    expect(badMock.calls).toEqual([userUrl]);
  });

  it('maps 404 to [] and loads global emotes', async () => {
    const empty = makeMockHttp({});
    expect(await seventvProvider.loadChannel(empty.http, CHANNEL)).toEqual([]);

    const globalMock = makeMockHttp({
      'https://7tv.io/v3/emote-sets/global': {
        ok: true,
        notFound: false,
        data: {
          id: 'global',
          name: 'Global',
          emotes: [
            {
              id: 'g1',
              name: 'EZ',
              flags: 0,
              data: {
                id: 'g1',
                name: 'EZ',
                flags: 0,
                host: {
                  url: '//cdn.7tv.app/emote/g1',
                  files: [{ name: '1x.webp', width: 32, height: 32, format: 'WEBP' }],
                },
              },
            },
          ],
        },
      },
    });
    const globalSets = await seventvProvider.loadGlobal(globalMock.http);
    expect(globalSets).toHaveLength(1);
    expect(globalSets[0]?.scope).toBe('GLOBAL');
  });
});

describe('FFZ provider', () => {
  it('preserves owner, filters modifiers, prefers animated URLs, and respects default_sets', async () => {
    const globalMock = makeMockHttp({
      'https://api.frankerfacez.com/v1/set/global': {
        ok: true,
        notFound: false,
        data: {
          default_sets: [3],
          sets: {
            '3': {
              id: 3,
              title: 'FFZ Global',
              emoticons: [
                {
                  id: 100,
                  name: 'CatBag',
                  width: 28,
                  height: 28,
                  modifier: false,
                  owner: { name: 'sirstendec', display_name: 'SirStendec' },
                  urls: { '1': 'https://cdn.frankerfacez.com/emote/100/1' },
                  animated: {
                    '2': 'https://cdn.frankerfacez.com/emote/100/animated/2',
                    '1': '//cdn.frankerfacez.com/emote/100/animated/1',
                  },
                },
                {
                  id: 101,
                  name: 'ffzHyper',
                  width: 28,
                  height: 28,
                  modifier: true,
                  owner: { name: 'mod' },
                  urls: { '1': 'https://cdn.frankerfacez.com/emote/101/1' },
                },
              ],
            },
            '999': {
              id: 999,
              title: 'Non-default Set',
              emoticons: [
                {
                  id: 102,
                  name: 'Ignored',
                  width: 28,
                  height: 28,
                  urls: { '1': 'https://cdn.frankerfacez.com/emote/102/1' },
                },
              ],
            },
          },
        },
      },
    });

    const sets = await ffzProvider.loadGlobal(globalMock.http);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.emotes).toHaveLength(1);
    expect(sets[0]?.emotes[0]).toEqual({
      key: 'FFZ:100',
      id: '100',
      provider: 'FFZ',
      name: 'CatBag',
      originalName: null,
      author: { displayName: 'SirStendec', color: null },
      zeroWidth: false,
      insertText: 'CatBag',
      image: {
        kind: 'raster',
        width: 28,
        height: 28,
        sources: [
          { scale: 1, url: 'https://cdn.frankerfacez.com/emote/100/animated/1' },
          { scale: 2, url: 'https://cdn.frankerfacez.com/emote/100/animated/2' },
        ],
        staticUrl: 'https://cdn.frankerfacez.com/emote/100/1',
      },
    });
  });

  it('falls back to static urls, handles missing owner, and maps 404 to []', async () => {
    const channelUrl = `https://api.frankerfacez.com/v1/room/id/${CHANNEL.id}`;
    const channelMock = makeMockHttp({
      [channelUrl]: {
        ok: true,
        notFound: false,
        data: {
          room: { set: 42 },
          sets: {
            '42': {
              id: 42,
              title: 'Channel FFZ',
              emoticons: [
                {
                  id: 200,
                  name: 'LULW',
                  width: 32,
                  height: 32,
                  owner: { name: 'fallback_name' },
                  urls: { '1': 'https://cdn.frankerfacez.com/emote/200/1' },
                },
                {
                  id: 201,
                  name: 'BadCdn',
                  urls: { '1': 'https://evil.example/emote/201/1' },
                },
              ],
            },
          },
        },
      },
    });

    const sets = await ffzProvider.loadChannel(channelMock.http, CHANNEL);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.emotes).toHaveLength(1);
    expect(sets[0]?.emotes[0]?.author).toEqual({ displayName: 'fallback_name', color: null });

    const notFound = makeMockHttp({});
    expect(await ffzProvider.loadChannel(notFound.http, CHANNEL)).toEqual([]);
  });
});

describe('BTTV provider', () => {
  it('combines channelEmotes + sharedEmotes, sets broadcaster author on channel emotes, marks zeroWidth codes, and filters modifiers', async () => {
    const channelUrl = `https://api.betterttv.net/3/cached/users/twitch/${CHANNEL.id}`;
    const mock = makeMockHttp({
      [channelUrl]: {
        ok: true,
        notFound: false,
        data: {
          channelEmotes: [
            { id: 'ch1', code: 'forsenE', width: 28, height: 28, modifier: false },
            { id: 'chMod', code: 'w!', modifier: true },
          ],
          sharedEmotes: [
            {
              id: 'sh1',
              code: 'SoSnowy',
              modifier: false,
              user: { name: 'creator_login', displayName: 'CreatorDisplay' },
            },
            {
              id: 'sh2',
              code: 'NoAuthor',
              modifier: false,
            },
            {
              id: 'shMod',
              code: 'h!',
              modifier: true,
              user: { name: 'mod' },
            },
          ],
        },
      },
    });

    const sets = await bttvProvider.loadChannel(mock.http, CHANNEL);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.scope).toBe('CHANNEL');
    expect(sets[0]?.emotes).toHaveLength(3);

    const [forsenE, soSnowy, noAuthor] = sets[0]!.emotes;
    expect(forsenE).toEqual({
      key: 'BTTV:ch1',
      id: 'ch1',
      provider: 'BTTV',
      name: 'forsenE',
      originalName: null,
      author: { displayName: 'forsen', color: null },
      zeroWidth: false,
      insertText: 'forsenE',
      image: {
        kind: 'raster',
        width: 28,
        height: 28,
        sources: [
          { scale: 1, url: 'https://cdn.betterttv.net/emote/ch1/1x' },
          { scale: 2, url: 'https://cdn.betterttv.net/emote/ch1/2x' },
          { scale: 3, url: 'https://cdn.betterttv.net/emote/ch1/3x' },
        ],
      },
    });

    expect(soSnowy?.zeroWidth).toBe(true);
    expect(soSnowy?.author).toEqual({ displayName: 'CreatorDisplay', color: null });
    expect(noAuthor?.author).toBeNull();
  });

  it('loads global emotes with modifier filtering and maps 404 to []', async () => {
    const globalMock = makeMockHttp({
      'https://api.betterttv.net/3/cached/emotes/global': {
        ok: true,
        notFound: false,
        data: [
          { id: 'g1', code: 'cvHazmat', modifier: false },
          { id: 'g2', code: 'r!', modifier: true },
        ],
      },
    });

    const sets = await bttvProvider.loadGlobal(globalMock.http);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.emotes).toHaveLength(1);
    expect(sets[0]?.emotes[0]?.zeroWidth).toBe(true);

    const notFound = makeMockHttp({});
    expect(await bttvProvider.loadChannel(notFound.http, CHANNEL)).toEqual([]);
  });
});

describe('emoji assets loader', () => {
  it('loads emoji index and validates shard range', async () => {
    const getUrl = vi.fn((path: string) => `safari-web-extension://ext-id/${path}`);
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('emoji/index.json')) {
        return new Response(JSON.stringify([['1f600', '😀', 'grinning-face', 'Smileys & Emotion', 0]]), {
          status: 200,
        });
      }
      return new Response('<svg><g id="1f600"></g></svg>', { status: 200 });
    };

    const rows = await loadEmojiIndex({ getUrl, fetchImpl });
    expect(rows).toEqual([['1f600', '😀', 'grinning-face', 'Smileys & Emotion', 0]]);
    expect(getUrl).toHaveBeenCalledWith('emoji/index.json');

    const svg = await loadEmojiShard(0, { getUrl, fetchImpl });
    expect(svg).toBe('<svg><g id="1f600"></g></svg>');
    expect(getUrl).toHaveBeenCalledWith('emoji/shard-0.svg');

    await expect(loadEmojiShard(-1, { getUrl, fetchImpl })).rejects.toBeInstanceOf(RpcCallError);
    await expect(loadEmojiShard(65, { getUrl, fetchImpl })).rejects.toBeInstanceOf(RpcCallError);
    await expect(loadEmojiShard(1.5, { getUrl, fetchImpl })).rejects.toBeInstanceOf(RpcCallError);
  });
});
