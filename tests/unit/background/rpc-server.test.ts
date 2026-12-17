import { describe, expect, it, vi } from 'vitest';
import { RpcCallError } from '@/background/http';
import type { RemoteProviderAdapter } from '@/background/providers';
import {
  createRpcHandler,
  registerRpcServer,
  type RpcSender,
  type RuntimeMessageLike,
} from '@/background/rpc-server';
import type { EmoteSet, RemoteProvider } from '@/domain/emote';
import type { EmojiIndexRow, RpcResponse } from '@/shared/rpc';

const EXT_ID = 'ext-7tv-safari-test';

function makeStubProviders(overrides?: Partial<Record<RemoteProvider, RemoteProviderAdapter>>) {
  const makeAdapter = (id: RemoteProvider): RemoteProviderAdapter => ({
    id,
    loadGlobal: vi.fn(async (): Promise<EmoteSet[]> => []),
    loadChannel: vi.fn(async (): Promise<EmoteSet[]> => []),
  });

  return {
    '7TV': overrides?.['7TV'] ?? makeAdapter('7TV'),
    FFZ: overrides?.FFZ ?? makeAdapter('FFZ'),
    BTTV: overrides?.BTTV ?? makeAdapter('BTTV'),
  };
}

describe('rpc-server', () => {
  it('rejects requests from mismatched or missing sender.id', async () => {
    const providers = makeStubProviders();
    const handler = createRpcHandler({ extensionId: EXT_ID, providers });

    expect(await handler({ op: 'emotes.global', provider: '7TV' }, { id: 'other-ext' })).toEqual({
      ok: false,
      error: { code: 'bad-request' },
    });
    expect(await handler({ op: 'emotes.global', provider: '7TV' }, {})).toEqual({
      ok: false,
      error: { code: 'bad-request' },
    });
    expect(await handler({ op: 'emotes.global', provider: '7TV' })).toEqual({
      ok: false,
      error: { code: 'bad-request' },
    });
    expect(providers['7TV'].loadGlobal).not.toHaveBeenCalled();
  });

  it('rejects invalid ops, channel IDs, shard bounds, and arbitrary URLs', async () => {
    const providers = makeStubProviders();
    const handler = createRpcHandler({ extensionId: EXT_ID, providers });
    const sender: RpcSender = { id: EXT_ID };

    const invalidRequests = [
      null,
      { op: 'fetch', url: 'https://evil.example/data' },
      { op: 'emotes.global', provider: 'TWITCH' },
      {
        op: 'emotes.channel',
        provider: '7TV',
        channel: { id: '../admin', login: 'x', displayName: 'x' },
      },
      { op: 'emoji.shard', shard: 99 },
      { op: 'emoji.shard', shard: -1 },
    ];

    for (const req of invalidRequests) {
      expect(await handler(req, sender)).toEqual({
        ok: false,
        error: { code: 'bad-request' },
      });
    }
  });

  it('dispatches all fixed operations and maps RpcCallError cleanly', async () => {
    const sampleSet: EmoteSet = {
      id: 'set-1',
      provider: '7TV',
      scope: 'GLOBAL',
      name: 'Global',
      iconUrl: null,
      emotes: [],
    };
    const providers = makeStubProviders({
      '7TV': {
        id: '7TV',
        loadGlobal: vi.fn(async () => [sampleSet]),
        loadChannel: vi.fn(async () => {
          throw new RpcCallError({ code: 'http', status: 502 });
        }),
      },
    });
    const rows: EmojiIndexRow[] = [['1f600', '😀', 'grinning-face', 'Smileys & Emotion', 0]];
    const loadEmojiIndex = vi.fn(async () => rows);
    const loadEmojiShard = vi.fn(async (shard: number) => `<svg data-shard="${shard}"></svg>`);

    const handler = createRpcHandler({
      extensionId: EXT_ID,
      providers,
      loadEmojiIndex,
      loadEmojiShard,
    });
    const sender: RpcSender = { id: EXT_ID };

    expect(await handler({ op: 'emotes.global', provider: '7TV' }, sender)).toEqual({
      ok: true,
      data: [sampleSet],
    });
    expect(
      await handler(
        {
          op: 'emotes.channel',
          provider: '7TV',
          channel: { id: '22484632', login: 'forsen', displayName: 'forsen' },
        },
        sender,
      ),
    ).toEqual({
      ok: false,
      error: { code: 'http', status: 502 },
    });
    expect(await handler({ op: 'emoji.index' }, sender)).toEqual({ ok: true, data: rows });
    expect(await handler({ op: 'emoji.shard', shard: 3 }, sender)).toEqual({
      ok: true,
      data: '<svg data-shard="3"></svg>',
    });
  });

  it('deduplicates identical in-flight promises and allows fresh fetches after settlement', async () => {
    let resolveLoad!: (sets: EmoteSet[]) => void;
    let callCount = 0;

    const providers = makeStubProviders({
      FFZ: {
        id: 'FFZ',
        loadGlobal: vi.fn(async () => []),
        loadChannel: vi.fn(() => {
          callCount += 1;
          return new Promise<EmoteSet[]>((resolve) => {
            resolveLoad = resolve;
          });
        }),
      },
    });

    const handler = createRpcHandler({ extensionId: EXT_ID, providers });
    const sender: RpcSender = { id: EXT_ID };
    const req = {
      op: 'emotes.channel',
      provider: 'FFZ',
      channel: { id: '12345', login: 'test', displayName: 'Test' },
    };

    const p1 = handler(req, sender);
    const p2 = handler(req, sender);
    expect(callCount).toBe(1);

    const set: EmoteSet = {
      id: 'ffz-1',
      provider: 'FFZ',
      scope: 'CHANNEL',
      name: 'Test',
      iconUrl: null,
      emotes: [],
    };
    resolveLoad([set]);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual({ ok: true, data: [set] });
    expect(r2).toEqual({ ok: true, data: [set] });

    // After settlement, a subsequent call starts a fresh fetch
    const p3 = handler(req, sender);
    expect(callCount).toBe(2);
    resolveLoad([]);
    expect(await p3).toEqual({ ok: true, data: [] });
  });

  it('registerRpcServer returns true synchronously and sends async response via sendResponse', async () => {
    type Listener = Parameters<RuntimeMessageLike['onMessage']['addListener']>[0];
    let registered: Listener | null = null;

    const fakeRuntime: RuntimeMessageLike = {
      id: EXT_ID,
      onMessage: {
        addListener(fn) {
          registered = fn;
        },
        removeListener(fn) {
          if (registered === fn) {
            registered = null;
          }
        },
      },
    };

    const loadEmojiShard = vi.fn(async (shard: number) => `<svg id="s${shard}"/>`);
    const dispose = registerRpcServer(fakeRuntime, { loadEmojiShard });

    expect(registered).not.toBeNull();

    const replies: Array<RpcResponse<unknown>> = [];
    let resolveReply!: () => void;
    const replyDone = new Promise<void>((resolve) => {
      resolveReply = resolve;
    });

    const syncReturn = registered!(
      { op: 'emoji.shard', shard: 2 },
      { id: EXT_ID },
      (reply) => {
        replies.push(reply);
        resolveReply();
      },
    );

    // Safari MV3 requires synchronous boolean `true` to keep the response channel open.
    expect(syncReturn).toBe(true);
    await replyDone;
    expect(replies).toEqual([{ ok: true, data: '<svg id="s2"/>' }]);

    dispose();
    expect(registered).toBeNull();
  });
});
