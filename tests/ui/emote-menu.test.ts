import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, nextTick, shallowRef } from 'vue';
import { buildCatalog } from '@/domain/catalog';
import type { Emote, EmoteSet, ProviderId } from '@/domain/emote';
import { buildSearchIndex } from '@/domain/search';
import { createInitialState, reduceState, type AppState } from '@/domain/state';
import EmoteMenu from '@/ui/menu/EmoteMenu.vue';
import { mountShadowUi } from '@/ui/mount';
import { createTooltipController } from '@/ui/tooltip/controller';

function makeEmote(provider: ProviderId, id: string, name: string, extra: Partial<Emote> = {}): Emote {
  if (provider === 'EMOJI') {
    return {
      key: `EMOJI:${id}`,
      id,
      provider: 'EMOJI',
      name,
      originalName: null,
      author: null,
      zeroWidth: false,
      insertText: '😀',
      image: { kind: 'sprite', glyph: id, shard: 0 },
      ...extra,
    };
  }

  return {
    key: `${provider}:${id}`,
    id,
    provider,
    name,
    originalName: null,
    author: { displayName: 'Maker', color: '#29b6f6' },
    zeroWidth: false,
    insertText: name,
    image: {
      kind: 'raster',
      width: 32,
      height: 32,
      sources: [{ scale: 1, url: `https://cdn.7tv.app/emote/${id}/1x.webp` }],
    },
    ...extra,
  };
}

function buildPopulatedState(): AppState {
  let state = createInitialState();
  state = reduceState(state, {
    type: 'channel-changed',
    ref: { id: '42', login: 'gorgc', displayName: 'Gorgc' },
  });

  const sevenTvSet: EmoteSet = {
    id: '7tv-ch',
    provider: '7TV',
    scope: 'CHANNEL',
    name: '7TV Channel',
    iconUrl: null,
    emotes: [
      makeEmote('7TV', '1', 'Prayge'),
      makeEmote('7TV', '2', 'WideHardo', {
        image: {
          kind: 'raster',
          width: 96,
          height: 32,
          sources: [{ scale: 1, url: 'https://cdn.7tv.app/emote/2/1x.webp' }],
        },
      }),
    ],
  };

  const ffzSet: EmoteSet = {
    id: 'ffz-ch',
    provider: 'FFZ',
    scope: 'CHANNEL',
    name: 'FFZ Channel',
    iconUrl: null,
    emotes: [makeEmote('FFZ', '3', 'KEKW')],
  };

  const bttvSet: EmoteSet = {
    id: 'bttv-ch',
    provider: 'BTTV',
    scope: 'CHANNEL',
    name: 'BTTV Channel',
    iconUrl: null,
    emotes: [makeEmote('BTTV', '4', 'catJAM', { zeroWidth: true })],
  };

  const twitchSet: EmoteSet = {
    id: 'tw-global',
    provider: 'TWITCH',
    scope: 'GLOBAL',
    name: 'Twitch Global',
    iconUrl: null,
    emotes: [makeEmote('TWITCH', '5', 'Kappa')],
  };

  const emojiSet: EmoteSet = {
    id: 'emoji-smileys',
    provider: 'EMOJI',
    scope: 'GLOBAL',
    name: 'Smileys',
    iconUrl: null,
    emotes: [makeEmote('EMOJI', '1f600', 'grinning-face')],
  };

  state = reduceState(state, {
    type: 'channel-slot',
    channelId: '42',
    provider: '7TV',
    slot: { status: 'ready', sets: [sevenTvSet] },
  });
  state = reduceState(state, {
    type: 'global-slot',
    provider: '7TV',
    slot: { status: 'ready', sets: [] },
  });
  state = reduceState(state, {
    type: 'channel-slot',
    channelId: '42',
    provider: 'FFZ',
    slot: { status: 'ready', sets: [ffzSet] },
  });
  state = reduceState(state, {
    type: 'global-slot',
    provider: 'FFZ',
    slot: { status: 'ready', sets: [] },
  });
  state = reduceState(state, {
    type: 'channel-slot',
    channelId: '42',
    provider: 'BTTV',
    slot: { status: 'ready', sets: [bttvSet] },
  });
  state = reduceState(state, {
    type: 'global-slot',
    provider: 'BTTV',
    slot: { status: 'ready', sets: [] },
  });
  state = reduceState(state, {
    type: 'twitch-sets',
    channelId: '42',
    sets: [twitchSet],
  });
  state = reduceState(state, {
    type: 'emoji-ready',
    sets: [emojiSet],
  });

  return state;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('EmoteMenu.vue', () => {
  it('renders 5 providers + GIFs pill with no native menu button, onboarding, or mod UI', () => {
    const state = buildPopulatedState();
    const searchIndex = buildSearchIndex(buildCatalog(state));
    const tooltip = createTooltipController();

    const wrapper = mount(EmoteMenu, {
      props: {
        anchorEl: null,
        gifAvailable: true,
        searchIndex,
        state,
        tooltip,
        getEmojiDataUrl: () => null,
        requestEmojiShard: () => undefined,
      },
    });

    const tabs = wrapper.findAll('[role="tab"]');
    expect(tabs).toHaveLength(5);
    expect(tabs.map((tab) => tab.attributes('data-provider'))).toEqual([
      '7TV',
      'FFZ',
      'BTTV',
      'TWITCH',
      'EMOJI',
    ]);

    const gifsPill = wrapper.find('.stv-gifs-pill');
    expect(gifsPill.exists()).toBe(true);
    expect(gifsPill.text().trim()).toBe('GIFs');
    expect(gifsPill.attributes('role')).toBeUndefined();

    const fullText = wrapper.text().toLowerCase();
    expect(fullText).not.toContain('open native emote menu');
    expect(fullText).not.toContain('settings');
    expect(fullText).not.toContain('welcome');
    expect(fullText).not.toContain('moderation');
  });

  it('hides GIFs pill when gifAvailable is false and emits open-gifs when clicked', async () => {
    const state = buildPopulatedState();
    const searchIndex = buildSearchIndex(buildCatalog(state));
    const tooltip = createTooltipController();

    const wrapper = mount(EmoteMenu, {
      props: {
        anchorEl: null,
        gifAvailable: true,
        searchIndex,
        state,
        tooltip,
        getEmojiDataUrl: () => null,
        requestEmojiShard: () => undefined,
      },
    });

    await wrapper.find('.stv-gifs-pill').trigger('click');
    expect(wrapper.emitted('open-gifs')).toHaveLength(1);

    await wrapper.setProps({ gifAvailable: false });
    expect(wrapper.find('.stv-gifs-pill').exists()).toBe(false);
  });

  it('filters emotes, hides empty providers, auto-switches on search, and restores original tab on clear', async () => {
    vi.useFakeTimers();
    try {
      const state = buildPopulatedState();
      const searchIndex = buildSearchIndex(buildCatalog(state));
      const tooltip = createTooltipController();

      const wrapper = mount(EmoteMenu, {
        props: {
          anchorEl: null,
          gifAvailable: true,
          searchIndex,
          state,
          tooltip,
          getEmojiDataUrl: () => null,
          requestEmojiShard: () => undefined,
        },
      });

      // User selects FFZ tab explicitly
      await wrapper.find('[data-provider="FFZ"]').trigger('click');
      expect(wrapper.find('[data-provider="FFZ"]').attributes('data-selected')).toBe('true');

      // Search for a BTTV-only emote -> debounces 120ms, hides empty providers, auto-switches to BTTV
      const input = wrapper.find('.stv-search-input');
      await input.setValue('catJAM');
      vi.advanceTimersByTime(140);
      await nextTick();

      const visibleTabs = wrapper.findAll('[role="tab"]');
      expect(visibleTabs.map((t) => t.attributes('data-provider'))).toEqual(['BTTV']);
      expect(wrapper.find('[data-provider="BTTV"]').attributes('data-selected')).toBe('true');
      expect(wrapper.findAll('.stv-cell')).toHaveLength(1);
      expect(wrapper.find('.stv-cell').attributes('aria-label')).toBe('catJAM');
      expect(wrapper.find('.stv-cell').classes()).toContain('stv-cell--zw');

      // Clearing search restores user's chosen FFZ tab immediately
      await input.setValue('');
      await nextTick();
      expect(wrapper.findAll('[role="tab"]')).toHaveLength(5);
      expect(wrapper.find('[data-provider="FFZ"]').attributes('data-selected')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('triggers compactTooltip with abbreviation only on hover and emits select on click', async () => {
    const state = buildPopulatedState();
    const searchIndex = buildSearchIndex(buildCatalog(state));
    const tooltip = createTooltipController();

    const wrapper = mount(EmoteMenu, {
      props: {
        anchorEl: null,
        gifAvailable: true,
        searchIndex,
        state,
        tooltip,
        getEmojiDataUrl: () => null,
        requestEmojiShard: () => undefined,
      },
    });

    const cells = wrapper.findAll('.stv-cell');
    expect(cells).toHaveLength(2);
    expect(cells[0]?.classes()).toContain('stv-cell--bucket-1');
    expect(cells[1]?.classes()).toContain('stv-cell--bucket-4');

    await cells[0]!.trigger('pointerenter');
    expect(tooltip.state.value.phase).toBe('visible');
    if (tooltip.state.value.phase === 'visible') {
      expect(tooltip.state.value.content).toEqual({
        kind: 'compact',
        label: 'Prayge',
      });
    }

    await cells[0]!.trigger('click');
    const selected = wrapper.emitted('select');
    expect(selected).toHaveLength(1);
    expect((selected?.[0]?.[0] as Emote).name).toBe('Prayge');
  });

  it('handles Escape (clear then close), ArrowDown provider cycling, empty search, and retry on failed slot', async () => {
    vi.useFakeTimers();
    try {
      let state = createInitialState();
      state = reduceState(state, {
        type: 'channel-changed',
        ref: { id: '42', login: 'gorgc', displayName: 'Gorgc' },
      });
      state = reduceState(state, {
        type: 'channel-slot',
        channelId: '42',
        provider: '7TV',
        slot: { status: 'failed', error: { code: 'network' } },
      });
      state = reduceState(state, {
        type: 'global-slot',
        provider: '7TV',
        slot: { status: 'ready', sets: [] },
      });

      const searchIndex = buildSearchIndex(buildCatalog(state));
      const tooltip = createTooltipController();

      const wrapper = mount(EmoteMenu, {
        props: {
          anchorEl: null,
          gifAvailable: false,
          searchIndex,
          state,
          tooltip,
          getEmojiDataUrl: () => null,
          requestEmojiShard: () => undefined,
        },
      });

      // Failed state shows Retry button
      expect(wrapper.text()).toContain("Couldn't load 7TV emotes");
      await wrapper.find('.stv-retry-btn').trigger('click');
      expect(wrapper.emitted('retry')).toEqual([['7TV', 'CHANNEL']]);

      // Search with no matches
      const input = wrapper.find('.stv-search-input');
      await input.setValue('nonexistent');
      vi.advanceTimersByTime(140);
      await nextTick();
      expect(wrapper.text()).toContain("No emotes match 'nonexistent'");

      // Escape clears search first without closing
      await input.trigger('keydown', { key: 'Escape' });
      expect((input.element as HTMLInputElement).value).toBe('');
      expect(wrapper.emitted('close')).toBeUndefined();

      // Second Escape emits close
      await input.trigger('keydown', { key: 'Escape' });
      expect(wrapper.emitted('close')).toHaveLength(1);

      // ArrowDown cycles provider from 7TV -> FFZ
      await input.trigger('keydown', { key: 'ArrowDown' });
      expect(wrapper.find('[data-provider="FFZ"]').attributes('data-selected')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('mountShadowUi', () => {
  it('mounts inside ShadowRoot and isolates keyboard events from reaching Twitch hotkeys', async () => {
    const stateRef = shallowRef(buildPopulatedState());
    const searchIndex = computed(() => buildSearchIndex(buildCatalog(stateRef.value)));
    const open = shallowRef(true);
    const anchorEl = shallowRef<Element | null>(null);
    const gifAvailable = shallowRef(true);
    const insertError = shallowRef<string | null>(null);
    const emojiVersion = shallowRef(0);
    const tooltip = createTooltipController();

    const documentKeydownSpy = vi.fn();
    document.addEventListener('keydown', documentKeydownSpy);

    const mounted = mountShadowUi({
      open,
      anchorEl,
      gifAvailable,
      insertError,
      searchIndex,
      state: stateRef,
      tooltip,
      emojiVersion,
      getEmojiDataUrl: () => null,
      requestEmojiShard: () => undefined,
      onSelectEmote: () => undefined,
      onOpenGifs: () => undefined,
      onClose: () => undefined,
      onRetry: () => undefined,
    });

    await nextTick();

    expect(mounted.host.id).toBe('stv-safari-ui');
    expect(mounted.shadowRoot.querySelector('style')).not.toBeNull();
    const searchInput = mounted.shadowRoot.querySelector<HTMLInputElement>('.stv-search-input');
    expect(searchInput).not.toBeNull();

    // Dispatching 'f' and 'm' inside Shadow DOM search input must NOT bubble to document
    const eventF = new KeyboardEvent('keydown', { key: 'f', bubbles: true, composed: true });
    const eventM = new KeyboardEvent('keydown', { key: 'm', bubbles: true, composed: true });
    searchInput!.dispatchEvent(eventF);
    searchInput!.dispatchEvent(eventM);
    expect(documentKeydownSpy).not.toHaveBeenCalled();

    // Error toast renders when insertError is set
    insertError.value = "Couldn't reach the chat box. Reload the page.";
    await nextTick();
    expect(mounted.shadowRoot.querySelector('[role="alert"]')?.textContent).toContain(
      "Couldn't reach the chat box",
    );

    document.removeEventListener('keydown', documentKeydownSpy);
    mounted.unmount();
    expect(document.getElementById('stv-safari-ui')).toBeNull();
  });

  it('virtualizes chunks bidirectionally, gates fast scroll, and renders 1x menu thumbnails without srcset', async () => {
    vi.useFakeTimers();
    const callbacks: IntersectionObserverCallback[] = [];
    const observed: Element[] = [];
    const OriginalIO = globalThis.IntersectionObserver;

    class MockIntersectionObserver implements IntersectionObserver {
      readonly root: Element | Document | null = null;
      readonly rootMargin = '80px 0px';
      readonly thresholds = [0];
      constructor(cb: IntersectionObserverCallback) {
        callbacks.push(cb);
      }
      observe(target: Element): void {
        observed.push(target);
      }
      unobserve(): void {
        // noop
      }
      disconnect(): void {
        // noop
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }

    globalThis.IntersectionObserver = MockIntersectionObserver;

    try {
      const requestedShards: number[] = [];
      // 72 emojis -> 3 chunks of 24: chunk 0 (shard 0), chunk 1 (shard 1), chunk 2 (shard 2)
      const manyEmojis: Emote[] = [];
      for (let i = 0; i < 72; i += 1) {
        const shard = Math.floor(i / 24);
        manyEmojis.push({
          key: `EMOJI:1f6${i.toString(16).padStart(2, '0')}`,
          id: `1f6${i.toString(16).padStart(2, '0')}`,
          provider: 'EMOJI',
          name: `emoji-${i}`,
          originalName: null,
          author: null,
          zeroWidth: false,
          insertText: '😀',
          image: { kind: 'sprite', glyph: `1f6${i.toString(16).padStart(2, '0')}`, shard },
        });
      }

      const rasterEmotes: Emote[] = Array.from({ length: 50 }, (_, i) =>
        makeEmote('7TV', `r-${i}`, `Emote${i}`, {
          image: {
            kind: 'raster',
            width: 32,
            height: 32,
            staticUrl: `https://cdn.7tv.app/emote/r-${i}/1x_static.webp`,
            sources: [
              { scale: 1, url: `https://cdn.7tv.app/emote/r-${i}/1x.webp` },
              { scale: 2, url: `https://cdn.7tv.app/emote/r-${i}/2x.webp` },
              { scale: 4, url: `https://cdn.7tv.app/emote/r-${i}/4x.webp` },
            ],
          },
        }),
      );

      let state = createInitialState();
      state = reduceState(state, {
        type: 'channel-changed',
        ref: { id: '42', login: 'gorgc', displayName: 'Gorgc' },
      });
      state = reduceState(state, {
        type: 'channel-slot',
        channelId: '42',
        provider: '7TV',
        slot: {
          status: 'ready',
          sets: [
            {
              id: '7tv-large',
              provider: '7TV',
              scope: 'CHANNEL',
              name: '7TV Channel',
              iconUrl: null,
              emotes: rasterEmotes,
            },
          ],
        },
      });
      state = reduceState(state, {
        type: 'emoji-ready',
        sets: [
          {
            id: 'emoji-people',
            provider: 'EMOJI',
            scope: 'GLOBAL',
            name: 'People & Body',
            iconUrl: null,
            emotes: manyEmojis,
          },
        ],
      });

      const searchIndex = buildSearchIndex(buildCatalog(state));
      const tooltip = createTooltipController();

      const wrapper = mount(EmoteMenu, {
        props: {
          anchorEl: null,
          gifAvailable: false,
          searchIndex,
          state,
          tooltip,
          getEmojiDataUrl: () => null,
          requestEmojiShard: (shard: number) => requestedShards.push(shard),
        },
      });
      await nextTick();

      // 1. 7TV picker cells render static 1x thumbnails at rest (no srcset) and animate only on hover
      const initialImgs = wrapper.findAll('.stv-cell img.stv-emote-img');
      expect(initialImgs).toHaveLength(24);
      expect(initialImgs[0]?.attributes('src')).toBe('https://cdn.7tv.app/emote/r-0/1x_static.webp');
      expect(initialImgs[0]?.attributes('srcset')).toBeUndefined();

      await wrapper.find('.stv-cell').trigger('pointerenter');
      await nextTick();
      expect(wrapper.find('.stv-cell img.stv-emote-img').attributes('src')).toBe(
        'https://cdn.7tv.app/emote/r-0/1x.webp',
      );
      await wrapper.find('.stv-cell').trigger('pointerleave');
      await nextTick();
      expect(wrapper.find('.stv-cell img.stv-emote-img').attributes('src')).toBe(
        'https://cdn.7tv.app/emote/r-0/1x_static.webp',
      );

      // Switch to EMOJI tab
      observed.length = 0;
      callbacks.length = 0;
      requestedShards.length = 0;
      await wrapper.find('[data-provider="EMOJI"]').trigger('click');
      await nextTick();

      const emitIO = (entries: Array<{ isIntersecting: boolean; target: Element }>) => {
        for (const cb of callbacks) {
          cb(entries as IntersectionObserverEntry[], {} as IntersectionObserver);
        }
      };

      const chunkEls = wrapper.findAll('.stv-grid-chunk').map((w) => w.element as HTMLElement);
      const chunk0 = chunkEls[0]!;
      const chunk1 = chunkEls[1]!;
      const chunk2 = chunkEls[2]!;
      expect(chunkEls).toHaveLength(3);
      expect(observed).toContain(chunk0);
      expect(observed).toContain(chunk1);
      expect(observed).toContain(chunk2);

      // Chunk 0 loaded immediately; chunks 1 and 2 deferred
      expect(requestedShards).toContain(0);
      expect(requestedShards).not.toContain(1);
      expect(requestedShards).not.toContain(2);

      // 2. Fast scroll past chunk 1 (enter + leave before dwell) -> chunk 1 NEVER loads, chunk 0 UNMOUNTS!
      const scrollEl = wrapper.find('.stv-menu-scroll').element as HTMLElement;
      scrollEl.scrollTop = 600;
      await wrapper.find('.stv-menu-scroll').trigger('scroll');

      emitIO([
        { isIntersecting: false, target: chunk0 },
        { isIntersecting: true, target: chunk1 },
      ]);
      await nextTick();
      // Chunk 0 immediately unmounted its emoji nodes
      expect(chunk0.querySelectorAll('.stv-cell-placeholder')).toHaveLength(24);

      vi.advanceTimersByTime(40);
      // Fast scroll continues past chunk 1 onto chunk 2
      emitIO([
        { isIntersecting: false, target: chunk1 },
        { isIntersecting: true, target: chunk2 },
      ]);
      await nextTick();
      expect(requestedShards).not.toContain(1);
      expect(requestedShards).not.toContain(2);

      // 3. Scroll settles after 140ms -> ONLY chunk 2 (still in view) mounts, chunk 1 stayed skipped!
      vi.advanceTimersByTime(150);
      await nextTick();
      expect(requestedShards).not.toContain(1);
      expect(requestedShards).toContain(2);
      expect(chunk2.querySelectorAll('.stv-cell-placeholder')).toHaveLength(0);
    } finally {
      globalThis.IntersectionObserver = OriginalIO;
      vi.useRealTimers();
    }
  });
});
