import { browser } from 'wxt/browser';
import type { RpcError, RpcRequest, RpcResponse, RpcResult } from '../shared/rpc';

export type RpcRequestFor<K extends RpcRequest['op']> = Extract<RpcRequest, { readonly op: K }>;

export type RpcCaller = <K extends RpcRequest['op']>(
  req: RpcRequestFor<K>,
) => Promise<RpcResponse<RpcResult[K]>>;

export interface RpcClientOptions {
  readonly timeoutMs?: number;
  readonly sendMessage?: (req: RpcRequest) => Promise<unknown>;
}

const DEFAULT_TIMEOUT_MS = 15_000;

const VALID_ERROR_CODES = new Set<RpcError['code']>([
  'http',
  'network',
  'timeout',
  'malformed',
  'bad-request',
]);

function isRpcResponse<T>(value: unknown): value is RpcResponse<T> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (record.ok === true) {
    return 'data' in record;
  }
  if (record.ok === false && typeof record.error === 'object' && record.error !== null) {
    const err = record.error as Record<string, unknown>;
    return typeof err.code === 'string' && VALID_ERROR_CODES.has(err.code as RpcError['code']);
  }
  return false;
}

function defaultSendMessage(req: RpcRequest): Promise<unknown> {
  return browser.runtime.sendMessage(req);
}

type AttemptOutcome<T> =
  | { readonly kind: 'response'; readonly value: RpcResponse<T> }
  | { readonly kind: 'stopped-sw' }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'error' };

async function sendOnce<T>(
  req: RpcRequest,
  sendMessage: (req: RpcRequest) => Promise<unknown>,
  timeoutMs: number,
): Promise<AttemptOutcome<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<{ readonly timedOut: true }>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });

  try {
    const raced = await Promise.race([
      Promise.resolve()
        .then(() => sendMessage(req))
        .then((reply) => ({ timedOut: false as const, reply })),
      timeoutPromise,
    ]);

    if (raced.timedOut) {
      return { kind: 'timeout' };
    }

    if (raced.reply === undefined) {
      return { kind: 'stopped-sw' };
    }

    if (isRpcResponse<T>(raced.reply)) {
      return { kind: 'response', value: raced.reply };
    }

    return {
      kind: 'response',
      value: { ok: false, error: { code: 'malformed' } },
    };
  } catch {
    return { kind: 'error' };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function createRpcClient(options: RpcClientOptions = {}): RpcCaller {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sendMessage = options.sendMessage ?? defaultSendMessage;

  return async function call<K extends RpcRequest['op']>(
    req: RpcRequestFor<K>,
  ): Promise<RpcResponse<RpcResult[K]>> {
    const first = await sendOnce<RpcResult[K]>(req, sendMessage, timeoutMs);
    if (first.kind === 'response') {
      return first.value;
    }
    if (first.kind === 'timeout') {
      return { ok: false, error: { code: 'timeout' } };
    }

    // Retry once when Safari MV3 service worker was stopped (undefined reply or transient throw)
    const second = await sendOnce<RpcResult[K]>(req, sendMessage, timeoutMs);
    if (second.kind === 'response') {
      return second.value;
    }
    if (second.kind === 'stopped-sw' || second.kind === 'timeout') {
      return { ok: false, error: { code: 'timeout' } };
    }
    return { ok: false, error: { code: 'network' } };
  };
}

export const callRpc: RpcCaller = createRpcClient();
