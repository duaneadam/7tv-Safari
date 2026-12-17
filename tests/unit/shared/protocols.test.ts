import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import {
  BRIDGE_TAG,
  decodeBridgeMessage,
  encodeBridgeMessage,
  type ToExtension,
  type ToPage,
} from '@/shared/bridge-protocol';
import { isValidRpcRequest } from '@/shared/rpc';

const ORIGIN = 'https://www.twitch.tv';

describe('bridge-protocol', () => {
  it('encodes Vue reactive() Proxies into structuredClone-safe envelopes without DataCloneError', () => {
    const reactiveMsg = reactive<ToExtension>({
      t: 'twitch-sets',
      channelId: '12345',
      sets: [
        {
          id: 'set-1',
          owner: {
            id: '12345',
            displayName: 'Streamer',
            avatarUrl: 'https://static-cdn.jtvnw.net/avatar.png',
          },
          emotes: [{ id: '425618', token: 'LUL' }],
        },
      ],
    });

    const envelope = encodeBridgeMessage('ext', reactiveMsg);
    expect(envelope.stv).toBe(BRIDGE_TAG);
    expect(envelope.to).toBe('ext');
    expect(typeof envelope.body).toBe('string');

    // WebKit postMessage uses structured clone; this throws DataCloneError on raw Vue Proxies
    const cloned = structuredClone(envelope);
    const decoded = decodeBridgeMessage(
      { source: window, origin: ORIGIN, data: cloned },
      'ext',
      ORIGIN,
    );
    expect(decoded).toEqual({
      t: 'twitch-sets',
      channelId: '12345',
      sets: [
        {
          id: 'set-1',
          owner: {
            id: '12345',
            displayName: 'Streamer',
            avatarUrl: 'https://static-cdn.jtvnw.net/avatar.png',
          },
          emotes: [{ id: '425618', token: 'LUL' }],
        },
      ],
    });
  });

  it('round-trips all ToExtension and ToPage variants', () => {
    const toExtCases: ToExtension[] = [
      { t: 'channel', channel: { id: '42', login: 'forsen', displayName: 'forsen' } },
      { t: 'channel', channel: null },
      { t: 'twitch-sets', channelId: '42', sets: [] },
      { t: 'native-picker', open: true },
      { t: 'gif-availability', available: false },
      { t: 'reply', id: 1, ok: true },
      { t: 'reply', id: 2, ok: false, reason: 'input-not-found' },
      { t: 'reply', id: 3, ok: false, reason: 'picker-not-found' },
      { t: 'reply', id: 4, ok: false, reason: 'threw' },
    ];

    for (const msg of toExtCases) {
      const env = encodeBridgeMessage('ext', msg);
      expect(
        decodeBridgeMessage({ source: window, origin: ORIGIN, data: env }, 'ext', ORIGIN),
      ).toEqual(msg);
    }

    const toPageCases: ToPage[] = [
      { t: 'hello' },
      { t: 'command', id: 10, command: { k: 'insert', text: 'KEKW' } },
      { t: 'command', id: 11, command: { k: 'open-gifs' } },
      { t: 'command', id: 12, command: { k: 'close-native-menus' } },
    ];

    for (const msg of toPageCases) {
      const env = encodeBridgeMessage('page', msg);
      expect(
        decodeBridgeMessage({ source: window, origin: ORIGIN, data: env }, 'page', ORIGIN),
      ).toEqual(msg);
    }
  });

  it('rejects forged origin, source, tag, direction, and malformed bodies', () => {
    const validExt = encodeBridgeMessage('ext', { t: 'native-picker', open: true });

    // Forged origin / empty origin
    expect(
      decodeBridgeMessage({ source: window, origin: 'https://evil.com', data: validExt }, 'ext', ORIGIN),
    ).toBeNull();
    expect(
      decodeBridgeMessage({ source: window, origin: '', data: validExt }, 'ext', ''),
    ).toBeNull();

    // Forged or null source
    expect(
      decodeBridgeMessage({ source: {}, origin: ORIGIN, data: validExt }, 'ext', ORIGIN),
    ).toBeNull();
    expect(
      decodeBridgeMessage({ source: null, origin: ORIGIN, data: validExt }, 'ext', ORIGIN),
    ).toBeNull();

    // Wrong tag
    expect(
      decodeBridgeMessage(
        { source: window, origin: ORIGIN, data: { ...validExt, stv: 'other/1' } },
        'ext',
        ORIGIN,
      ),
    ).toBeNull();

    // Wrong direction
    expect(
      decodeBridgeMessage({ source: window, origin: ORIGIN, data: validExt }, 'page', ORIGIN),
    ).toBeNull();

    // Non-JSON body
    expect(
      decodeBridgeMessage(
        { source: window, origin: ORIGIN, data: { stv: BRIDGE_TAG, to: 'ext', body: '{bad json' } },
        'ext',
        ORIGIN,
      ),
    ).toBeNull();

    // Malformed message shapes
    const badBodies = [
      { t: 'unknown' },
      { t: 'channel', channel: { id: '', login: 'a', displayName: 'A' } },
      { t: 'twitch-sets', channelId: '', sets: [] },
      { t: 'twitch-sets', channelId: '1', sets: [{ id: 's', owner: null, emotes: [{ id: 1, token: 'a' }] }] },
      { t: 'native-picker', open: 'yes' },
      { t: 'gif-availability', available: 1 },
      { t: 'reply', id: '1', ok: true },
      { t: 'reply', id: 1, ok: false, reason: 'made-up' },
    ];

    for (const body of badBodies) {
      expect(
        decodeBridgeMessage(
          {
            source: window,
            origin: ORIGIN,
            data: { stv: BRIDGE_TAG, to: 'ext', body: JSON.stringify(body) },
          },
          'ext',
          ORIGIN,
        ),
      ).toBeNull();
    }

    const badPageBodies = [
      { t: 'command', id: 1, command: { k: 'insert', text: 123 } },
      { t: 'command', id: 1, command: { k: 'eval', code: 'alert(1)' } },
      { t: 'command', id: Number.NaN, command: { k: 'open-gifs' } },
    ];

    for (const body of badPageBodies) {
      expect(
        decodeBridgeMessage(
          {
            source: window,
            origin: ORIGIN,
            data: { stv: BRIDGE_TAG, to: 'page', body: JSON.stringify(body) },
          },
          'page',
          ORIGIN,
        ),
      ).toBeNull();
    }
  });
});

describe('rpc request guard', () => {
  it('accepts all valid RPC request variants', () => {
    expect(isValidRpcRequest({ op: 'emotes.global', provider: '7TV' })).toBe(true);
    expect(isValidRpcRequest({ op: 'emotes.global', provider: 'FFZ' })).toBe(true);
    expect(isValidRpcRequest({ op: 'emotes.global', provider: 'BTTV' })).toBe(true);
    expect(
      isValidRpcRequest({
        op: 'emotes.channel',
        provider: '7TV',
        channel: { id: '22484632', login: 'forsen', displayName: 'forsen' },
      }),
    ).toBe(true);
    expect(isValidRpcRequest({ op: 'emoji.index' })).toBe(true);
    expect(isValidRpcRequest({ op: 'emoji.shard', shard: 0 })).toBe(true);
    expect(isValidRpcRequest({ op: 'emoji.shard', shard: 64 })).toBe(true);
  });

  it('rejects invalid providers, channel IDs, shards, and arbitrary URLs', () => {
    const invalid = [
      null,
      undefined,
      'emotes.global',
      [],
      { op: 'fetch', url: 'https://evil.example/secret' },
      { op: 'emotes.global', provider: 'TWITCH' },
      { op: 'emotes.global', provider: 'EMOJI' },
      { op: 'emotes.global', provider: 'constructor' },
      {
        op: 'emotes.channel',
        provider: '7TV',
        channel: { id: '../admin', login: 'x', displayName: 'x' },
      },
      {
        op: 'emotes.channel',
        provider: '7TV',
        channel: { id: '', login: 'x', displayName: 'x' },
      },
      {
        op: 'emotes.channel',
        provider: '7TV',
        channel: { id: '123456789012345678901', login: 'x', displayName: 'x' }, // 21 digits
      },
      {
        op: 'emotes.channel',
        provider: '7TV',
        channel: { id: '123', login: 42, displayName: 'x' },
      },
      { op: 'emoji.shard', shard: -1 },
      { op: 'emoji.shard', shard: 65 },
      { op: 'emoji.shard', shard: 1.5 },
      { op: 'emoji.shard', shard: Number.NaN },
      { op: 'emoji.shard', shard: '0' },
    ];

    for (const payload of invalid) {
      expect(isValidRpcRequest(payload)).toBe(false);
    }
  });
});
