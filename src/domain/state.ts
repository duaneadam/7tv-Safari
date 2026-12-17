import type { ChannelRef, EmoteSet, RemoteProvider } from './emote';

export type RpcErrorCode = 'http' | 'network' | 'timeout' | 'malformed' | 'bad-request';

export interface RpcError {
  readonly code: RpcErrorCode;
  readonly status?: number;
}

export type Slot =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly sets: readonly EmoteSet[] }
  | { readonly status: 'failed'; readonly error: RpcError };

export interface ChannelState {
  readonly ref: ChannelRef;
  readonly slots: Readonly<Record<RemoteProvider, Slot>>;
}

export interface AppState {
  readonly globals: Readonly<Record<RemoteProvider, Slot>>;
  readonly channel: ChannelState | null;
  readonly twitchChannelId: string | null;
  readonly twitch: readonly EmoteSet[];
  readonly emoji: readonly EmoteSet[];
}

export type AppEvent =
  | { readonly type: 'channel-changed'; readonly ref: ChannelRef | null }
  | { readonly type: 'global-slot'; readonly provider: RemoteProvider; readonly slot: Slot }
  | {
      readonly type: 'channel-slot';
      readonly channelId: string;
      readonly provider: RemoteProvider;
      readonly slot: Slot;
    }
  | {
      readonly type: 'twitch-sets';
      readonly channelId: string;
      readonly sets: readonly EmoteSet[];
    }
  | { readonly type: 'emoji-ready'; readonly sets: readonly EmoteSet[] };

function createLoadingSlots(): Readonly<Record<RemoteProvider, Slot>> {
  return {
    '7TV': { status: 'loading' },
    FFZ: { status: 'loading' },
    BTTV: { status: 'loading' },
  };
}

export function createInitialState(): AppState {
  return {
    globals: createLoadingSlots(),
    channel: null,
    twitchChannelId: null,
    twitch: [],
    emoji: [],
  };
}

export function reduceState(state: AppState, event: AppEvent): AppState {
  switch (event.type) {
    case 'channel-changed': {
      if (event.ref === null) {
        if (state.channel === null && state.twitchChannelId === null && state.twitch.length === 0) {
          return state;
        }
        return {
          ...state,
          channel: null,
          twitchChannelId: null,
          twitch: [],
        };
      }

      if (state.channel !== null && state.channel.ref.id === event.ref.id) {
        if (
          state.channel.ref.login === event.ref.login &&
          state.channel.ref.displayName === event.ref.displayName
        ) {
          return state;
        }
        return {
          ...state,
          channel: {
            ...state.channel,
            ref: event.ref,
          },
        };
      }

      return {
        ...state,
        channel: {
          ref: event.ref,
          slots: createLoadingSlots(),
        },
        twitchChannelId: null,
        twitch: [],
      };
    }

    case 'global-slot':
      return {
        ...state,
        globals: {
          ...state.globals,
          [event.provider]: event.slot,
        },
      };

    case 'channel-slot': {
      if (state.channel === null || state.channel.ref.id !== event.channelId) {
        return state;
      }
      return {
        ...state,
        channel: {
          ...state.channel,
          slots: {
            ...state.channel.slots,
            [event.provider]: event.slot,
          },
        },
      };
    }

    case 'twitch-sets': {
      if (state.channel === null || state.channel.ref.id !== event.channelId) {
        return state;
      }
      return {
        ...state,
        twitchChannelId: event.channelId,
        twitch: event.sets,
      };
    }

    case 'emoji-ready':
      return {
        ...state,
        emoji: event.sets,
      };
  }
}
