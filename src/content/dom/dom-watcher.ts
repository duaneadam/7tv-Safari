import { CHAT_INPUT, CHAT_LIST_CONTAINER, CHAT_SCROLLER, EMOTE_BUTTON } from './selectors';

export type DomTargetName = 'chatContainer' | 'emoteButton' | 'chatInput';

export interface DomTargetCallbacks<E extends Element = Element> {
  readonly onReady: (el: E) => void;
  readonly onGone?: (el: E) => void;
}

export interface DomWatcherHandlers {
  readonly chatContainer?: DomTargetCallbacks<HTMLElement>;
  readonly emoteButton?: DomTargetCallbacks<HTMLButtonElement>;
  readonly chatInput?: DomTargetCallbacks<HTMLElement>;
}

export interface DomWatcher {
  watch(handlers: DomWatcherHandlers): void;
  scanNow(): void;
  getCurrent(name: DomTargetName): Element | null;
}

function queryChatContainer(root: ParentNode): HTMLElement | null {
  return (
    root.querySelector<HTMLElement>(CHAT_LIST_CONTAINER) ??
    root.querySelector<HTMLElement>(CHAT_SCROLLER)
  );
}

function queryChatInput(root: ParentNode): HTMLElement | null {
  return root.querySelector<HTMLElement>(CHAT_INPUT);
}

function queryEmoteButton(root: ParentNode): HTMLButtonElement | null {
  const input = queryChatInput(root);
  const scope: ParentNode = input ?? root;
  const matches = scope.querySelectorAll<HTMLButtonElement>(EMOTE_BUTTON);
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

export function createDomWatcher(
  signal: AbortSignal,
  initialHandlers?: DomWatcherHandlers,
  root: ParentNode = document.body,
): DomWatcher {
  const handlers: {
    chatContainer?: DomTargetCallbacks<HTMLElement>;
    emoteButton?: DomTargetCallbacks<HTMLButtonElement>;
    chatInput?: DomTargetCallbacks<HTMLElement>;
  } = {};

  const current: Record<DomTargetName, Element | null> = {
    chatContainer: null,
    emoteButton: null,
    chatInput: null,
  };

  let rafId: number | null = null;
  let observer: MutationObserver | null = null;

  function reconcileTarget<E extends Element>(
    name: DomTargetName,
    callbacks: DomTargetCallbacks<E> | undefined,
    find: () => E | null,
  ): void {
    if (callbacks === undefined) {
      return;
    }

    const prev = current[name] as E | null;
    if (prev !== null && !prev.isConnected) {
      current[name] = null;
      callbacks.onGone?.(prev);
    }

    const next = find();
    const active = current[name] as E | null;
    if (next === active) {
      return;
    }

    if (active !== null) {
      current[name] = null;
      callbacks.onGone?.(active);
    }

    if (next !== null) {
      current[name] = next;
      callbacks.onReady(next);
    }
  }

  function scanNow(): void {
    if (signal.aborted) {
      return;
    }
    reconcileTarget('chatContainer', handlers.chatContainer, () => queryChatContainer(root));
    reconcileTarget('chatInput', handlers.chatInput, () => queryChatInput(root));
    reconcileTarget('emoteButton', handlers.emoteButton, () => queryEmoteButton(root));
  }

  function scheduleScan(): void {
    if (signal.aborted || rafId !== null) {
      return;
    }
    rafId = requestAnimationFrame(() => {
      rafId = null;
      scanNow();
    });
  }

  function teardown(): void {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (observer !== null) {
      observer.disconnect();
      observer = null;
    }

    if (current.emoteButton !== null) {
      const el = current.emoteButton as HTMLButtonElement;
      current.emoteButton = null;
      handlers.emoteButton?.onGone?.(el);
    }
    if (current.chatInput !== null) {
      const el = current.chatInput as HTMLElement;
      current.chatInput = null;
      handlers.chatInput?.onGone?.(el);
    }
    if (current.chatContainer !== null) {
      const el = current.chatContainer as HTMLElement;
      current.chatContainer = null;
      handlers.chatContainer?.onGone?.(el);
    }
  }

  function watch(nextHandlers: DomWatcherHandlers): void {
    if (nextHandlers.chatContainer !== undefined) {
      handlers.chatContainer = nextHandlers.chatContainer;
    }
    if (nextHandlers.emoteButton !== undefined) {
      handlers.emoteButton = nextHandlers.emoteButton;
    }
    if (nextHandlers.chatInput !== undefined) {
      handlers.chatInput = nextHandlers.chatInput;
    }
    scanNow();
  }

  function getCurrent(name: DomTargetName): Element | null {
    return current[name];
  }

  if (!signal.aborted) {
    observer = new MutationObserver(() => {
      scheduleScan();
    });
    const observeTarget = root instanceof Document ? root.body ?? root.documentElement : root;
    if (observeTarget instanceof Node) {
      observer.observe(observeTarget, { childList: true, subtree: true });
    }
    signal.addEventListener('abort', teardown, { once: true });

    if (initialHandlers !== undefined) {
      watch(initialHandlers);
    }
  }

  return {
    watch,
    scanNow,
    getCurrent,
  };
}
