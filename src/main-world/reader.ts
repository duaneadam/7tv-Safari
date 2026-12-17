import type { ToExtension, TwitchEmoteWire, TwitchSetOwnerWire, TwitchSetWire } from '../shared/bridge-protocol';
import { findAncestorInstance } from './fiber';

export type ChannelSnapshot = NonNullable<Extract<ToExtension, { t: 'channel' }>['channel']>;

export const CHAT_SCROLLER_SELECTOR = '[data-a-target="chat-scroller"]';
export const CHAT_INPUT_SELECTOR = '.chat-input';

const EXCLUDED_TWITCH_SET_IDS: ReadonlySet<string> = new Set([
  'FrankerFaceZWasHere',
  'BETTERTTV_EMOTES',
]);

export interface ChatControllerProps {
  readonly messageHandlerAPI?: unknown;
  readonly channelID?: unknown;
  readonly channelLogin?: unknown;
  readonly channelDisplayName?: unknown;
  readonly emoteSetsData?: unknown;
}

export interface ChatControllerInstance {
  readonly pushMessage: (...args: unknown[]) => unknown;
  readonly props: ChatControllerProps;
  readonly channelID?: unknown;
  readonly channelLogin?: unknown;
  readonly channelDisplayName?: unknown;
  readonly emoteSetsData?: unknown;
}

export interface AutocompleteInputRefLike {
  getValue?: () => unknown;
  setValue?: (value: string) => unknown;
}

export interface ChatInputRefLike {
  focus?: () => unknown;
}

export interface ChatInputControllerProps {
  readonly isShowingEmotePicker?: unknown;
  readonly gifPickerConfig?: unknown;
  readonly autocompleteInputRef?: AutocompleteInputRefLike | null;
  readonly chatInputRef?: ChatInputRefLike | null;
  readonly showEmotePicker?: (section?: string) => unknown;
  readonly closeEmotePicker?: () => unknown;
  readonly closeBitsCard?: () => unknown;
  readonly clearMenus?: () => unknown;
}

export interface ChatInputControllerInstance {
  readonly onEmotePickerButtonClick: (...args: unknown[]) => unknown;
  readonly props?: ChatInputControllerProps | null;
  readonly state?: {
    readonly isShowingEmotePicker?: unknown;
    readonly gifPickerConfig?: unknown;
  } | null;
  readonly isShowingEmotePicker?: unknown;
  readonly gifPickerConfig?: unknown;
  readonly autocompleteInputRef?: AutocompleteInputRefLike | null;
  readonly chatInputRef?: ChatInputRefLike | null;
  readonly showEmotePicker?: (section?: string) => unknown;
  readonly closeEmotePicker?: () => unknown;
  readonly closeBitsCard?: () => unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isChatController(inst: unknown): inst is ChatControllerInstance {
  if (!isRecord(inst)) {
    return false;
  }
  if (typeof inst.pushMessage !== 'function') {
    return false;
  }
  return isRecord(inst.props) && inst.props.messageHandlerAPI !== undefined && inst.props.messageHandlerAPI !== null;
}

export function isChatInputController(inst: unknown): inst is ChatInputControllerInstance {
  return isRecord(inst) && typeof inst.onEmotePickerButtonClick === 'function';
}

export function findChatController(el: Element): ChatControllerInstance | null {
  return findAncestorInstance<ChatControllerInstance>(el, isChatController);
}

export function findChatInputController(el: Element): ChatInputControllerInstance | null {
  return findAncestorInstance<ChatInputControllerInstance>(el, isChatInputController);
}

export function readChannelRef(ctrl: ChatControllerInstance): ChannelSnapshot | null {
  const rawId = ctrl.props.channelID ?? ctrl.channelID;
  if (typeof rawId !== 'string') {
    return null;
  }
  const id = rawId.trim();
  if (id.length === 0) {
    return null;
  }

  const rawLogin = ctrl.props.channelLogin ?? ctrl.channelLogin;
  const login = typeof rawLogin === 'string' ? String(rawLogin) : '';

  const rawDisplay = ctrl.props.channelDisplayName ?? ctrl.channelDisplayName;
  const displayName =
    typeof rawDisplay === 'string' && rawDisplay.length > 0 ? String(rawDisplay) : login;

  // Copy primitive strings explicitly so props (including authToken) never leak across worlds.
  return {
    id: String(id),
    login,
    displayName,
  };
}

export function readEmoteSetsRef(ctrl: ChatControllerInstance): readonly unknown[] | null {
  const data = ctrl.props.emoteSetsData ?? ctrl.emoteSetsData;
  if (!isRecord(data) || data.loading === true) {
    return null;
  }
  if (!Array.isArray(data.emoteSets)) {
    return null;
  }
  return data.emoteSets;
}

function readTwitchSetOwner(rawOwner: unknown): TwitchSetOwnerWire | null {
  if (!isRecord(rawOwner) || typeof rawOwner.id !== 'string' || rawOwner.id.length === 0) {
    return null;
  }

  const displayName =
    typeof rawOwner.displayName === 'string' && rawOwner.displayName.length > 0
      ? String(rawOwner.displayName)
      : typeof rawOwner.login === 'string'
        ? String(rawOwner.login)
        : '';

  const avatarUrl =
    typeof rawOwner.profileImageURL === 'string'
      ? String(rawOwner.profileImageURL)
      : typeof rawOwner.avatarUrl === 'string'
        ? String(rawOwner.avatarUrl)
        : '';

  return {
    id: String(rawOwner.id),
    displayName,
    avatarUrl,
  };
}

export function readTwitchSets(ctrl: ChatControllerInstance): TwitchSetWire[] | null {
  const rawSets = readEmoteSetsRef(ctrl);
  if (rawSets === null) {
    return null;
  }

  const sets: TwitchSetWire[] = [];
  for (const rawSet of rawSets) {
    if (!isRecord(rawSet) || typeof rawSet.id !== 'string') {
      continue;
    }
    if (EXCLUDED_TWITCH_SET_IDS.has(rawSet.id)) {
      continue;
    }

    const rawEmotes = Array.isArray(rawSet.emotes) ? rawSet.emotes : [];
    const emotes: TwitchEmoteWire[] = [];
    for (const rawEmote of rawEmotes) {
      if (
        !isRecord(rawEmote) ||
        typeof rawEmote.id !== 'string' ||
        rawEmote.id.length === 0 ||
        typeof rawEmote.token !== 'string' ||
        rawEmote.token.length === 0
      ) {
        continue;
      }
      emotes.push({
        id: String(rawEmote.id),
        token: String(rawEmote.token),
      });
    }

    sets.push({
      id: String(rawSet.id),
      owner: readTwitchSetOwner(rawSet.owner),
      emotes,
    });
  }

  return sets;
}

export function readNativePickerOpen(ctrl: ChatInputControllerInstance): boolean {
  if (typeof ctrl.props?.isShowingEmotePicker === 'boolean') {
    return ctrl.props.isShowingEmotePicker;
  }
  if (typeof ctrl.state?.isShowingEmotePicker === 'boolean') {
    return ctrl.state.isShowingEmotePicker;
  }
  return Boolean(ctrl.isShowingEmotePicker);
}

export function readGifAvailable(ctrl: ChatInputControllerInstance): boolean {
  const config =
    ctrl.props?.gifPickerConfig ?? ctrl.state?.gifPickerConfig ?? ctrl.gifPickerConfig;
  if (isRecord(config) && (config.isEnabled === false || config.isAllowlisted === false)) {
    return false;
  }
  return true;
}
