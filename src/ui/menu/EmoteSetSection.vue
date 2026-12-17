<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Emote, EmoteSet } from '@/domain/emote';
import ProviderIcon from '@/ui/ProviderIcon.vue';
import type { TooltipController } from '@/ui/tooltip/controller';
import EmoteCell from './EmoteCell.vue';

const CHUNK_SIZE = 24;
const CHUNK_DWELL_MS = 60;

const props = withDefaults(
  defineProps<{
    set: EmoteSet;
    scrollRoot?: HTMLElement | null;
    initiallyVisible?: boolean;
    deferLoad?: boolean;
    emojiVersion?: number;
    getEmojiDataUrl: (glyph: string) => string | null;
    requestEmojiShard: (shard: number) => void;
    tooltip: TooltipController;
  }>(),
  {
    scrollRoot: null,
    initiallyVisible: true,
    deferLoad: false,
    emojiVersion: 0,
  },
);

const emit = defineEmits<{
  select: [emote: Emote];
}>();

const collapsed = ref(false);
const visibleChunks = ref<ReadonlySet<number>>(new Set());
const chunkElements = new Map<number, HTMLElement>();
const intersectingChunks = new Set<number>();
const pendingTimers = new Map<number, ReturnType<typeof setTimeout>>();
let observer: IntersectionObserver | null = null;
let unmounted = false;

const chunks = computed(() => {
  const list: { index: number; emotes: readonly Emote[] }[] = [];
  const total = props.set.emotes.length;
  for (let start = 0, idx = 0; start < total; start += CHUNK_SIZE, idx += 1) {
    list.push({
      index: idx,
      emotes: props.set.emotes.slice(start, start + CHUNK_SIZE),
    });
  }
  return list;
});

function hasIntersectionObserver(): boolean {
  return typeof IntersectionObserver !== 'undefined';
}

function clearPendingTimer(index: number): void {
  const timer = pendingTimers.get(index);
  if (timer !== undefined) {
    clearTimeout(timer);
    pendingTimers.delete(index);
  }
}

function clearAllPendingTimers(): void {
  for (const timer of pendingTimers.values()) {
    clearTimeout(timer);
  }
  pendingTimers.clear();
}

function mountChunkNow(index: number): void {
  if (collapsed.value || visibleChunks.value.has(index)) {
    return;
  }
  const next = new Set(visibleChunks.value);
  next.add(index);
  visibleChunks.value = next;
}

function scheduleChunkMount(index: number): void {
  if (collapsed.value || visibleChunks.value.has(index) || props.deferLoad) {
    return;
  }
  if (pendingTimers.has(index)) {
    return;
  }
  const timer = setTimeout(() => {
    pendingTimers.delete(index);
    if (!collapsed.value && !props.deferLoad && intersectingChunks.has(index)) {
      mountChunkNow(index);
    }
  }, CHUNK_DWELL_MS);
  pendingTimers.set(index, timer);
}

function flushIntersectingChunks(): void {
  if (collapsed.value || props.deferLoad || intersectingChunks.size === 0) {
    return;
  }
  clearAllPendingTimers();
  let changed = false;
  const next = new Set(visibleChunks.value);
  for (const index of intersectingChunks) {
    if (!next.has(index)) {
      next.add(index);
      changed = true;
    }
  }
  if (changed) {
    visibleChunks.value = next;
  }
}

function initVisibleChunks(): void {
  clearAllPendingTimers();
  intersectingChunks.clear();
  const next = new Set<number>();
  if (!hasIntersectionObserver()) {
    for (let i = 0; i < chunks.value.length; i += 1) {
      next.add(i);
    }
  } else if (props.initiallyVisible && chunks.value.length > 0) {
    next.add(0);
    intersectingChunks.add(0);
  }
  visibleChunks.value = next;
}

function disconnectObserver(): void {
  clearAllPendingTimers();
  if (observer !== null) {
    observer.disconnect();
    observer = null;
  }
}

function setupObserver(): void {
  disconnectObserver();
  if (unmounted) {
    return;
  }
  if (collapsed.value) {
    intersectingChunks.clear();
    if (visibleChunks.value.size > 0) {
      visibleChunks.value = new Set();
    }
    return;
  }
  if (!hasIntersectionObserver()) {
    return;
  }

  observer = new IntersectionObserver(
    (entries) => {
      let removed = false;
      let next: Set<number> | null = null;

      for (const entry of entries) {
        const rawIndex = (entry.target as HTMLElement).dataset.chunkIndex;
        const index = rawIndex !== undefined ? Number.parseInt(rawIndex, 10) : Number.NaN;
        if (!Number.isFinite(index)) {
          continue;
        }

        if (entry.isIntersecting) {
          intersectingChunks.add(index);
          scheduleChunkMount(index);
        } else {
          // Immediately unload offscreen chunks so Safari frees decoded WebP/SVG memory
          intersectingChunks.delete(index);
          clearPendingTimer(index);
          if (visibleChunks.value.has(index)) {
            if (next === null) {
              next = new Set(visibleChunks.value);
            }
            next.delete(index);
            removed = true;
          }
        }
      }

      if (removed && next !== null) {
        visibleChunks.value = next;
      }
    },
    {
      root: props.scrollRoot ?? null,
      rootMargin: '40px 0px',
    },
  );

  for (const el of chunkElements.values()) {
    observer.observe(el);
  }
}

function setChunkRef(index: number, el: unknown): void {
  const prev = chunkElements.get(index);
  if (prev && observer) {
    observer.unobserve(prev);
  }
  if (el instanceof HTMLElement) {
    chunkElements.set(index, el);
    if (observer) {
      observer.observe(el);
    }
  } else {
    chunkElements.delete(index);
    intersectingChunks.delete(index);
    clearPendingTimer(index);
  }
}

function isChunkVisible(index: number): boolean {
  return visibleChunks.value.has(index);
}

function toggleCollapsed(): void {
  collapsed.value = !collapsed.value;
}

watch(
  () => props.deferLoad,
  (deferred) => {
    if (deferred) {
      clearAllPendingTimers();
    } else {
      flushIntersectingChunks();
    }
  },
);

watch(
  () => [props.set.id, props.set.emotes.length] as const,
  async () => {
    initVisibleChunks();
    await nextTick();
    setupObserver();
  },
  { immediate: true },
);

watch(
  () => [props.scrollRoot, collapsed.value] as const,
  async () => {
    await nextTick();
    setupObserver();
  },
);

onMounted(() => {
  setupObserver();
});

onBeforeUnmount(() => {
  unmounted = true;
  disconnectObserver();
  intersectingChunks.clear();
  chunkElements.clear();
});
</script>

<template>
  <section class="stv-set-section" :data-set-id="set.id">
    <div class="stv-set-header">
      <img
        v-if="set.iconUrl"
        class="stv-set-icon-img"
        :src="set.iconUrl"
        alt=""
        width="16"
        height="16"
        loading="lazy"
        decoding="async"
      />
      <ProviderIcon v-else class="stv-set-icon-svg" :provider="set.provider" />

      <span class="stv-set-name">{{ set.name }}</span>

      <button
        type="button"
        class="stv-set-collapse-btn"
        :class="{ 'stv-set-collapse-btn--collapsed': collapsed }"
        :aria-expanded="!collapsed"
        :aria-label="collapsed ? `Expand ${set.name}` : `Collapse ${set.name}`"
        @click="toggleCollapsed"
      >
        <svg
          width="9"
          height="6"
          viewBox="0 0 9 6"
          fill="currentColor"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M0.221974 4.46565L3.93498 0.251908C4.0157 0.160305 4.10314 0.0955723 4.19731 0.0577097C4.29148 0.0192364 4.39238 5.49454e-08 4.5 5.3662e-08C4.60762 5.23786e-08 4.70852 0.0192364 4.80269 0.0577097C4.89686 0.0955723 4.9843 0.160305 5.06502 0.251908L8.77803 4.46565C8.92601 4.63359 9 4.84733 9 5.10687C9 5.36641 8.92601 5.58015 8.77803 5.74809C8.63005 5.91603 8.4417 6 8.213 6C7.98431 6 7.79596 5.91603 7.64798 5.74809L4.5 2.17557L1.35202 5.74809C1.20404 5.91603 1.0157 6 0.786996 6C0.558296 6 0.369956 5.91603 0.221974 5.74809C0.0739918 5.58015 6.39938e-08 5.36641 6.08988e-08 5.10687C5.78038e-08 4.84733 0.0739918 4.63359 0.221974 4.46565Z"
          />
        </svg>
      </button>
    </div>

    <div v-if="!collapsed" class="stv-set-body">
      <div
        v-for="chunk in chunks"
        :key="chunk.index"
        :ref="(el) => setChunkRef(chunk.index, el)"
        class="stv-grid-chunk"
        :data-chunk-index="chunk.index"
      >
        <EmoteCell
          v-for="emote in chunk.emotes"
          :key="emote.key"
          :emote="emote"
          :visible="isChunkVisible(chunk.index)"
          :emoji-version="emojiVersion"
          :get-emoji-data-url="getEmojiDataUrl"
          :request-emoji-shard="requestEmojiShard"
          :tooltip="tooltip"
          @select="emit('select', $event)"
        />
      </div>
    </div>
  </section>
</template>
