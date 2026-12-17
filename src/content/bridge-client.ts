import type { ChannelRef } from '../domain/emote';
import {
  decodeBridgeMessage,
  encodeBridgeMessage,
  type BridgeCommand,
  type ToPage,
  type TwitchSetWire,
} from '../shared/bridge-protocol';

export interface BridgeClientHandlers {
  readonly onChannel: (channel: ChannelRef | null) => void;
  readonly onTwitchSets: (channelId: string, sets: readonly TwitchSetWire[]) => void;
  readonly onNativePicker: (open: boolean) => void;
  readonly onGifAvailability?: (available: boolean) => void;
}

export type BridgeCommandResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

export interface BridgeClient {
  sendCommand(cmd: BridgeCommand, timeoutMs?: number): Promise<BridgeCommandResult>;
  sendHello(): void;
}

interface PendingCommand {
  readonly resolve: (result: BridgeCommandResult) => void;
  readonly reject: (reason: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_COMMAND_TIMEOUT_MS = 4000;

function createAbortError(): Error {
  const err = new Error('Bridge client aborted');
  err.name = 'AbortError';
  return err;
}

export function createBridgeClient(
  signal: AbortSignal,
  handlers: BridgeClientHandlers,
  win: Window = window,
): BridgeClient {
  const pending = new Map<number, PendingCommand>();
  let nextId = 1;

  const targetOrigin = win.location.origin;

  function postToPage(message: ToPage): void {
    if (signal.aborted) {
      return;
    }
    win.postMessage(encodeBridgeMessage('page', message), targetOrigin);
  }

  function onMessage(event: MessageEvent): void {
    if (signal.aborted) {
      return;
    }

    const msg = decodeBridgeMessage(event, 'ext', targetOrigin, win);
    if (msg === null) {
      return;
    }

    switch (msg.t) {
      case 'channel':
        handlers.onChannel(msg.channel);
        break;
      case 'twitch-sets':
        handlers.onTwitchSets(msg.channelId, msg.sets);
        break;
      case 'native-picker':
        handlers.onNativePicker(msg.open);
        break;
      case 'gif-availability':
        handlers.onGifAvailability?.(msg.available);
        break;
      case 'reply': {
        const entry = pending.get(msg.id);
        if (entry === undefined) {
          return;
        }
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.ok) {
          entry.resolve({ ok: true });
        } else {
          entry.resolve({ ok: false, reason: msg.reason });
        }
        break;
      }
    }
  }

  function teardown(): void {
    win.removeEventListener('message', onMessage);
    const abortError = createAbortError();
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(abortError);
    }
    pending.clear();
  }

  if (!signal.aborted) {
    win.addEventListener('message', onMessage);
    signal.addEventListener('abort', teardown, { once: true });
    postToPage({ t: 'hello' });
  }

  function sendHello(): void {
    postToPage({ t: 'hello' });
  }

  function sendCommand(
    cmd: BridgeCommand,
    timeoutMs: number = DEFAULT_COMMAND_TIMEOUT_MS,
  ): Promise<BridgeCommandResult> {
    if (signal.aborted) {
      return Promise.reject(createAbortError());
    }

    const id = nextId;
    nextId += 1;

    return new Promise<BridgeCommandResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!pending.delete(id)) {
          return;
        }
        resolve({ ok: false, reason: 'timeout' });
      }, timeoutMs);

      pending.set(id, { resolve, reject, timer });
      postToPage({ t: 'command', id, command: cmd });
    });
  }

  return {
    sendCommand,
    sendHello,
  };
}
