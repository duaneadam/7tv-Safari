import type { RpcError } from '../shared/rpc';

export const DEFAULT_HTTP_TIMEOUT_MS = 8000;

export type HttpJsonResult<T = unknown> =
  | { readonly ok: true; readonly notFound: true }
  | { readonly ok: true; readonly notFound: false; readonly data: T }
  | { readonly ok: false; readonly error: RpcError };

export interface HttpClient {
  getJson<T = unknown>(url: string, timeoutMs?: number): Promise<HttpJsonResult<T>>;
}

export class RpcCallError extends Error {
  readonly rpcError: RpcError;

  constructor(rpcError: RpcError) {
    super(
      rpcError.status !== undefined
        ? `RPC error: ${rpcError.code} (${rpcError.status})`
        : `RPC error: ${rpcError.code}`,
    );
    this.name = 'RpcCallError';
    this.rpcError = rpcError;
  }
}

export function isRpcCallError(error: unknown): error is RpcCallError {
  return error instanceof RpcCallError;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export async function getJson<T = unknown>(
  url: string,
  timeoutMs: number = DEFAULT_HTTP_TIMEOUT_MS,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<HttpJsonResult<T>> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response: Response;
    try {
      // Plain GET with no custom headers to avoid CORS preflight in Safari MV3.
      response = await fetchImpl(url, {
        method: 'GET',
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut || isAbortError(error)) {
        return { ok: false, error: { code: 'timeout' } };
      }
      return { ok: false, error: { code: 'network' } };
    }

    if (response.status === 404) {
      return { ok: true, notFound: true };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: { code: 'http', status: response.status },
      };
    }

    try {
      const data = (await response.json()) as T;
      return { ok: true, notFound: false, data };
    } catch (error) {
      if (timedOut || isAbortError(error)) {
        return { ok: false, error: { code: 'timeout' } };
      }
      return { ok: false, error: { code: 'malformed' } };
    }
  } finally {
    clearTimeout(timer);
  }
}

export function createHttpClient(
  fetchImpl: typeof fetch = globalThis.fetch,
  defaultTimeoutMs: number = DEFAULT_HTTP_TIMEOUT_MS,
): HttpClient {
  return {
    getJson<T = unknown>(url: string, timeoutMs: number = defaultTimeoutMs) {
      return getJson<T>(url, timeoutMs, fetchImpl);
    },
  };
}
