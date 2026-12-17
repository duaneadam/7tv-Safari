<script setup lang="ts">
import { computed, type CSSProperties } from 'vue';
import { PROVIDER_META } from '@/domain/providers';
import type { DetailedTooltipContent } from '@/domain/tooltip';
import EmoteImage from '@/ui/EmoteImage.vue';
import ProviderIcon from '@/ui/ProviderIcon.vue';

const MAX_RASTER_WIDTH = 280;
const MAX_RASTER_HEIGHT = 112;
const EMOJI_PREVIEW_SIZE = 64;

const props = withDefaults(
  defineProps<{
    content: DetailedTooltipContent;
    getEmojiDataUrl: (glyph: string) => string | null;
    requestEmojiShard: (shard: number) => void;
    emojiVersion?: number;
  }>(),
  {
    emojiVersion: 0,
  },
);

const providerLabel = computed(() => PROVIDER_META[props.content.provider].label);

const scopeLabel = computed(() =>
  props.content.scope === 'GLOBAL' ? 'Global Emote' : 'Channel Emote',
);

const previewBoxStyle = computed<CSSProperties>(() => {
  const image = props.content.image;
  if (image.kind === 'sprite') {
    return {
      width: `${EMOJI_PREVIEW_SIZE}px`,
      height: `${EMOJI_PREVIEW_SIZE}px`,
    };
  }

  if (image.width !== null && image.height !== null && image.width > 0 && image.height > 0) {
    const rawW = image.width * 3;
    const rawH = image.height * 3;
    const scale = Math.min(1, MAX_RASTER_WIDTH / rawW, MAX_RASTER_HEIGHT / rawH);
    const width = Math.max(1, Math.round(rawW * scale));
    const height = Math.max(1, Math.round(rawH * scale));
    return {
      width: `${width}px`,
      height: `${height}px`,
    };
  }

  return {
    maxWidth: `${MAX_RASTER_WIDTH}px`,
    maxHeight: `${MAX_RASTER_HEIGHT}px`,
  };
});

const authorNameStyle = computed<CSSProperties | undefined>(() => {
  const color = props.content.author?.color;
  return color ? { color } : undefined;
});
</script>

<template>
  <div class="stv-tooltip stv-tooltip--detailed">
    <div
      class="stv-tooltip-preview"
      :class="{ 'stv-tooltip-preview--emoji': content.image.kind === 'sprite' }"
      :style="previewBoxStyle"
    >
      <EmoteImage
        :image="content.image"
        :alt="content.label"
        :emoji-version="emojiVersion"
        :get-emoji-data-url="getEmojiDataUrl"
        :request-emoji-shard="requestEmojiShard"
        :preview-mode="true"
        :eager="true"
      />
    </div>

    <div class="stv-tooltip-header">
      <strong class="stv-tooltip-title">{{ content.label }}</strong>
      <span class="stv-tooltip-provider">
        <ProviderIcon :provider="content.provider" />
        <span class="stv-tooltip-provider-label">{{ providerLabel }}</span>
      </span>
    </div>

    <div v-if="content.aka" class="stv-tooltip-aka">
      aka {{ content.aka }}
    </div>

    <div v-if="content.author" class="stv-tooltip-author">
      by <span class="stv-tooltip-author-name" :style="authorNameStyle">{{ content.author.displayName }}</span>
    </div>

    <div
      class="stv-tooltip-scope"
      :class="content.scope === 'GLOBAL' ? 'stv-tooltip-scope--global' : 'stv-tooltip-scope--channel'"
    >
      {{ scopeLabel }}
    </div>

    <template v-if="content.overlays.length > 0">
      <div class="stv-tooltip-divider" role="separator" />
      <ul class="stv-tooltip-overlays">
        <li
          v-for="(overlay, idx) in content.overlays"
          :key="`${overlay.label}-${idx}`"
          class="stv-tooltip-overlay-item"
        >
          <span class="stv-tooltip-overlay-thumb">
            <EmoteImage
              :image="overlay.image"
              :alt="overlay.label"
              :emoji-version="emojiVersion"
              :get-emoji-data-url="getEmojiDataUrl"
              :request-emoji-shard="requestEmojiShard"
              :preview-mode="false"
              :eager="true"
            />
          </span>
          <span class="stv-tooltip-overlay-name">{{ overlay.label }}</span>
        </li>
      </ul>
    </template>
  </div>
</template>
