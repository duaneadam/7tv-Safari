import type { ToExtension, TwitchEmoteWire, TwitchSetOwnerWire, TwitchSetWire } from '../shared/bridge-protocol';
import { findAncestorInstance, findApolloCacheData } from './fiber';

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
  readonly userID?: unknown;
  readonly isLoggedIn?: unknown;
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

export interface ReadGifAvailableContext {
  readonly inputCtrl: ChatInputControllerInstance | null;
  readonly chatCtrl?: ChatControllerInstance | null;
  readonly channelId?: string | null;
  readonly channelLogin?: string | null;
  readonly anchorEl?: Element | null;
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveApolloRef(
  cache: Record<string, unknown>,
  value: unknown,
  maxHops = 4,
): unknown {
  let current = value;
  for (let hop = 0; hop < maxHops; hop += 1) {
    if (!isRecord(current)) {
      return current;
    }
    if (typeof current.__ref === 'string') {
      current = cache[current.__ref];
      continue;
    }
    if (current.type === 'id' && typeof current.id === 'string') {
      current = cache[current.id];
      continue;
    }
    return current;
  }
  return current;
}

function parseSubscriberTier(rawTier: unknown): number {
  if (typeof rawTier === 'number' && Number.isFinite(rawTier)) {
    return rawTier >= 1000 ? Math.floor(rawTier / 1000) : rawTier;
  }
  if (typeof rawTier === 'string') {
    const trimmed = rawTier.trim();
    if (trimmed === '2000' || trimmed === '2') return 2;
    if (trimmed === '3000' || trimmed === '3') return 3;
    if (trimmed === '1000' || trimmed === '1') return 1;
  }
  return 0;
}

function readUserId(chatCtrl: ChatControllerInstance | null | undefined): string | null {
  if (!chatCtrl) {
    return null;
  }
  if (chatCtrl.props.isLoggedIn === false) {
    return null;
  }
  return readString(chatCtrl.props.userID);
}

function readApolloGifAvailable(
  cache: Record<string, unknown>,
  channelId: string,
  channelLogin: string | null,
  userId: string,
): boolean {
  const rootQuery = isRecord(cache.ROOT_QUERY) ? cache.ROOT_QUERY : null;
  if (rootQuery === null) {
    return false;
  }

  const normalizedLogin = channelLogin ? channelLogin.toLowerCase() : null;
  let gifConfig: Record<string, unknown> | null = null;
  for (const [key, rawVal] of Object.entries(rootQuery)) {
    if (!key.startsWith('gifPickerConfig')) {
      continue;
    }
    const matchesChannel =
      key.includes(`"${channelId}"`) ||
      (normalizedLogin !== null && key.toLowerCase().includes(`"${normalizedLogin}"`));
    if (!matchesChannel) {
      continue;
    }
    const resolved = resolveApolloRef(cache, rawVal);
    if (isRecord(resolved)) {
      gifConfig = resolved;
      break;
    }
  }

  if (gifConfig === null || gifConfig.isEnabled !== true || gifConfig.isAllowlisted !== true) {
    return false;
  }

  if (userId === channelId) {
    return true;
  }

  const userCandidates: unknown[] = [];
  if (cache[`User:${channelId}`] !== undefined) {
    userCandidates.push(cache[`User:${channelId}`]);
  }
  for (const [key, rawVal] of Object.entries(rootQuery)) {
    if (!key.startsWith('user(')) {
      continue;
    }
    const matchesChannel =
      key.includes(`"${channelId}"`) ||
      (normalizedLogin !== null && key.toLowerCase().includes(`"${normalizedLogin}"`));
    if (!matchesChannel) {
      continue;
    }
    userCandidates.push(resolveApolloRef(cache, rawVal));
  }

  for (const candidate of userCandidates) {
    const userObj = resolveApolloRef(cache, candidate);
    if (!isRecord(userObj)) {
      continue;
    }
    const selfObj = resolveApolloRef(cache, userObj.self);
    if (!isRecord(selfObj)) {
      continue;
    }
    for (const [selfKey, rawBenefit] of Object.entries(selfObj)) {
      if (!selfKey.startsWith('subscriptionBenefit')) {
        continue;
      }
      const benefitObj = resolveApolloRef(cache, rawBenefit);
      if (isRecord(benefitObj) && parseSubscriberTier(benefitObj.tier) >= 2) {
        return true;
      }
    }
  }

  return false;
}

export function readGifAvailable(context: ReadGifAvailableContext): boolean {
  const { inputCtrl, chatCtrl, channelId, channelLogin, anchorEl } = context;
  if (inputCtrl === null) {
    return false;
  }

  const userId = readUserId(chatCtrl);
  if (chatCtrl && userId === null) {
    return false;
  }

  const directConfig =
    inputCtrl.props?.gifPickerConfig ?? inputCtrl.state?.gifPickerConfig ?? inputCtrl.gifPickerConfig;
  if (isRecord(directConfig)) {
    if (directConfig.isEnabled !== true || directConfig.isAllowlisted !== true) {
      return false;
    }
    if ('subscriberTier' in directConfig) {
      return parseSubscriberTier(directConfig.subscriberTier) >= 2;
    }
    return true;
  }

  if (!channelId || !anchorEl || !userId) {
    return false;
  }

  const cache = findApolloCacheData(anchorEl);
  if (cache === null) {
    return false;
  }

  return readApolloGifAvailable(cache, channelId, channelLogin ?? null, userId);
}
