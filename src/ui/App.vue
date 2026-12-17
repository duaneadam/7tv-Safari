<script setup lang="ts">
import { watch } from 'vue';
import type { UiBridgeProps } from './mount';
import EmoteMenu from './menu/EmoteMenu.vue';
import TooltipHost from './tooltip/TooltipHost.vue';

const props = defineProps<{
  bridge: UiBridgeProps;
}>();

watch(
  () => props.bridge.open.value,
  (isOpen) => {
    if (!isOpen) {
      props.bridge.tooltip.hide();
    }
  },
);
</script>

<template>
  <div class="stv-ui-shell">
    <EmoteMenu
      v-if="bridge.open.value"
      :anchor-el="bridge.anchorEl.value"
      :gif-available="bridge.gifAvailable.value"
      :search-index="bridge.searchIndex.value"
      :state="bridge.state.value"
      :tooltip="bridge.tooltip"
      :emoji-version="bridge.emojiVersion.value"
      :get-emoji-data-url="bridge.getEmojiDataUrl"
      :request-emoji-shard="bridge.requestEmojiShard"
      @select="bridge.onSelectEmote"
      @open-gifs="bridge.onOpenGifs"
      @close="bridge.onClose"
      @retry="bridge.onRetry"
    />

    <div
      v-if="bridge.insertError.value"
      class="stv-error-toast"
      role="alert"
    >
      {{ bridge.insertError.value }}
    </div>

    <TooltipHost
      :controller="bridge.tooltip"
      :emoji-version="bridge.emojiVersion.value"
      :get-emoji-data-url="bridge.getEmojiDataUrl"
      :request-emoji-shard="bridge.requestEmojiShard"
    />
  </div>
</template>
