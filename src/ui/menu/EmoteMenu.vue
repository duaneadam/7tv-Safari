<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { REMOTE_PROVIDERS, type Emote, type ProviderId, type RemoteProvider } from '@/domain/emote';
import { PROVIDER_META } from '@/domain/providers';
import { computeMenuView, type SearchIndex } from '@/domain/search';
import type { AppState, Slot } from '@/domain/state';
import type { TooltipController } from '@/ui/tooltip/controller';
import { computeMenuPosition, type MenuPosition } from '@/ui/tooltip/place';
import EmoteSetSection from './EmoteSetSection.vue';
import ProviderTabs from './ProviderTabs.vue';
import SearchBox from './SearchBox.vue';
import SetSidebar from './SetSidebar.vue';

const MENU_WIDTH = 336;
const DEFAULT_MENU_HEIGHT = 400;
const FAST_SCROLL_PX_PER_SEC = 650;
const SCROLL_SETTLE_MS = 140;
const SEARCH_DEBOUNCE_MS = 120;

const props = withDefaults(
  defineProps<{
    anchorEl: Element | null;
    gifAvailable: boolean;
    searchIndex: SearchIndex;
    state: AppState;
    tooltip: TooltipController;
    emojiVersion?: number;
    getEmojiDataUrl: (glyph: string) => string | null;
    requestEmojiShard: (shard: number) => void;
  }>(),
  {
    emojiVersion: 0,
  },
);

const emit = defineEmits<{
  select: [emote: Emote];
  'open-gifs': [];
  close: [];
  retry: [provider: RemoteProvider, scope: 'GLOBAL' | 'CHANNEL'];
}>();

const menuEl = ref<HTMLElement | null>(null);
const scrollEl = ref<HTMLElement | null>(null);
const selectedProvider = ref<ProviderId>('7TV');
const query = ref('');
const debouncedQuery = ref('');
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

function clearSearchDebounce(): void {
  if (searchDebounceTimer !== null) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
}

watch(query, (next) => {
  clearSearchDebounce();
  if (next.trim().length === 0) {
    debouncedQuery.value = '';
    return;
  }
  searchDebounceTimer = setTimeout(() => {
    searchDebounceTimer = null;
    debouncedQuery.value = next;
  }, SEARCH_DEBOUNCE_MS);
});

const activeSetId = ref<string | null>(null);
const position = ref<MenuPosition>({ x: 8, y: 8 });
const scrollDeferring = ref(false);

let lastScrollTop = 0;
let lastScrollTs = 0;
let scrollSettleTimer: ReturnType<typeof setTimeout> | null = null;
let scrollRafId: number | null = null;

function resetScrollTracking(): void {
  if (scrollSettleTimer !== null) {
    clearTimeout(scrollSettleTimer);
    scrollSettleTimer = null;
  }
  if (scrollRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(scrollRafId);
    scrollRafId = null;
  }
  scrollDeferring.value = false;
  lastScrollTop = 0;
  lastScrollTs = 0;
}

const menuView = computed(() =>
  computeMenuView(props.searchIndex, debouncedQuery.value, selectedProvider.value),
);

const isSearching = computed(() => menuView.value.query.length > 0);

function isRemoteProvider(provider: ProviderId): provider is RemoteProvider {
  return (REMOTE_PROVIDERS as readonly string[]).includes(provider);
}

interface ProviderSlotStatus {
  readonly loading: boolean;
  readonly failedScope: 'CHANNEL' | 'GLOBAL' | null;
  readonly provider: RemoteProvider | null;
}

const activeSlotStatus = computed<ProviderSlotStatus>(() => {
  const provider = menuView.value.activeProvider;
  if (!isRemoteProvider(provider)) {
    return { loading: false, failedScope: null, provider: null };
  }

  const channelSlot: Slot | null = props.state.channel?.slots[provider] ?? null;
  const globalSlot: Slot = props.state.globals[provider];

  const loading = channelSlot?.status === 'loading' || globalSlot.status === 'loading';
  const failedScope: 'CHANNEL' | 'GLOBAL' | null =
    channelSlot?.status === 'failed'
      ? 'CHANNEL'
      : globalSlot.status === 'failed'
        ? 'GLOBAL'
        : null;

  return { loading, failedScope, provider };
});

const activeProviderLabel = computed(() => PROVIDER_META[menuView.value.activeProvider].label);

const panelState = computed<'sets' | 'no-matches' | 'loading' | 'failed' | 'empty'>(() => {
  if (menuView.value.sets.length > 0) {
    return 'sets';
  }
  if (isSearching.value) {
    return 'no-matches';
  }
  if (menuView.value.activeProvider === 'EMOJI') {
    return props.state.emoji.length === 0 ? 'loading' : 'empty';
  }
  if (activeSlotStatus.value.failedScope !== null && !activeSlotStatus.value.loading) {
    return 'failed';
  }
  if (activeSlotStatus.value.loading) {
    return 'loading';
  }
  return 'empty';
});

const partialFailure = computed<{ provider: RemoteProvider; scope: 'CHANNEL' | 'GLOBAL' } | null>(
  () => {
    if (panelState.value !== 'sets' || isSearching.value) {
      return null;
    }
    const { provider, failedScope } = activeSlotStatus.value;
    if (provider !== null && failedScope !== null) {
      return { provider, scope: failedScope };
    }
    return null;
  },
);

function updatePosition(): void {
  const viewport = {
    width: typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720,
  };

  const el = menuEl.value;
  const rect = el?.getBoundingClientRect();
  const menuSize = {
    width: rect && rect.width > 0 ? rect.width : MENU_WIDTH,
    height: rect && rect.height > 0 ? rect.height : DEFAULT_MENU_HEIGHT,
  };

  if (props.anchorEl !== null) {
    const anchorRect = props.anchorEl.getBoundingClientRect();
    position.value = computeMenuPosition(anchorRect, menuSize, viewport);
    return;
  }

  position.value = {
    x: Math.max(8, viewport.width - menuSize.width - 8),
    y: Math.max(8, viewport.height - menuSize.height - 8),
  };
}

function handleSelectProvider(provider: ProviderId): void {
  selectedProvider.value = provider;
}

function handleCycleProvider(delta: -1 | 1): void {
  const list = menuView.value.visibleProviders;
  if (list.length <= 1) {
    return;
  }
  const currentIndex = list.indexOf(menuView.value.activeProvider);
  const start = currentIndex >= 0 ? currentIndex : 0;
  const nextIndex = (start + delta + list.length) % list.length;
  const nextProvider = list[nextIndex];
  if (nextProvider !== undefined) {
    selectedProvider.value = nextProvider;
  }
}

function handleMenuKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    if (query.value.length > 0) {
      query.value = '';
    } else {
      emit('close');
    }
    return;
  }

  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const target = event.target as HTMLElement | null;
    if (target?.tagName === 'TEXTAREA') {
      return;
    }
    event.preventDefault();
    handleCycleProvider(event.key === 'ArrowUp' ? -1 : 1);
  }
}

function handleJumpToSet(setId: string): void {
  activeSetId.value = setId;
  const container = scrollEl.value;
  if (container === null) {
    return;
  }
  const sections = container.querySelectorAll<HTMLElement>('[data-set-id]');
  for (const section of sections) {
    if (section.dataset.setId === setId) {
      scrollDeferring.value = true;
      if (scrollSettleTimer !== null) {
        clearTimeout(scrollSettleTimer);
      }
      scrollSettleTimer = setTimeout(() => {
        scrollSettleTimer = null;
        scrollDeferring.value = false;
        lastScrollTs = 0;
      }, SCROLL_SETTLE_MS);

      if (typeof section.scrollIntoView === 'function') {
        section.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } else {
        container.scrollTop = section.offsetTop;
      }
      return;
    }
  }
}

function updateActiveSetFromScroll(): void {
  props.tooltip.revalidate();
  const container = scrollEl.value;
  if (container === null) {
    return;
  }
  const sections = container.querySelectorAll<HTMLElement>('[data-set-id]');
  const scrollTop = container.scrollTop;
  let currentId: string | null = menuView.value.sets[0]?.id ?? null;
  for (const section of sections) {
    if (section.offsetTop <= scrollTop + 16) {
      currentId = section.dataset.setId ?? currentId;
    } else {
      break;
    }
  }
  activeSetId.value = currentId;
}

function handleScroll(): void {
  const container = scrollEl.value;
  if (container === null) {
    return;
  }

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const currentTop = container.scrollTop;
  const deltaY = Math.abs(currentTop - lastScrollTop);
  if (deltaY > 120) {
    scrollDeferring.value = true;
  } else if (lastScrollTs > 0) {
    const dt = Math.max(1, now - lastScrollTs);
    const speed = (deltaY / dt) * 1000;
    if (speed > FAST_SCROLL_PX_PER_SEC) {
      scrollDeferring.value = true;
    }
  }
  lastScrollTop = currentTop;
  lastScrollTs = now;

  if (scrollSettleTimer !== null) {
    clearTimeout(scrollSettleTimer);
  }
  scrollSettleTimer = setTimeout(() => {
    scrollSettleTimer = null;
    scrollDeferring.value = false;
    lastScrollTs = 0;
  }, SCROLL_SETTLE_MS);

  if (typeof requestAnimationFrame === 'function') {
    if (scrollRafId === null) {
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = null;
        updateActiveSetFromScroll();
      });
    }
  } else {
    updateActiveSetFromScroll();
  }
}

function handleRetry(provider: RemoteProvider, scope: 'GLOBAL' | 'CHANNEL'): void {
  emit('retry', provider, scope);
}

watch(
  () => [menuView.value.activeProvider, menuView.value.query] as const,
  () => {
    props.tooltip.hide();
    resetScrollTracking();
    if (scrollEl.value !== null) {
      scrollEl.value.scrollTop = 0;
    }
    activeSetId.value = menuView.value.sets[0]?.id ?? null;
  },
  { immediate: true },
);

watch(
  () => menuView.value.sets,
  (sets) => {
    if (sets.length === 0) {
      activeSetId.value = null;
    } else if (activeSetId.value === null || !sets.some((set) => set.id === activeSetId.value)) {
      activeSetId.value = sets[0]?.id ?? null;
    }
  },
);

watch(
  () => props.anchorEl,
  async () => {
    await nextTick();
    updatePosition();
  },
);

onMounted(async () => {
  await nextTick();
  updatePosition();
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', updatePosition);
  }
});

onBeforeUnmount(() => {
  clearSearchDebounce();
  resetScrollTracking();
  props.tooltip.hide();
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updatePosition);
  }
});

const menuStyle = computed(() => ({
  left: `${position.value.x}px`,
  top: `${position.value.y}px`,
}));
</script>

<template>
  <div
    ref="menuEl"
    class="stv-menu"
    role="dialog"
    aria-label="Emote picker"
    :style="menuStyle"
    @keydown="handleMenuKeydown"
  >
    <header class="stv-menu-header">
      <ProviderTabs
        :providers="menuView.visibleProviders"
        :active-provider="menuView.activeProvider"
        :gif-available="gifAvailable"
        @select="handleSelectProvider"
        @open-gifs="emit('open-gifs')"
      />
      <SearchBox
        v-model="query"
        @close="emit('close')"
        @cycle-provider="handleCycleProvider"
      />
    </header>

    <div class="stv-menu-body">
      <div
        ref="scrollEl"
        class="stv-menu-scroll"
        @scroll.passive="handleScroll"
      >
        <div v-if="partialFailure !== null" class="stv-inline-error" role="status">
          <span>Couldn't load {{ PROVIDER_META[partialFailure.provider].label }} {{ partialFailure.scope === 'CHANNEL' ? 'channel' : 'global' }} emotes.</span>
          <button
            type="button"
            class="stv-retry-btn"
            @click="handleRetry(partialFailure.provider, partialFailure.scope)"
          >
            Retry
          </button>
        </div>

        <template v-if="panelState === 'sets'">
          <EmoteSetSection
            v-for="(set, idx) in menuView.sets"
            :key="`${menuView.activeProvider}:${set.id}`"
            :set="set"
            :scroll-root="scrollEl"
            :initially-visible="idx === 0"
            :defer-load="scrollDeferring"
            :emoji-version="emojiVersion"
            :get-emoji-data-url="getEmojiDataUrl"
            :request-emoji-shard="requestEmojiShard"
            :tooltip="tooltip"
            @select="emit('select', $event)"
          />
        </template>

        <div v-else-if="panelState === 'no-matches'" class="stv-empty-state">
          <p class="stv-empty-text">No emotes match '{{ query.trim() }}'</p>
        </div>

        <div v-else-if="panelState === 'loading'" class="stv-empty-state">
          <p class="stv-empty-text">Loading {{ activeProviderLabel }} emotes...</p>
        </div>

        <div v-else-if="panelState === 'failed' && activeSlotStatus.provider !== null && activeSlotStatus.failedScope !== null" class="stv-empty-state">
          <p class="stv-empty-text">Couldn't load {{ activeProviderLabel }} emotes</p>
          <button
            type="button"
            class="stv-retry-btn"
            @click="handleRetry(activeSlotStatus.provider, activeSlotStatus.failedScope)"
          >
            Retry
          </button>
        </div>

        <div v-else class="stv-empty-state">
          <p class="stv-empty-text">
            {{
              menuView.activeProvider === 'TWITCH'
                ? 'No Twitch emotes available'
                : `This channel has no ${activeProviderLabel} emotes`
            }}
          </p>
        </div>
      </div>

      <SetSidebar
        :sets="menuView.sets"
        :active-set-id="activeSetId"
        @jump="handleJumpToSet"
      />
    </div>
  </div>
</template>
