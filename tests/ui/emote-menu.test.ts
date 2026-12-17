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

    // Search for a BTTV-only emote -> hides empty providers, auto-switches to BTTV
    const input = wrapper.find('.stv-search-input');
    await input.setValue('catJAM');

    const visibleTabs = wrapper.findAll('[role="tab"]');
    expect(visibleTabs.map((t) => t.attributes('data-provider'))).toEqual(['BTTV']);
    expect(wrapper.find('[data-provider="BTTV"]').attributes('data-selected')).toBe('true');
    expect(wrapper.findAll('.stv-cell')).toHaveLength(1);
    expect(wrapper.find('.stv-cell').attributes('aria-label')).toBe('catJAM');
    expect(wrapper.find('.stv-cell').classes()).toContain('stv-cell--zw');

    // Clearing search restores user's chosen FFZ tab
    await input.setValue('');
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(5);
    expect(wrapper.find('[data-provider="FFZ"]').attributes('data-selected')).toBe('true');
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

  it('lazily defers offscreen emoji chunks until IntersectionObserver triggers', async () => {
    const callbacks: IntersectionObserverCallback[] = [];
    const observed: Element[] = [];
    const OriginalIO = globalThis.IntersectionObserver;

    class MockIntersectionObserver implements IntersectionObserver {
      readonly root: Element | Document | null = null;
      readonly rootMargin = '200px 0px';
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
      const manyEmojis: Emote[] = [];
      for (let i = 0; i < 60; i += 1) {
        const shard = i < 48 ? 0 : 1;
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

      let state = createInitialState();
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

      await wrapper.find('[data-provider="EMOJI"]').trigger('click');
      await nextTick();

      // Chunk 0 (indices 0..47, shard 0) loaded immediately; chunk 1 (indices 48..59, shard 1) deferred!
      expect(requestedShards).toContain(0);
      expect(requestedShards).not.toContain(1);
      expect(observed.length).toBeGreaterThan(0);

      // Simulate scrolling chunk 1 into view
      const chunk1 = observed.find((el) => (el as HTMLElement).dataset.chunkIndex === '1');
      expect(chunk1).toBeDefined();
      for (const cb of callbacks) {
        cb(
          [{ isIntersecting: true, target: chunk1! } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      }
      await nextTick();
      expect(requestedShards).toContain(1);
    } finally {
      globalThis.IntersectionObserver = OriginalIO;
    }
  });
});
