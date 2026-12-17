/// <reference types="wxt/vite-builder-env" />
import { shallowRef, watch } from 'vue';
import type { Emote, EmoteScope, RemoteProvider } from '../domain/emote';
import { createBridgeClient } from './bridge-client';
import { createChannelLoader } from './channel-loader';
import { createChatDecorator, type ChatDecorator } from './dom/chat-decorator';
import { attachChatHover } from './dom/chat-hover';
import { createDomWatcher } from './dom/dom-watcher';
import pageCss from './dom/page.css?inline';
import { mountPickerButton, type PickerButtonHandle } from './dom/picker-button';
import { createEmojiSpriteManager } from './emoji-sprites';
import { callRpc as defaultCallRpc, type RpcCaller } from './rpc-client';
import { createAppStore } from './store';
import { normalizeTwitchSets } from './twitch-emotes';
import { mountShadowUi } from '../ui/mount';
import { createTooltipController } from '../ui/tooltip/controller';

export interface StartTabOptions {
  readonly signal?: AbortSignal;
  readonly callRpc?: RpcCaller;
  readonly win?: Window;
  readonly doc?: Document;
}

export interface TabController {
  stop(): void;
}

function detectTheme(doc: Document): 'dark' | 'light' {
  const root = doc.documentElement;
  if (root.classList.contains('tw-root--theme-light') || doc.body?.getAttribute('theme') === 'light') {
    return 'light';
  }
  return 'dark';
}

export function startTab(options: StartTabOptions = {}): TabController {
  const win = options.win ?? window;
  const doc = options.doc ?? document;
  const rpc = options.callRpc ?? defaultCallRpc;

  const tabController = new AbortController();
  const tabSignal = tabController.signal;

  if (options.signal) {
    if (options.signal.aborted) {
      tabController.abort();
      return { stop: () => {} };
    }
    options.signal.addEventListener('abort', () => tabController.abort(), { once: true });
  }

  // Inject light-DOM page styles (CSS tokens inherit cleanly into Shadow DOM)
  const pageStyleEl = doc.createElement('style');
  pageStyleEl.id = 'stv-safari-page-style';
  pageStyleEl.textContent = pageCss;
  (doc.head ?? doc.documentElement).appendChild(pageStyleEl);

  const store = createAppStore();
  const loader = createChannelLoader({ store, callRpc: rpc });
  const tooltip = createTooltipController();

  const emojiSprites = createEmojiSpriteManager(async (shard) => {
    const res = await rpc({ op: 'emoji.shard', shard });
    if (!res.ok) {
      throw new Error(`Emoji shard ${shard} failed: ${res.error.code}`);
    }
    return res.data;
  });

  const menuOpen = shallowRef<boolean>(false);
  const anchorEl = shallowRef<Element | null>(null);
  const gifAvailable = shallowRef<boolean>(false);
  const insertError = shallowRef<string | null>(null);

  let insertErrorTimer: ReturnType<typeof setTimeout> | null = null;
  function showInsertError(message: string): void {
    insertError.value = message;
    if (insertErrorTimer !== null) {
      clearTimeout(insertErrorTimer);
    }
    insertErrorTimer = setTimeout(() => {
      insertErrorTimer = null;
      insertError.value = null;
    }, 3500);
  }

  let pickerButtonHandle: PickerButtonHandle | null = null;
  let pickerButtonAbort: AbortController | null = null;
  let pendingNativeButton: HTMLButtonElement | null = null;
  let bridgeReady = false;

  let chatDecorator: ChatDecorator | null = null;
  let chatHoverAbort: AbortController | null = null;
  let activeChatInputEl: HTMLElement | null = null;

  function reconcilePickerButton(): void {
    if (!bridgeReady || pendingNativeButton === null || !pendingNativeButton.isConnected) {
      setMenuOpen(false);
      teardownPickerButton();
      return;
    }
    if (pickerButtonHandle !== null) {
      return;
    }
    const btnAbort = new AbortController();
    pickerButtonAbort = btnAbort;
    const handle = mountPickerButton(pendingNativeButton, {
      onToggle: () => setMenuOpen(!menuOpen.value),
      isOpen: () => menuOpen.value,
      signal: btnAbort.signal,
    });
    pickerButtonHandle = handle;
    if (handle !== null) {
      handle.setExpanded(menuOpen.value);
      if (activeChatInputEl === null) {
        anchorEl.value = handle.buttonEl;
      }
    }
  }

  function setMenuOpen(next: boolean): void {
    if (menuOpen.value === next) {
      return;
    }
    menuOpen.value = next;
    pickerButtonHandle?.setExpanded(next);
    if (!next) {
      tooltip.hide();
    } else {
      void bridge.sendCommand({ k: 'close-native-menus' }).catch(() => {});
    }
  }

  const bridge = createBridgeClient(
    tabSignal,
    {
      onChannel(channel) {
        setMenuOpen(false);
        tooltip.hide();
        bridgeReady = channel !== null;
        reconcilePickerButton();
        void loader.setChannel(channel, tabSignal);
      },
      onTwitchSets(channelId, sets) {
        const normalized = normalizeTwitchSets(sets, detectTheme(doc));
        store.dispatch({
          type: 'twitch-sets',
          channelId,
          sets: normalized,
        });
      },
      onNativePicker(open) {
        if (open) {
          setMenuOpen(false);
        }
      },
      onGifAvailability(available) {
        gifAvailable.value = available;
      },
    },
    win,
  );

  const shadowUi = mountShadowUi({
    open: menuOpen,
    anchorEl,
    gifAvailable,
    insertError,
    searchIndex: store.searchIndex,
    state: store.state,
    tooltip,
    emojiVersion: emojiSprites.version,
    getEmojiDataUrl: (glyph) => emojiSprites.getDataUrl(glyph),
    requestEmojiShard: (shard) => {
      void emojiSprites.loadShard(shard);
    },
    onSelectEmote: (emote: Emote) => {
      void bridge
        .sendCommand({ k: 'insert', text: emote.insertText })
        .then((res) => {
          if (!res.ok) {
            showInsertError("Couldn't reach the chat box. Reload the page.");
          }
        })
        .catch(() => {
          showInsertError("Couldn't reach the chat box. Reload the page.");
        });
    },
    onOpenGifs: () => {
      setMenuOpen(false);
      void bridge
        .sendCommand({ k: 'open-gifs' })
        .then((res) => {
          if (!res.ok) {
            showInsertError("Couldn't open Twitch GIFs.");
          }
        })
        .catch(() => {
          showInsertError("Couldn't open Twitch GIFs.");
        });
    },
    onClose: () => {
      setMenuOpen(false);
      pickerButtonHandle?.buttonEl.focus();
    },
    onRetry: (provider: RemoteProvider, scope: EmoteScope) => {
      void loader.retryProvider(provider, scope, tabSignal);
    },
  });

  // Redecorate active chat lines whenever catalog changes
  const stopCatalogWatch = watch(store.catalogVersion, () => {
    chatDecorator?.redecorateAll();
  });

  function teardownChatBinding(): void {
    if (chatHoverAbort !== null) {
      chatHoverAbort.abort();
      chatHoverAbort = null;
    }
    if (chatDecorator !== null) {
      chatDecorator.destroy();
      chatDecorator = null;
    }
  }

  function teardownPickerButton(): void {
    if (pickerButtonAbort !== null) {
      pickerButtonAbort.abort();
      pickerButtonAbort = null;
    }
    pickerButtonHandle = null;
  }

  createDomWatcher(
    tabSignal,
    {
      chatContainer: {
        onReady(el) {
          teardownChatBinding();
          const decorator = createChatDecorator(
            el,
            () => store.catalog.value,
            () => store.catalogVersion.value,
            () => tooltip.revalidate(),
          );
          chatDecorator = decorator;

          const hoverController = new AbortController();
          chatHoverAbort = hoverController;
          attachChatHover(el, {
            getCatalog: () => store.catalog.value,
            getEmoteMeta: (node) => decorator.getMeta(node),
            tooltip,
            signal: hoverController.signal,
          });
        },
        onGone() {
          tooltip.hide();
          teardownChatBinding();
        },
      },
      chatInput: {
        onReady(el) {
          activeChatInputEl = el;
          anchorEl.value = el;
        },
        onGone(el) {
          if (activeChatInputEl === el) {
            activeChatInputEl = null;
            anchorEl.value = pickerButtonHandle?.buttonEl ?? null;
          }
        },
      },
      emoteButton: {
        onReady(nativeBtn) {
          teardownPickerButton();
          pendingNativeButton = nativeBtn;
          reconcilePickerButton();
        },
        onGone() {
          pendingNativeButton = null;
          setMenuOpen(false);
          teardownPickerButton();
        },
      },
    },
    doc.body ?? doc.documentElement,
  );

  // Track pointer for chat tooltip scroll revalidation
  const onPointerMove = (event: PointerEvent): void => {
    tooltip.setPointer(event.clientX, event.clientY);
  };
  win.addEventListener('pointermove', onPointerMove, { passive: true, signal: tabSignal });

  // Dismiss tooltip on window blur
  win.addEventListener(
    'blur',
    () => {
      tooltip.hide();
    },
    { signal: tabSignal },
  );

  // Outside pointerdown closes menu without consuming the event
  const onOutsidePointerDown = (event: PointerEvent): void => {
    if (!menuOpen.value) {
      return;
    }
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const target = event.target instanceof Node ? event.target : null;

    if (
      path.includes(shadowUi.host) ||
      (target !== null && shadowUi.host.contains(target))
    ) {
      return;
    }
    if (
      pickerButtonHandle !== null &&
      (path.includes(pickerButtonHandle.buttonEl) ||
        (target !== null && pickerButtonHandle.buttonEl.contains(target)))
    ) {
      return;
    }
    if (
      activeChatInputEl !== null &&
      (path.includes(activeChatInputEl) ||
        (target !== null && activeChatInputEl.contains(target)))
    ) {
      return;
    }

    setMenuOpen(false);
  };
  doc.addEventListener('pointerdown', onOutsidePointerDown, {
    capture: true,
    signal: tabSignal,
  });

  // Close menu and hide tooltip on SPA URL changes
  const onLocationChange = (): void => {
    setMenuOpen(false);
    tooltip.hide();
  };
  win.addEventListener('wxt:locationchange', onLocationChange, { signal: tabSignal });
  win.addEventListener('popstate', onLocationChange, { signal: tabSignal });

  // Load globals and emoji index immediately
  void loader.loadGlobals(tabSignal);

  function stop(): void {
    if (tabSignal.aborted) {
      return;
    }
    tabController.abort();
  }

  tabSignal.addEventListener(
    'abort',
    () => {
      if (insertErrorTimer !== null) {
        clearTimeout(insertErrorTimer);
        insertErrorTimer = null;
      }
      stopCatalogWatch();
      tooltip.hide();
      teardownChatBinding();
      teardownPickerButton();
      shadowUi.unmount();
      pageStyleEl.remove();
    },
    { once: true },
  );

  return { stop };
}
