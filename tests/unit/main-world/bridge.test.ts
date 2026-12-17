import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRIDGE_SYMBOL, startMainWorldBridge, type BridgeHandle } from '@/main-world/bridge';
import { executeCommand } from '@/main-world/commands';
import { findAncestorInstance, getReactFiber, type ReactFiber } from '@/main-world/fiber';
import {
  findChatController,
  findChatInputController,
  readChannelRef,
  readGifAvailable,
  readNativePickerOpen,
  readTwitchSets,
  type ChatControllerInstance,
  type ChatInputControllerInstance,
} from '@/main-world/reader';
import {
  decodeBridgeMessage,
  encodeBridgeMessage,
  type ToExtension,
} from '@/shared/bridge-protocol';

const ORIGIN = 'https://www.twitch.tv';

function attachFiber(el: Element, fiber: ReactFiber, key = '__reactFiber$abc123'): void {
  Object.defineProperty(el, key, {
    value: fiber,
    enumerable: true,
    configurable: true,
  });
}

function makeChatController(overrides?: {
  channelID?: string;
  channelLogin?: string;
  channelDisplayName?: string;
  authToken?: string;
  emoteSetsData?: unknown;
}): ChatControllerInstance {
  return {
    pushMessage: vi.fn(),
    props: {
      messageHandlerAPI: { addMessageHandler: vi.fn() },
      channelID: overrides?.channelID ?? '22484632',
      channelLogin: overrides?.channelLogin ?? 'forsen',
      channelDisplayName: overrides?.channelDisplayName ?? 'forsen',
      authToken: overrides?.authToken ?? 'oauth:SUPER_SECRET_TOKEN',
      emoteSetsData: overrides?.emoteSetsData ?? {
        loading: false,
        emoteSets: [
          {
            id: 'set-sub',
            owner: {
              id: '22484632',
              displayName: 'forsen',
              profileImageURL: 'https://static-cdn.jtvnw.net/avatar.png',
              secretInternal: 'should-not-copy',
            },
            emotes: [{ id: '425618', token: 'LUL', extra: { nested: true } }],
          },
          {
            id: 'FrankerFaceZWasHere',
            owner: null,
            emotes: [{ id: 'ffz1', token: 'CatBag' }],
          },
          {
            id: 'BETTERTTV_EMOTES',
            owner: null,
            emotes: [{ id: 'bttv1', token: 'forsenE' }],
          },
        ],
      },
    } as ChatControllerInstance['props'],
  };
}

function makeChatInputController(initialDraft = '') {
  let draft = initialDraft;
  const setValue = vi.fn((next: string) => {
    draft = next;
  });
  const getValue = vi.fn(() => draft);
  const focus = vi.fn();
  const showEmotePicker = vi.fn();
  const closeEmotePicker = vi.fn();
  const propsCloseEmotePicker = vi.fn();
  const closeBitsCard = vi.fn();
  const clearMenus = vi.fn();

  const ctrl: ChatInputControllerInstance & {
    props: NonNullable<ChatInputControllerInstance['props']>;
    state: NonNullable<ChatInputControllerInstance['state']>;
  } = {
    onEmotePickerButtonClick: vi.fn(),
    autocompleteInputRef: { getValue, setValue },
    chatInputRef: { focus },
    showEmotePicker,
    closeEmotePicker,
    closeBitsCard,
    props: {
      isShowingEmotePicker: false,
      gifPickerConfig: { isEnabled: true },
      closeEmotePicker: propsCloseEmotePicker,
      clearMenus,
    },
    state: {},
  };

  return {
    ctrl,
    getDraft: () => draft,
    setDraft: (v: string) => {
      draft = v;
    },
    spies: {
      getValue,
      setValue,
      focus,
      showEmotePicker,
      closeEmotePicker,
      propsCloseEmotePicker,
      closeBitsCard,
      clearMenus,
    },
  };
}

describe('main-world fiber walker', () => {
  it('finds __reactFiber$ and __reactInternalInstance$ and walks upward skipping DOM elements', () => {
    const el = document.createElement('div');
    const target = { isTarget: true };
    attachFiber(
      el,
      {
        stateNode: el,
        return: {
          stateNode: document.createElement('span'),
          return: {
            stateNode: target,
            return: null,
          },
        },
      },
      '__reactFiber$xyz',
    );

    expect(getReactFiber(el)).not.toBeNull();
    expect(
      findAncestorInstance(el, (inst) => (inst as { isTarget?: boolean }).isTarget === true),
    ).toBe(target);

    // Respects maxDepth
    expect(
      findAncestorInstance(el, (inst) => (inst as { isTarget?: boolean }).isTarget === true, 2),
    ).toBeNull();

    // Also supports legacy __reactInternalInstance$
    const el2 = document.createElement('div');
    attachFiber(el2, { stateNode: target, return: null }, '__reactInternalInstance$legacy');
    expect(
      findAncestorInstance(el2, (inst) => (inst as { isTarget?: boolean }).isTarget === true),
    ).toBe(target);
  });
});

describe('main-world reader', () => {
  it('reads plain ChannelRef without leaking authToken and filters FFZ/BTTV sets', () => {
    const scroller = document.createElement('div');
    scroller.setAttribute('data-a-target', 'chat-scroller');
    const chatCtrl = makeChatController();
    attachFiber(scroller, { stateNode: scroller, return: { stateNode: chatCtrl, return: null } });

    const found = findChatController(scroller);
    expect(found).toBe(chatCtrl);

    const channel = readChannelRef(found!);
    expect(channel).toEqual({ id: '22484632', login: 'forsen', displayName: 'forsen' });
    expect(Object.keys(channel!)).toEqual(['id', 'login', 'displayName']);
    expect(JSON.stringify(channel)).not.toContain('SUPER_SECRET_TOKEN');

    const sets = readTwitchSets(found!);
    expect(sets).toEqual([
      {
        id: 'set-sub',
        owner: {
          id: '22484632',
          displayName: 'forsen',
          avatarUrl: 'https://static-cdn.jtvnw.net/avatar.png',
        },
        emotes: [{ id: '425618', token: 'LUL' }],
      },
    ]);
    expect(JSON.stringify(sets)).not.toContain('should-not-copy');
  });

  it('returns null sets while emoteSetsData.loading is true', () => {
    const chatCtrl = makeChatController({
      emoteSetsData: { loading: true, emoteSets: [{ id: 'set-1', owner: null, emotes: [] }] },
    });
    expect(readTwitchSets(chatCtrl)).toBeNull();
  });

  it('reads ChatInputController picker state and gif availability', () => {
    const inputEl = document.createElement('div');
    inputEl.className = 'chat-input';
    const { ctrl } = makeChatInputController();
    attachFiber(inputEl, { stateNode: inputEl, return: { stateNode: ctrl, return: null } });

    const found = findChatInputController(inputEl);
    expect(found).toBe(ctrl);
    expect(readNativePickerOpen(found!)).toBe(false);
    expect(readGifAvailable(found!)).toBe(true);

    (ctrl.props as { isShowingEmotePicker: boolean }).isShowingEmotePicker = true;
    (ctrl.props as { gifPickerConfig: { isEnabled: boolean } }).gifPickerConfig = {
      isEnabled: false,
    };
    expect(readNativePickerOpen(found!)).toBe(true);
    expect(readGifAvailable(found!)).toBe(false);
  });
});

describe('main-world commands', () => {
  it('inserts emote with proper spacing on empty vs non-empty drafts and focuses input', () => {
    const { ctrl, getDraft, setDraft, spies } = makeChatInputController('');

    expect(executeCommand({ k: 'insert', text: 'KEKW' }, ctrl)).toEqual({ ok: true });
    expect(getDraft()).toBe('KEKW ');
    expect(spies.focus).toHaveBeenCalledTimes(1);

    // Non-empty without trailing whitespace gets a leading space
    setDraft('hello');
    expect(executeCommand({ k: 'insert', text: 'PogChamp' }, ctrl)).toEqual({ ok: true });
    expect(getDraft()).toBe('hello PogChamp ');

    // Non-empty ending with whitespace does not double-space
    setDraft('hello ');
    expect(executeCommand({ k: 'insert', text: 'LUL' }, ctrl)).toEqual({ ok: true });
    expect(getDraft()).toBe('hello LUL ');

    expect(executeCommand({ k: 'insert', text: 'KEKW' }, null)).toEqual({
      ok: false,
      reason: 'input-not-found',
    });
  });

  it('open-gifs calls closeBitsCard, clearMenus, and showEmotePicker("GIFS")', () => {
    const { ctrl, spies } = makeChatInputController();

    expect(executeCommand({ k: 'open-gifs' }, ctrl)).toEqual({ ok: true });
    expect(spies.closeBitsCard).toHaveBeenCalledTimes(1);
    expect(spies.clearMenus).toHaveBeenCalledTimes(1);
    expect(spies.showEmotePicker).toHaveBeenCalledWith('GIFS');

    // Missing picker returns picker-not-found
    const noPicker: ChatInputControllerInstance = { onEmotePickerButtonClick: vi.fn() };
    expect(executeCommand({ k: 'open-gifs' }, noPicker)).toEqual({
      ok: false,
      reason: 'picker-not-found',
    });
  });

  it('close-native-menus closes emote picker, bits card, and menus', () => {
    const { ctrl, spies } = makeChatInputController();
    expect(executeCommand({ k: 'close-native-menus' }, ctrl)).toEqual({ ok: true });
    expect(spies.closeEmotePicker).toHaveBeenCalledTimes(1);
    expect(spies.propsCloseEmotePicker).toHaveBeenCalledTimes(1);
    expect(spies.closeBitsCard).toHaveBeenCalledTimes(1);
    expect(spies.clearMenus).toHaveBeenCalledTimes(1);
  });
});

describe('main-world bridge lifecycle & messaging', () => {
  let activeHandle: BridgeHandle | null = null;
  let listeners: Array<(event: MessageEvent) => void> = [];
  let posted: Array<{ data: unknown; origin: string }> = [];
  let fakeWin: Window;

  function decodePosted(): ToExtension[] {
    return posted
      .map((entry) =>
        decodeBridgeMessage(
          { source: fakeWin, origin: entry.origin, data: entry.data },
          'ext',
          ORIGIN,
          fakeWin,
        ),
      )
      .filter((msg): msg is ToExtension => msg !== null);
  }

  function dispatchFromExtension(msg: Parameters<typeof encodeBridgeMessage>[1]): void {
    const env = encodeBridgeMessage('page', msg as never);
    const event = { source: fakeWin, origin: ORIGIN, data: env } as unknown as MessageEvent;
    for (const listener of [...listeners]) {
      listener(event);
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    listeners = [];
    posted = [];

    fakeWin = {
      document,
      location: { origin: ORIGIN },
      addEventListener: (_type: string, fn: (event: MessageEvent) => void) => {
        listeners.push(fn);
      },
      removeEventListener: (_type: string, fn: (event: MessageEvent) => void) => {
        listeners = listeners.filter((l) => l !== fn);
      },
      postMessage: (data: unknown, origin: string) => {
        posted.push({ data, origin });
      },
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
    } as unknown as Window;
  });

  afterEach(() => {
    activeHandle?.dispose();
    activeHandle = null;
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('answers hello with full snapshot, posts diffs on tick, executes commands, and disposes prior instance on re-injection', () => {
    const scroller = document.createElement('div');
    scroller.setAttribute('data-a-target', 'chat-scroller');
    const chatCtrl = makeChatController();
    attachFiber(scroller, { stateNode: scroller, return: { stateNode: chatCtrl, return: null } });
    document.body.appendChild(scroller);

    const inputEl = document.createElement('div');
    inputEl.className = 'chat-input';
    const { ctrl: inputCtrl, getDraft, spies } = makeChatInputController('');
    attachFiber(inputEl, { stateNode: inputEl, return: { stateNode: inputCtrl, return: null } });
    document.body.appendChild(inputEl);

    const firstHandle = startMainWorldBridge({ win: fakeWin, doc: document, tickIntervalMs: 500 });
    activeHandle = firstHandle;

    // Initial tick announces full state
    const initial = decodePosted();
    expect(initial.map((m) => m.t)).toEqual([
      'channel',
      'twitch-sets',
      'native-picker',
      'gif-availability',
    ]);

    // Subsequent tick with no changes posts nothing
    posted = [];
    vi.advanceTimersByTime(500);
    expect(decodePosted()).toEqual([]);

    // Answering 'hello' sends the full current snapshot
    dispatchFromExtension({ t: 'hello' });
    const helloReplies = decodePosted();
    expect(helloReplies).toEqual([
      { t: 'channel', channel: { id: '22484632', login: 'forsen', displayName: 'forsen' } },
      {
        t: 'twitch-sets',
        channelId: '22484632',
        sets: [
          {
            id: 'set-sub',
            owner: {
              id: '22484632',
              displayName: 'forsen',
              avatarUrl: 'https://static-cdn.jtvnw.net/avatar.png',
            },
            emotes: [{ id: '425618', token: 'LUL' }],
          },
        ],
      },
      { t: 'native-picker', open: false },
      { t: 'gif-availability', available: true },
    ]);

    // Re-injecting bridge disposes the prior instance so commands only execute once
    const secondHandle = startMainWorldBridge({ win: fakeWin, doc: document, tickIntervalMs: 500 });
    activeHandle = secondHandle;
    expect((fakeWin as unknown as Record<symbol, unknown>)[BRIDGE_SYMBOL]).toBe(secondHandle);
    expect(listeners).toHaveLength(1);

    posted = [];
    dispatchFromExtension({ t: 'command', id: 7, command: { k: 'insert', text: 'KEKW' } });
    expect(getDraft()).toBe('KEKW ');
    expect(spies.setValue).toHaveBeenCalledTimes(1);
    expect(decodePosted()).toEqual([{ t: 'reply', id: 7, ok: true }]);

    // Diff tick detects picker change
    posted = [];
    (inputCtrl.props as { isShowingEmotePicker: boolean }).isShowingEmotePicker = true;
    vi.advanceTimersByTime(500);
    expect(decodePosted()).toEqual([{ t: 'native-picker', open: true }]);
  });
});
