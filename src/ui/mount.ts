/// <reference types="wxt/vite-builder-env" />
import { createApp, type ComputedRef, type ShallowRef } from 'vue';
import type { Emote, RemoteProvider } from '@/domain/emote';
import type { SearchIndex } from '@/domain/search';
import type { AppState } from '@/domain/state';
import App from './App.vue';
import type { TooltipController } from './tooltip/controller';
import uiCss from './ui.css?inline';

export interface UiBridgeProps {
  open: ShallowRef<boolean>;
  anchorEl: ShallowRef<Element | null>;
  gifAvailable: ShallowRef<boolean>;
  insertError: ShallowRef<string | null>;
  searchIndex: ComputedRef<SearchIndex>;
  state: ShallowRef<AppState>;
  tooltip: TooltipController;
  emojiVersion: ShallowRef<number>;
  getEmojiDataUrl: (glyph: string) => string | null;
  requestEmojiShard: (shard: number) => void;
  onSelectEmote: (emote: Emote) => void;
  onOpenGifs: () => void;
  onClose: () => void;
  onRetry: (provider: RemoteProvider, scope: 'GLOBAL' | 'CHANNEL') => void;
}

export interface MountedShadowUi {
  host: HTMLElement;
  shadowRoot: ShadowRoot;
  unmount(): void;
}

const ISOLATED_EVENTS = ['keydown', 'keyup', 'keypress'] as const;

export function mountShadowUi(props: UiBridgeProps): MountedShadowUi {
  const host = document.createElement('div');
  host.id = 'stv-safari-ui';
  document.body.appendChild(host);

  const shadowRoot = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = uiCss;
  shadowRoot.appendChild(styleEl);

  const appContainer = document.createElement('div');
  appContainer.className = 'stv-app-root';
  shadowRoot.appendChild(appContainer);

  const stopKeyboardPropagation = (event: Event): void => {
    event.stopPropagation();
  };

  for (const eventName of ISOLATED_EVENTS) {
    host.addEventListener(eventName, stopKeyboardPropagation);
  }

  const app = createApp(App, { bridge: props });
  app.mount(appContainer);

  let unmounted = false;
  function unmount(): void {
    if (unmounted) {
      return;
    }
    unmounted = true;
    app.unmount();
    for (const eventName of ISOLATED_EVENTS) {
      host.removeEventListener(eventName, stopKeyboardPropagation);
    }
    host.remove();
  }

  return {
    host,
    shadowRoot,
    unmount,
  };
}
