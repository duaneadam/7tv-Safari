import { browser, type PublicPath } from 'wxt/browser';
import type { EmojiIndexRow } from '../shared/rpc';
import { RpcCallError } from './http';

const MAX_EMOJI_SHARD = 64;

export interface EmojiAssetsDeps {
  readonly getUrl?: (path: string) => string;
  readonly fetchImpl?: typeof fetch;
}

function defaultGetUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return browser.runtime.getURL(normalized as PublicPath);
}

function isEmojiIndexRow(value: unknown): value is EmojiIndexRow {
  return (
    Array.isArray(value) &&
    value.length === 5 &&
    typeof value[0] === 'string' &&
    typeof value[1] === 'string' &&
    typeof value[2] === 'string' &&
    typeof value[3] === 'string' &&
    typeof value[4] === 'number' &&
    Number.isInteger(value[4]) &&
    value[4] >= 0 &&
    value[4] <= MAX_EMOJI_SHARD
  );
}

export async function loadEmojiIndex(deps: EmojiAssetsDeps = {}): Promise<EmojiIndexRow[]> {
  const getUrl = deps.getUrl ?? defaultGetUrl;
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;

  let response: Response;
  try {
    response = await fetchImpl(getUrl('emoji/index.json'), { method: 'GET' });
  } catch {
    throw new RpcCallError({ code: 'network' });
  }

  if (!response.ok) {
    throw new RpcCallError({ code: 'http', status: response.status });
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new RpcCallError({ code: 'malformed' });
  }

  if (!Array.isArray(parsed) || !parsed.every(isEmojiIndexRow)) {
    throw new RpcCallError({ code: 'malformed' });
  }

  return parsed;
}

export async function loadEmojiShard(
  shard: number,
  deps: EmojiAssetsDeps = {},
): Promise<string> {
  if (
    typeof shard !== 'number' ||
    !Number.isInteger(shard) ||
    shard < 0 ||
    shard > MAX_EMOJI_SHARD
  ) {
    throw new RpcCallError({ code: 'bad-request' });
  }

  const getUrl = deps.getUrl ?? defaultGetUrl;
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;

  let response: Response;
  try {
    response = await fetchImpl(getUrl(`emoji/shard-${shard}.svg`), { method: 'GET' });
  } catch {
    throw new RpcCallError({ code: 'network' });
  }

  if (!response.ok) {
    throw new RpcCallError({ code: 'http', status: response.status });
  }

  try {
    return await response.text();
  } catch {
    throw new RpcCallError({ code: 'malformed' });
  }
}
