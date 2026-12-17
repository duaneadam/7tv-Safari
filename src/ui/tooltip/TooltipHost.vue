<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import CompactTooltip from './CompactTooltip.vue';
import DetailedTooltip from './DetailedTooltip.vue';
import type { TooltipController } from './controller';
import { computeTooltipPosition, type TooltipPosition } from './place';

const props = withDefaults(
  defineProps<{
    controller: TooltipController;
    getEmojiDataUrl: (glyph: string) => string | null;
    requestEmojiShard: (shard: number) => void;
    emojiVersion?: number;
  }>(),
  {
    emojiVersion: 0,
  },
);

const hostEl = ref<HTMLElement | null>(null);
const position = ref<TooltipPosition>({ x: -9999, y: -9999, placement: 'top' });

const visibleState = computed(() => {
  const current = props.controller.state.value;
  return current.phase === 'visible' ? current : null;
});

function updatePosition(): void {
  const current = visibleState.value;
  const el = hostEl.value;
  if (current === null || el === null) {
    return;
  }

  const anchorRect = current.anchor.getBoundingClientRect();
  const tipRect = el.getBoundingClientRect();
  const tipSize = {
    width: tipRect.width || el.offsetWidth || 0,
    height: tipRect.height || el.offsetHeight || 0,
  };
  const viewport = {
    width: typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720,
  };

  position.value = computeTooltipPosition(anchorRect, tipSize, viewport);
}

watch(
  () => [props.controller.state.value, props.emojiVersion] as const,
  async () => {
    if (visibleState.value === null) {
      return;
    }
    await nextTick();
    updatePosition();
  },
  { immediate: true },
);

const hostStyle = computed(() => ({
  left: `${position.value.x}px`,
  top: `${position.value.y}px`,
}));
</script>

<template>
  <div
    v-if="visibleState !== null"
    ref="hostEl"
    class="stv-tooltip-host"
    role="tooltip"
    :data-placement="position.placement"
    :style="hostStyle"
    @load.capture="updatePosition"
  >
    <CompactTooltip
      v-if="visibleState.content.kind === 'compact'"
      :content="visibleState.content"
    />
    <DetailedTooltip
      v-else
      :content="visibleState.content"
      :emoji-version="emojiVersion"
      :get-emoji-data-url="getEmojiDataUrl"
      :request-emoji-shard="requestEmojiShard"
    />
  </div>
</template>
