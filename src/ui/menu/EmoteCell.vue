<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { Emote } from '@/domain/emote';
import { determineAspectBucket } from '@/domain/srcset';
import { compactTooltip } from '@/domain/tooltip';
import EmoteImage from '@/ui/EmoteImage.vue';
import type { TooltipController } from '@/ui/tooltip/controller';

const props = withDefaults(
  defineProps<{
    emote: Emote;
    visible?: boolean;
    emojiVersion?: number;
    getEmojiDataUrl: (glyph: string) => string | null;
    requestEmojiShard: (shard: number) => void;
    tooltip: TooltipController;
  }>(),
  {
    visible: true,
    emojiVersion: 0,
  },
);

const emit = defineEmits<{
  select: [emote: Emote];
}>();

const buttonEl = ref<HTMLButtonElement | null>(null);
const isHovered = ref(false);

const aspectBucket = computed(() => {
  if (props.emote.image.kind === 'sprite') {
    return 1;
  }
  return determineAspectBucket(props.emote.image.width, props.emote.image.height);
});

function showCompact(): void {
  isHovered.value = true;
  const el = buttonEl.value;
  if (el === null) {
    return;
  }
  props.tooltip.enter(el, compactTooltip(props.emote));
}

function hideCompact(): void {
  isHovered.value = false;
  const el = buttonEl.value;
  if (el === null) {
    return;
  }
  props.tooltip.leave(el);
}

onBeforeUnmount(() => {
  hideCompact();
});
</script>

<template>
  <button
    ref="buttonEl"
    type="button"
    class="stv-cell"
    :class="[`stv-cell--bucket-${aspectBucket}`, { 'stv-cell--zw': emote.zeroWidth }]"
    :aria-label="emote.name"
    :data-emote-key="emote.key"
    @click="emit('select', emote)"
    @pointerenter="showCompact"
    @mouseenter="showCompact"
    @pointerleave="hideCompact"
    @mouseleave="hideCompact"
    @focus="showCompact"
    @blur="hideCompact"
  >
    <EmoteImage
      v-if="visible"
      :image="emote.image"
      :alt="emote.name"
      :thumbnail="true"
      :animate="isHovered"
      :fallback-text="emote.insertText"
      :emoji-version="emojiVersion"
      :get-emoji-data-url="getEmojiDataUrl"
      :request-emoji-shard="requestEmojiShard"
    />
    <span v-else class="stv-cell-placeholder" aria-hidden="true" />
  </button>
</template>
