import {
  decodeBridgeMessage,
  encodeBridgeMessage,
  type ToExtension,
} from '../shared/bridge-protocol';
import { executeCommand } from './commands';
import {
  CHAT_INPUT_SELECTOR,
  CHAT_SCROLLER_SELECTOR,
  findChatController,
  findChatInputController,
  readChannelRef,
  readEmoteSetsRef,
  readGifAvailable,
  readNativePickerOpen,
  readTwitchSets,
  type ChannelSnapshot,
  type ChatControllerInstance,
  type ChatInputControllerInstance,
} from './reader';

export const BRIDGE_SYMBOL = Symbol.for('stv-safari.bridge');
export const DEFAULT_BRIDGE_TICK_MS = 500;

export interface BridgeHandle {
  dispose(): void;
  tick(): void;
}

export interface MainWorldBridgeOptions {
  readonly win?: Window;
  readonly doc?: Document;
  readonly tickIntervalMs?: number;
}

type BridgeHostWindow = Window & {
  [BRIDGE_SYMBOL]?: BridgeHandle;
};

function channelChanged(a: ChannelSnapshot | null, b: ChannelSnapshot | null): boolean {
  if (a === b) {
    return false;
  }
  if (a === null || b === null) {
    return true;
  }
  return a.id !== b.id || a.login !== b.login || a.displayName !== b.displayName;
}

export function startMainWorldBridge(options: MainWorldBridgeOptions = {}): BridgeHandle {
  const win = (options.win ?? window) as BridgeHostWindow;
  const doc = options.doc ?? win.document;
  const tickIntervalMs = options.tickIntervalMs ?? DEFAULT_BRIDGE_TICK_MS;

  const previous = win[BRIDGE_SYMBOL];
  if (previous && typeof previous.dispose === 'function') {
    previous.dispose();
  }

  let disposed = false;
  let chatAnchor: Element | null = null;
  let chatCtrl: ChatControllerInstance | null = null;
  let inputAnchor: Element | null = null;
  let inputCtrl: ChatInputControllerInstance | null = null;

  let hasEmittedChannel = false;
  let lastChannel: ChannelSnapshot | null = null;
  let lastEmoteSetsRef: readonly unknown[] | null = null;
  let lastEmoteSetsChannelId: string | null = null;
  let lastPickerOpen: boolean | null = null;
  let lastGifAvailable: boolean | null = null;

  function post(message: ToExtension): void {
    const origin = win.location?.origin ?? '';
    if (origin.length === 0 || origin === 'null') {
      return;
    }
    win.postMessage(encodeBridgeMessage('ext', message), origin);
  }

  function syncControllers(): void {
    if (chatAnchor === null || !chatAnchor.isConnected || chatCtrl === null) {
      const el = doc.querySelector(CHAT_SCROLLER_SELECTOR);
      const found = el ? findChatController(el) : null;
      if (el && found) {
        chatAnchor = el;
        chatCtrl = found;
      } else {
        chatAnchor = null;
        chatCtrl = null;
      }
    }

    if (inputAnchor === null || !inputAnchor.isConnected || inputCtrl === null) {
      const el = doc.querySelector(CHAT_INPUT_SELECTOR);
      const found = el ? findChatInputController(el) : null;
      if (el && found) {
        inputAnchor = el;
        inputCtrl = found;
      } else {
        inputAnchor = null;
        inputCtrl = null;
      }
    }
  }

  function tick(): void {
    if (disposed) {
      return;
    }
    syncControllers();

    const channel = chatCtrl ? readChannelRef(chatCtrl) : null;
    if (!hasEmittedChannel || channelChanged(channel, lastChannel)) {
      const prevChannelId = lastChannel?.id ?? null;
      hasEmittedChannel = true;
      lastChannel = channel;
      if ((channel?.id ?? null) !== prevChannelId) {
        lastEmoteSetsRef = null;
        lastEmoteSetsChannelId = null;
      }
      post({ t: 'channel', channel });
    }

    if (chatCtrl && lastChannel !== null) {
      const setsRef = readEmoteSetsRef(chatCtrl);
      if (
        setsRef !== null &&
        (setsRef !== lastEmoteSetsRef || lastEmoteSetsChannelId !== lastChannel.id)
      ) {
        const sets = readTwitchSets(chatCtrl);
        if (sets !== null) {
          lastEmoteSetsRef = setsRef;
          lastEmoteSetsChannelId = lastChannel.id;
          post({ t: 'twitch-sets', channelId: lastChannel.id, sets });
        }
      }
    }

    const pickerOpen = inputCtrl ? readNativePickerOpen(inputCtrl) : false;
    if (lastPickerOpen !== pickerOpen) {
      lastPickerOpen = pickerOpen;
      post({ t: 'native-picker', open: pickerOpen });
    }

    const gifAvailable = readGifAvailable({
      inputCtrl,
      chatCtrl,
      channelId: lastChannel?.id ?? null,
      channelLogin: lastChannel?.login ?? null,
      anchorEl: inputAnchor ?? chatAnchor,
    });
    if (lastGifAvailable !== gifAvailable) {
      lastGifAvailable = gifAvailable;
      post({ t: 'gif-availability', available: gifAvailable });
    }
  }

  function sendFullSnapshot(): void {
    syncControllers();

    const channel = chatCtrl ? readChannelRef(chatCtrl) : null;
    hasEmittedChannel = true;
    lastChannel = channel;
    post({ t: 'channel', channel });

    if (chatCtrl && channel !== null) {
      const setsRef = readEmoteSetsRef(chatCtrl);
      const sets = setsRef !== null ? readTwitchSets(chatCtrl) : null;
      if (sets !== null) {
        lastEmoteSetsRef = setsRef;
        lastEmoteSetsChannelId = channel.id;
        post({ t: 'twitch-sets', channelId: channel.id, sets });
      }
    }

    const pickerOpen = inputCtrl ? readNativePickerOpen(inputCtrl) : false;
    lastPickerOpen = pickerOpen;
    post({ t: 'native-picker', open: pickerOpen });

    const gifAvailable = readGifAvailable({
      inputCtrl,
      chatCtrl,
      channelId: channel?.id ?? null,
      channelLogin: channel?.login ?? null,
      anchorEl: inputAnchor ?? chatAnchor,
    });
    lastGifAvailable = gifAvailable;
    post({ t: 'gif-availability', available: gifAvailable });
  }

  function onMessage(event: MessageEvent): void {
    if (disposed) {
      return;
    }
    const origin = win.location?.origin ?? '';
    const msg = decodeBridgeMessage(event, 'page', origin, win);
    if (msg === null) {
      return;
    }

    if (msg.t === 'hello') {
      sendFullSnapshot();
      return;
    }

    if (inputCtrl === null || inputAnchor === null || !inputAnchor.isConnected) {
      syncControllers();
    }

    const result = executeCommand(msg.command, inputCtrl);
    if (result.ok) {
      post({ t: 'reply', id: msg.id, ok: true });
    } else {
      post({ t: 'reply', id: msg.id, ok: false, reason: result.reason });
    }
  }

  win.addEventListener('message', onMessage);
  tick();
  const timer = win.setInterval(tick, tickIntervalMs);

  const handle: BridgeHandle = {
    tick,
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      win.clearInterval(timer);
      win.removeEventListener('message', onMessage);
      if (win[BRIDGE_SYMBOL] === handle) {
        delete win[BRIDGE_SYMBOL];
      }
    },
  };

  win[BRIDGE_SYMBOL] = handle;
  return handle;
}
