import type { ChannelRef } from '../domain/emote';

export const BRIDGE_TAG = 'stv-safari/1' as const;

export type BridgeDirection = 'page' | 'ext';

export interface Envelope {
  readonly stv: typeof BRIDGE_TAG;
  readonly to: BridgeDirection;
  readonly body: string;
}

export interface TwitchSetOwnerWire {
  readonly id: string;
  readonly displayName: string;
  readonly avatarUrl: string;
}

export interface TwitchEmoteWire {
  readonly id: string;
  readonly token: string;
}

export interface TwitchSetWire {
  readonly id: string;
  readonly owner: TwitchSetOwnerWire | null;
  readonly emotes: readonly TwitchEmoteWire[];
}

export type BridgeCommand =
  | { readonly k: 'insert'; readonly text: string }
  | { readonly k: 'open-gifs' }
  | { readonly k: 'close-native-menus' };

export type BridgeReplyErrorReason = 'input-not-found' | 'picker-not-found' | 'threw';

export type ToExtension =
  | { readonly t: 'channel'; readonly channel: ChannelRef | null }
  | { readonly t: 'twitch-sets'; readonly channelId: string; readonly sets: readonly TwitchSetWire[] }
  | { readonly t: 'native-picker'; readonly open: boolean }
  | { readonly t: 'gif-availability'; readonly available: boolean }
  | { readonly t: 'reply'; readonly id: number; readonly ok: true }
  | { readonly t: 'reply'; readonly id: number; readonly ok: false; readonly reason: BridgeReplyErrorReason };

export type ToPage =
  | { readonly t: 'hello' }
  | { readonly t: 'command'; readonly id: number; readonly command: BridgeCommand };

export interface BridgeMessageEventLike {
  readonly source: unknown;
  readonly origin: string;
  readonly data: unknown;
}

const VALID_REPLY_REASONS: ReadonlySet<string> = new Set<BridgeReplyErrorReason>([
  'input-not-found',
  'picker-not-found',
  'threw',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isChannelRef(value: unknown): value is ChannelRef {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.login === 'string' &&
    typeof value.displayName === 'string'
  );
}

function isTwitchSetOwnerWire(value: unknown): value is TwitchSetOwnerWire {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.displayName === 'string' &&
    typeof value.avatarUrl === 'string'
  );
}

function isTwitchEmoteWire(value: unknown): value is TwitchEmoteWire {
  return isRecord(value) && typeof value.id === 'string' && typeof value.token === 'string';
}

function isTwitchSetWire(value: unknown): value is TwitchSetWire {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    (value.owner === null || isTwitchSetOwnerWire(value.owner)) &&
    Array.isArray(value.emotes) &&
    value.emotes.every(isTwitchEmoteWire)
  );
}

function isBridgeCommand(value: unknown): value is BridgeCommand {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.k) {
    case 'insert':
      return typeof value.text === 'string';
    case 'open-gifs':
    case 'close-native-menus':
      return true;
    default:
      return false;
  }
}

function isToExtension(value: unknown): value is ToExtension {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.t) {
    case 'channel':
      return value.channel === null || isChannelRef(value.channel);
    case 'twitch-sets':
      return (
        typeof value.channelId === 'string' &&
        value.channelId.length > 0 &&
        Array.isArray(value.sets) &&
        value.sets.every(isTwitchSetWire)
      );
    case 'native-picker':
      return typeof value.open === 'boolean';
    case 'gif-availability':
      return typeof value.available === 'boolean';
    case 'reply':
      if (typeof value.id !== 'number' || !Number.isFinite(value.id)) {
        return false;
      }
      if (value.ok === true) {
        return true;
      }
      return (
        value.ok === false &&
        typeof value.reason === 'string' &&
        VALID_REPLY_REASONS.has(value.reason)
      );
    default:
      return false;
  }
}

function isToPage(value: unknown): value is ToPage {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.t) {
    case 'hello':
      return true;
    case 'command':
      return (
        typeof value.id === 'number' &&
        Number.isFinite(value.id) &&
        isBridgeCommand(value.command)
      );
    default:
      return false;
  }
}

export function encodeBridgeMessage(to: 'ext', message: ToExtension): Envelope;
export function encodeBridgeMessage(to: 'page', message: ToPage): Envelope;
export function encodeBridgeMessage(
  to: BridgeDirection,
  message: ToExtension | ToPage,
): Envelope {
  return {
    stv: BRIDGE_TAG,
    to,
    body: JSON.stringify(message),
  };
}

export function decodeBridgeMessage(
  event: BridgeMessageEventLike,
  expectedTo: 'ext',
  expectedOrigin: string,
  expectedSource?: unknown,
): ToExtension | null;
export function decodeBridgeMessage(
  event: BridgeMessageEventLike,
  expectedTo: 'page',
  expectedOrigin: string,
  expectedSource?: unknown,
): ToPage | null;
export function decodeBridgeMessage(
  event: BridgeMessageEventLike,
  expectedTo: BridgeDirection,
  expectedOrigin: string,
  expectedSource: unknown = globalThis,
): ToExtension | ToPage | null {
  if (expectedOrigin.length === 0 || event.origin !== expectedOrigin) {
    return null;
  }
  if (expectedSource === null || expectedSource === undefined || event.source !== expectedSource) {
    return null;
  }
  if (!isRecord(event.data)) {
    return null;
  }
  if (
    event.data.stv !== BRIDGE_TAG ||
    event.data.to !== expectedTo ||
    typeof event.data.body !== 'string'
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(event.data.body);
  } catch {
    return null;
  }

  if (expectedTo === 'ext') {
    return isToExtension(parsed) ? parsed : null;
  }
  return isToPage(parsed) ? parsed : null;
}
