import { browser } from 'wxt/browser';
import type { RemoteProvider } from '../domain/emote';
import {
  isValidRpcRequest,
  type EmojiIndexRow,
  type RpcRequest,
  type RpcResponse,
  type RpcResult,
} from '../shared/rpc';
import { loadEmojiIndex as defaultLoadEmojiIndex, loadEmojiShard as defaultLoadEmojiShard } from './emoji-assets';
import { createHttpClient, isRpcCallError, type HttpClient } from './http';
import { REMOTE_PROVIDERS, type RemoteProviderAdapter } from './providers';

export interface RpcSender {
  readonly id?: string;
}

export interface RpcHandlerDeps {
  readonly extensionId: string;
  readonly http?: HttpClient;
  readonly providers?: Readonly<Record<RemoteProvider, RemoteProviderAdapter>>;
  readonly loadEmojiIndex?: () => Promise<EmojiIndexRow[]>;
  readonly loadEmojiShard?: (shard: number) => Promise<string>;
}

export type RpcHandler = (
  message: unknown,
  sender?: RpcSender,
) => Promise<RpcResponse<RpcResult[keyof RpcResult]>>;

export interface RuntimeMessageLike {
  readonly id?: string;
  readonly onMessage: {
    addListener(
      listener: (
        message: unknown,
        sender: RpcSender,
        sendResponse: (response: RpcResponse<RpcResult[keyof RpcResult]>) => void,
      ) => boolean | void,
    ): void;
    removeListener?(
      listener: (
        message: unknown,
        sender: RpcSender,
        sendResponse: (response: RpcResponse<RpcResult[keyof RpcResult]>) => void,
      ) => boolean | void,
    ): void;
  };
}

function requestDedupeKey(req: RpcRequest): string {
  switch (req.op) {
    case 'emotes.global':
      return `emotes.global:${req.provider}`;
    case 'emotes.channel':
      return `emotes.channel:${req.provider}:${req.channel.id}`;
    case 'emoji.index':
      return 'emoji.index';
    case 'emoji.shard':
      return `emoji.shard:${req.shard}`;
  }
}

export function createRpcHandler(deps: RpcHandlerDeps): RpcHandler {
  const http = deps.http ?? createHttpClient();
  const providers = deps.providers ?? REMOTE_PROVIDERS;
  const loadEmojiIndex = deps.loadEmojiIndex ?? (() => defaultLoadEmojiIndex());
  const loadEmojiShard = deps.loadEmojiShard ?? ((shard: number) => defaultLoadEmojiShard(shard));
  const inFlight = new Map<string, Promise<RpcResponse<RpcResult[keyof RpcResult]>>>();

  async function dispatch(req: RpcRequest): Promise<RpcResponse<RpcResult[keyof RpcResult]>> {
    try {
      switch (req.op) {
        case 'emotes.global': {
          const data = await providers[req.provider].loadGlobal(http);
          return { ok: true, data };
        }
        case 'emotes.channel': {
          const data = await providers[req.provider].loadChannel(http, req.channel);
          return { ok: true, data };
        }
        case 'emoji.index': {
          const data = await loadEmojiIndex();
          return { ok: true, data };
        }
        case 'emoji.shard': {
          const data = await loadEmojiShard(req.shard);
          return { ok: true, data };
        }
      }
    } catch (error) {
      if (isRpcCallError(error)) {
        return { ok: false, error: error.rpcError };
      }
      return { ok: false, error: { code: 'network' } };
    }
  }

  return (
    message: unknown,
    sender?: RpcSender,
  ): Promise<RpcResponse<RpcResult[keyof RpcResult]>> => {
    if (
      typeof deps.extensionId !== 'string' ||
      deps.extensionId.length === 0 ||
      sender?.id !== deps.extensionId
    ) {
      return Promise.resolve({ ok: false, error: { code: 'bad-request' } });
    }

    if (!isValidRpcRequest(message)) {
      return Promise.resolve({ ok: false, error: { code: 'bad-request' } });
    }

    const key = requestDedupeKey(message);
    const existing = inFlight.get(key);
    if (existing !== undefined) {
      return existing;
    }

    const pending = dispatch(message).finally(() => {
      inFlight.delete(key);
    });
    inFlight.set(key, pending);
    return pending;
  };
}

export function registerRpcServer(
  runtime: RuntimeMessageLike = browser.runtime as unknown as RuntimeMessageLike,
  deps?: Omit<RpcHandlerDeps, 'extensionId'> & { readonly extensionId?: string },
): () => void {
  const handler = createRpcHandler({
    ...deps,
    extensionId: deps?.extensionId ?? runtime.id ?? '',
  });

  // Synchronous listener returning true keeps Safari MV3's sendResponse channel alive.
  const listener = (
    message: unknown,
    sender: RpcSender,
    sendResponse: (response: RpcResponse<RpcResult[keyof RpcResult]>) => void,
  ): true => {
    void handler(message, sender)
      .then((reply) => {
        sendResponse(reply);
      })
      .catch(() => {
        sendResponse({ ok: false, error: { code: 'network' } });
      });
    return true;
  };

  runtime.onMessage.addListener(listener);
  return () => {
    runtime.onMessage.removeListener?.(listener);
  };
}
