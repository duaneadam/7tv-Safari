import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBridgeClient } from '../../src/content/bridge-client';
import { createChannelLoader } from '../../src/content/channel-loader';
import { buildEmojiSets, createEmojiSpriteManager } from '../../src/content/emoji-sprites';
import { createRpcClient, type RpcCaller } from '../../src/content/rpc-client';
import { createAppStore } from '../../src/content/store';
import { normalizeTwitchSets } from '../../src/content/twitch-emotes';
import type { ChannelRef, EmoteSet } from '../../src/domain/emote';
import { encodeBridgeMessage } from '../../src/shared/bridge-protocol';
import type { EmojiIndexRow, RpcRequest, RpcResponse } from '../../src/shared/rpc';

function makeMockRpc(handler: (req: RpcRequest) => Promise<RpcResponse<unknown>>): RpcCaller {
  return ((req: RpcRequest) => handler(req)) as RpcCaller;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeSet(provider: '7TV' | 'FFZ' | 'BTTV', id: string, emoteName: string): EmoteSet {
  const scope = id.includes('global') ? 'GLOBAL' : 'CHANNEL';
  return {
    id,
    provider,
    scope,
    name: id,
    iconUrl: null,
    emotes: [
      {
        key: `${provider}:${id}:${emoteName}`,
        id: `${id}:${emoteName}`,
        provider,
        name: emoteName,
        originalName: null,
        author: null,
        zeroWidth: false,
        insertText: emoteName,
        image: {
          kind: 'raster',
          width: 32,
          height: 32,
          sources: [{ scale: 1, url: 'https://cdn.7tv.app/emote/1/1x.webp' }],
        },
      },
    ],
  };
}

describe('channel-loader', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('drops slow A1 response on A -> B -> A navigation race and keeps A2', async () => {
    const store = createAppStore();
    const channelA: ChannelRef = { id: '100', login: 'alpha', displayName: 'Alpha' };
    const channelB: ChannelRef = { id: '200', login: 'beta', displayName: 'Beta' };

    const a1SevenTv = deferred<RpcResponse<readonly EmoteSet[]>>();
    const bSevenTv = deferred<RpcResponse<readonly EmoteSet[]>>();
    const a2SevenTv = deferred<RpcResponse<readonly EmoteSet[]>>();
    let aCalls = 0;

    const callRpc = makeMockRpc(async (req) => {
      if (req.op === 'emotes.channel') {
        if (req.provider === '7TV' && req.channel.id === '100') {
          aCalls += 1;
          return aCalls === 1 ? a1SevenTv.promise : a2SevenTv.promise;
        }
        if (req.provider === '7TV' && req.channel.id === '200') {
          return bSevenTv.promise;
        }
        return { ok: true, data: [] };
      }
      return { ok: true, data: [] };
    });

    const tabController = new AbortController();
    const loader = createChannelLoader({ store, callRpc });

    const pA1 = loader.setChannel(channelA, tabController.signal);
    const pB = loader.setChannel(channelB, tabController.signal);
    const pA2 = loader.setChannel(channelA, tabController.signal);

    // Resolve A2 first, then stale A1 and stale B afterwards
    a2SevenTv.resolve({ ok: true, data: [makeSet('7TV', 'a2', 'FreshA2')] });
    await pA2;

    expect(store.catalog.value.chat.has('FreshA2')).toBe(true);

    // Late A1 arrives for same channel ID 100 — MUST be dropped because A1's AbortController aborted
    a1SevenTv.resolve({ ok: true, data: [makeSet('7TV', 'a1', 'StaleA1')] });
    bSevenTv.resolve({ ok: true, data: [makeSet('7TV', 'b1', 'StaleB')] });
    await Promise.all([pA1, pB]);

    expect(store.catalog.value.chat.has('FreshA2')).toBe(true);
    expect(store.catalog.value.chat.has('StaleA1')).toBe(false);
    expect(store.catalog.value.chat.has('StaleB')).toBe(false);
  });

  it('supports same-channel provider retry without disturbing other slots', async () => {
    const store = createAppStore();
    const channel: ChannelRef = { id: '55', login: 'chan', displayName: 'Chan' };
    let ffzAttempts = 0;

    const callRpc = makeMockRpc(async (req) => {
      if (req.op === 'emotes.channel') {
        if (req.provider === '7TV') {
          return { ok: true, data: [makeSet('7TV', 'c7', 'SevenOk')] };
        }
        if (req.provider === 'FFZ') {
          ffzAttempts += 1;
          if (ffzAttempts === 1) {
            return { ok: false, error: { code: 'http', status: 503 } };
          }
          return { ok: true, data: [makeSet('FFZ', 'cf', 'FfzRecovered')] };
        }
        return { ok: true, data: [] };
      }
      return { ok: true, data: [] };
    });

    const tabController = new AbortController();
    const loader = createChannelLoader({ store, callRpc });

    await loader.setChannel(channel, tabController.signal);
    expect(store.state.value.channel?.slots['7TV'].status).toBe('ready');
    expect(store.state.value.channel?.slots.FFZ.status).toBe('failed');

    await loader.retryProvider('FFZ', 'CHANNEL');
    expect(store.state.value.channel?.slots['7TV'].status).toBe('ready');
    expect(store.state.value.channel?.slots.FFZ.status).toBe('ready');
    expect(store.catalog.value.chat.has('SevenOk')).toBe(true);
    expect(store.catalog.value.chat.has('FfzRecovered')).toBe(true);
  });

  it('loads globals and emoji index independently and keeps them across channel switches', async () => {
    const store = createAppStore();
    const emojiRows: EmojiIndexRow[] = [
      ['1f600', '😀', 'grinning-face', 'Smileys & Emotion', 0],
      ['1f1fa-1f1f8', '🇺🇸', 'flag-us', 'Flags', 1],
    ];

    const callRpc = makeMockRpc(async (req) => {
      if (req.op === 'emotes.global' && req.provider === '7TV') {
        return { ok: true, data: [makeSet('7TV', 'global-7tv', 'Global7')] };
      }
      if (req.op === 'emotes.global') {
        return { ok: true, data: [] };
      }
      if (req.op === 'emoji.index') {
        return { ok: true, data: emojiRows };
      }
      if (req.op === 'emotes.channel' && req.provider === '7TV') {
        return {
          ok: true,
          data: [makeSet('7TV', `ch-${req.channel.id}`, `Emote${req.channel.id}`)],
        };
      }
      return { ok: true, data: [] };
    });

    const tabController = new AbortController();
    const loader = createChannelLoader({ store, callRpc });

    await loader.loadGlobals(tabController.signal);
    expect(store.catalog.value.chat.has('Global7')).toBe(true);
    expect(store.catalog.value.emojiByChar.get('😀')?.name).toBe('grinning-face');

    await loader.setChannel({ id: '1', login: 'a', displayName: 'A' }, tabController.signal);
    expect(store.catalog.value.chat.has('Emote1')).toBe(true);
    expect(store.catalog.value.chat.has('Global7')).toBe(true);

    await loader.setChannel({ id: '2', login: 'b', displayName: 'B' }, tabController.signal);
    expect(store.catalog.value.chat.has('Emote1')).toBe(false);
    expect(store.catalog.value.chat.has('Emote2')).toBe(true);
    expect(store.catalog.value.chat.has('Global7')).toBe(true);
    expect(store.catalog.value.emojiByChar.has('😀')).toBe(true);
  });

  it('retries once on undefined RPC reply (stopped Safari SW) and returns timeout if second also undefined', async () => {
    const sendMessage = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ ok: true, data: [] });

    const rpc = createRpcClient({ sendMessage, timeoutMs: 500 });
    const recovered = await rpc({ op: 'emotes.global', provider: '7TV' });
    expect(recovered).toEqual({ ok: true, data: [] });
    expect(sendMessage).toHaveBeenCalledTimes(2);

    const alwaysUndefined = vi.fn().mockResolvedValue(undefined);
    const rpc2 = createRpcClient({ sendMessage: alwaysUndefined, timeoutMs: 500 });
    const failed = await rpc2({ op: 'emotes.global', provider: 'FFZ' });
    expect(failed).toEqual({ ok: false, error: { code: 'timeout' } });
    expect(alwaysUndefined).toHaveBeenCalledTimes(2);
  });

  it('sends hello, dispatches bridge messages, and rejects pending commands on abort', async () => {
    const controller = new AbortController();
    const posted: unknown[] = [];
    const postSpy = vi.spyOn(window, 'postMessage').mockImplementation((msg: unknown) => {
      posted.push(msg);
    });

    const onChannel = vi.fn();
    const onTwitchSets = vi.fn();
    const onNativePicker = vi.fn();
    const onGifAvailability = vi.fn();

    const client = createBridgeClient(controller.signal, {
      onChannel,
      onTwitchSets,
      onNativePicker,
      onGifAvailability,
    });

    // Sends hello immediately on start
    expect(posted).toHaveLength(1);
    expect((posted[0] as { to: string; body: string }).to).toBe('page');
    expect(JSON.parse((posted[0] as { body: string }).body)).toEqual({ t: 'hello' });

    // Deliver inbound messages from main world
    const origin = window.location.origin;
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        origin,
        data: encodeBridgeMessage('ext', {
          t: 'channel',
          channel: { id: '123', login: 'test', displayName: 'Test' },
        }),
      }),
    );
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        origin,
        data: encodeBridgeMessage('ext', { t: 'native-picker', open: true }),
      }),
    );
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        origin,
        data: encodeBridgeMessage('ext', { t: 'gif-availability', available: false }),
      }),
    );

    expect(onChannel).toHaveBeenCalledWith({ id: '123', login: 'test', displayName: 'Test' });
    expect(onNativePicker).toHaveBeenCalledWith(true);
    expect(onGifAvailability).toHaveBeenCalledWith(false);

    // Command resolves on matching reply
    const cmd1 = client.sendCommand({ k: 'insert', text: 'KEKW' });
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        origin,
        data: encodeBridgeMessage('ext', { t: 'reply', id: 1, ok: true }),
      }),
    );
    expect(await cmd1).toEqual({ ok: true });

    // Pending command rejects when signal aborts
    const cmd2 = client.sendCommand({ k: 'open-gifs' });
    controller.abort();
    await expect(cmd2).rejects.toThrow('Bridge client aborted');

    postSpy.mockRestore();
  });

  it('normalizes Twitch sets, maps regex smileys, skips unmapped regex, and merges same-owner sets', () => {
    const sets = normalizeTwitchSets(
      [
        {
          id: 'sub-1',
          owner: {
            id: '10',
            displayName: 'Streamer',
            avatarUrl: 'https://static-cdn.jtvnw.net/avatar/10.png',
          },
          emotes: [{ id: 'e1', token: 'subHi' }],
        },
        {
          id: 'sub-2',
          owner: {
            id: '10',
            displayName: 'Streamer',
            avatarUrl: 'https://static-cdn.jtvnw.net/avatar/10.png',
          },
          emotes: [{ id: 'e2', token: 'subBye' }],
        },
        {
          id: 'global',
          owner: null,
          emotes: [
            { id: '1', token: '\\:-?\\)' },
            { id: '2', token: '\\<3' },
            { id: '3', token: 'B-?\\)' },
            { id: '4', token: 'Kappa' },
            { id: '5', token: 'unmapped[a-z]+regex' },
          ],
        },
      ],
      'dark',
    );

    expect(sets).toHaveLength(2);
    expect(sets[0]!.scope).toBe('CHANNEL');
    expect(sets[0]!.name).toBe('Streamer');
    expect(sets[0]!.emotes.map((e) => e.name)).toEqual(['subHi', 'subBye']);
    expect(sets[0]!.emotes[0]!.image.kind).toBe('raster');
    if (sets[0]!.emotes[0]!.image.kind === 'raster') {
      expect(sets[0]!.emotes[0]!.image.sources.map((s) => s.url)).toEqual([
        'https://static-cdn.jtvnw.net/emoticons/v2/e1/default/dark/1.0',
        'https://static-cdn.jtvnw.net/emoticons/v2/e1/default/dark/2.0',
        'https://static-cdn.jtvnw.net/emoticons/v2/e1/default/dark/3.0',
      ]);
    }

    expect(sets[1]!.scope).toBe('GLOBAL');
    expect(sets[1]!.emotes.map((e) => e.name)).toEqual([':)', '<3', 'B)', 'Kappa']);
  });

  it('dedupes emoji shard loads, parses glyphs into SVG data URLs, rejects scripts, and orders 9 categories', async () => {
    const fetchShard = vi.fn(async (shard: number) => {
      if (shard === 0) {
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><defs><g id="1f600"><circle cx="18" cy="18" r="18"/></g></defs></svg>';
      }
      return '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="bad" onclick="alert(1)"><script>alert(1)</script></g></defs></svg>';
    });

    const sprites = createEmojiSpriteManager(fetchShard);
    await Promise.all([sprites.loadShard(0), sprites.loadShard(0)]);
    expect(fetchShard).toHaveBeenCalledTimes(1);
    expect(sprites.version.value).toBe(1);

    const dataUrl = sprites.getDataUrl('1f600');
    expect(dataUrl).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(dataUrl!)).toContain('viewBox="0 0 36 36"');
    expect(decodeURIComponent(dataUrl!)).toContain('id="1f600"');

    await expect(sprites.loadShard(1)).rejects.toThrow();
    expect(sprites.getDataUrl('bad')).toBeNull();

    const ordered = buildEmojiSets([
      ['1f1fa-1f1f8', '🇺🇸', 'flag-us', 'Flags', 9],
      ['1f600', '😀', 'grinning-face', 'Smileys & Emotion', 0],
      ['1f436', '🐶', 'dog-face', 'Animals & Nature', 2],
    ]);
    expect(ordered.map((s) => s.name)).toEqual(['Smileys & Emotion', 'Animals & Nature', 'Flags']);
    expect(ordered[0]!.emotes[0]!.image).toEqual({ kind: 'sprite', glyph: '1f600', shard: 0 });

    // Real packaged shard-0.svg parses cleanly without errors
    const realShard = readFileSync(resolve(process.cwd(), 'public/emoji/shard-0.svg'), 'utf8');
    const realSprites = createEmojiSpriteManager(async () => realShard);
    await realSprites.loadShard(0);
    expect(realSprites.getDataUrl('1f600')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });

  it('returns timeout error when RPC exceeds timeoutMs', async () => {
    vi.useFakeTimers();
    const neverResolves = vi.fn(() => new Promise(() => {}));
    const rpc = createRpcClient({ sendMessage: neverResolves, timeoutMs: 15_000 });

    const pending = rpc({ op: 'emoji.index' });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await pending).toEqual({ ok: false, error: { code: 'timeout' } });
  });
});
