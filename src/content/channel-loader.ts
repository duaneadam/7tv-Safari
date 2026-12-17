import {
  REMOTE_PROVIDERS,
  type ChannelRef,
  type EmoteScope,
  type RemoteProvider,
} from '../domain/emote';
import { buildEmojiSets } from './emoji-sprites';
import type { RpcCaller } from './rpc-client';
import type { AppStore } from './store';

export interface ChannelLoaderDeps {
  readonly store: AppStore;
  readonly callRpc: RpcCaller;
}

export interface ChannelLoader {
  loadGlobals(tabSignal: AbortSignal): Promise<void>;
  setChannel(ref: ChannelRef | null, tabSignal: AbortSignal): Promise<void>;
  retryProvider(
    provider: RemoteProvider,
    scope: EmoteScope,
    tabSignal?: AbortSignal,
  ): Promise<void>;
}

export function createChannelLoader({ store, callRpc }: ChannelLoaderDeps): ChannelLoader {
  let activeChannelId: string | null = null;
  let channelController: AbortController | null = null;
  let lastTabSignal: AbortSignal | null = null;
  let globalRequestGen: Record<RemoteProvider, number> = {
    '7TV': 0,
    FFZ: 0,
    BTTV: 0,
  };
  let channelRequestGen: Record<RemoteProvider, number> = {
    '7TV': 0,
    FFZ: 0,
    BTTV: 0,
  };

  function abortCurrentChannel(): void {
    if (channelController !== null) {
      channelController.abort();
      channelController = null;
    }
  }

  function linkTabAbort(controller: AbortController, tabSignal: AbortSignal): () => void {
    if (tabSignal.aborted) {
      controller.abort();
      return () => {};
    }
    const onAbort = () => controller.abort();
    tabSignal.addEventListener('abort', onAbort, { once: true });
    return () => tabSignal.removeEventListener('abort', onAbort);
  }

  async function fetchGlobalProvider(
    provider: RemoteProvider,
    tabSignal: AbortSignal,
  ): Promise<void> {
    const gen = ++globalRequestGen[provider];
    store.dispatch({
      type: 'global-slot',
      provider,
      slot: { status: 'loading' },
    });

    const res = await callRpc({ op: 'emotes.global', provider });
    if (tabSignal.aborted || globalRequestGen[provider] !== gen) {
      return;
    }

    store.dispatch({
      type: 'global-slot',
      provider,
      slot: res.ok
        ? { status: 'ready', sets: res.data }
        : { status: 'failed', error: res.error },
    });
  }

  async function fetchEmojiIndex(tabSignal: AbortSignal): Promise<void> {
    const res = await callRpc({ op: 'emoji.index' });
    if (tabSignal.aborted || !res.ok) {
      return;
    }

    store.dispatch({
      type: 'emoji-ready',
      sets: buildEmojiSets(res.data),
    });
  }

  async function fetchChannelProvider(
    provider: RemoteProvider,
    channel: ChannelRef,
    channelSignal: AbortSignal,
    tabSignal: AbortSignal,
  ): Promise<void> {
    const gen = ++channelRequestGen[provider];
    store.dispatch({
      type: 'channel-slot',
      channelId: channel.id,
      provider,
      slot: { status: 'loading' },
    });

    const res = await callRpc({ op: 'emotes.channel', provider, channel });
    if (channelSignal.aborted || tabSignal.aborted || channelRequestGen[provider] !== gen) {
      return;
    }

    store.dispatch({
      type: 'channel-slot',
      channelId: channel.id,
      provider,
      slot: res.ok
        ? { status: 'ready', sets: res.data }
        : { status: 'failed', error: res.error },
    });
  }

  async function loadGlobals(tabSignal: AbortSignal): Promise<void> {
    lastTabSignal = tabSignal;
    if (tabSignal.aborted) {
      return;
    }

    await Promise.allSettled([
      ...REMOTE_PROVIDERS.map((provider) => fetchGlobalProvider(provider, tabSignal)),
      fetchEmojiIndex(tabSignal),
    ]);
  }

  async function setChannel(ref: ChannelRef | null, tabSignal: AbortSignal): Promise<void> {
    lastTabSignal = tabSignal;

    if (ref !== null && activeChannelId === ref.id && channelController !== null && !channelController.signal.aborted) {
      store.dispatch({ type: 'channel-changed', ref });
      return;
    }

    abortCurrentChannel();
    activeChannelId = ref?.id ?? null;
    channelRequestGen = { '7TV': 0, FFZ: 0, BTTV: 0 };
    store.dispatch({ type: 'channel-changed', ref });

    if (ref === null || tabSignal.aborted) {
      return;
    }

    const controller = new AbortController();
    channelController = controller;
    const unlink = linkTabAbort(controller, tabSignal);

    try {
      await Promise.allSettled(
        REMOTE_PROVIDERS.map((provider) =>
          fetchChannelProvider(provider, ref, controller.signal, tabSignal),
        ),
      );
    } finally {
      unlink();
    }
  }

  async function retryProvider(
    provider: RemoteProvider,
    scope: EmoteScope,
    tabSignal?: AbortSignal,
  ): Promise<void> {
    const effectiveTabSignal = tabSignal ?? lastTabSignal ?? new AbortController().signal;
    if (effectiveTabSignal.aborted) {
      return;
    }

    if (scope === 'GLOBAL') {
      await fetchGlobalProvider(provider, effectiveTabSignal);
      return;
    }

    const currentChannel = store.state.value.channel?.ref ?? null;
    if (currentChannel === null || channelController === null || channelController.signal.aborted) {
      return;
    }

    await fetchChannelProvider(
      provider,
      currentChannel,
      channelController.signal,
      effectiveTabSignal,
    );
  }

  return {
    loadGlobals,
    setChannel,
    retryProvider,
  };
}
