import { REMOTE_PROVIDERS, type ChannelRef, type EmoteSet, type RemoteProvider } from '../domain/emote';
import type { RpcError, RpcErrorCode } from '../domain/state';

export type { RpcError, RpcErrorCode };

export type EmojiIndexRow = readonly [
  glyph: string,
  char: string,
  name: string,
  group: string,
  shard: number,
];

export type RpcRequest =
  | { readonly op: 'emotes.global'; readonly provider: RemoteProvider }
  | { readonly op: 'emotes.channel'; readonly provider: RemoteProvider; readonly channel: ChannelRef }
  | { readonly op: 'emoji.index' }
  | { readonly op: 'emoji.shard'; readonly shard: number };

export interface RpcResult {
  readonly 'emotes.global': readonly EmoteSet[];
  readonly 'emotes.channel': readonly EmoteSet[];
  readonly 'emoji.index': readonly EmojiIndexRow[];
  readonly 'emoji.shard': string;
}

export type RpcResponse<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: RpcError };

const REMOTE_PROVIDER_SET: ReadonlySet<string> = new Set<RemoteProvider>(REMOTE_PROVIDERS);
const CHANNEL_ID_RE = /^\d{1,20}$/;
const MAX_EMOJI_SHARD = 64;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRemoteProvider(value: unknown): value is RemoteProvider {
  return typeof value === 'string' && REMOTE_PROVIDER_SET.has(value);
}

export function isValidRpcRequest(value: unknown): value is RpcRequest {
  if (!isRecord(value)) {
    return false;
  }

  switch (value.op) {
    case 'emotes.global':
      return isRemoteProvider(value.provider);

    case 'emotes.channel':
      return (
        isRemoteProvider(value.provider) &&
        isRecord(value.channel) &&
        typeof value.channel.id === 'string' &&
        CHANNEL_ID_RE.test(value.channel.id) &&
        typeof value.channel.login === 'string' &&
        typeof value.channel.displayName === 'string'
      );

    case 'emoji.index':
      return true;

    case 'emoji.shard':
      return (
        typeof value.shard === 'number' &&
        Number.isInteger(value.shard) &&
        value.shard >= 0 &&
        value.shard <= MAX_EMOJI_SHARD
      );

    default:
      return false;
  }
}
