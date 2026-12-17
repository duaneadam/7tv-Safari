<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { EmoteImage } from '@/domain/emote';
import { baseImageUrl, bestPreviewUrl, buildSrcset } from '@/domain/srcset';

const PREVIEW_UPGRADE_DELAY_MS = 90;

const props = withDefaults(
  defineProps<{
    image: EmoteImage;
    alt: string;
    emojiVersion?: number;
    getEmojiDataUrl: (glyph: string) => string | null;
    requestEmojiShard: (shard: number) => void;
    previewMode?: boolean;
    fallbackText?: string;
    eager?: boolean;
  }>(),
  {
    emojiVersion: 0,
    previewMode: false,
    fallbackText: undefined,
    eager: false,
  },
);

const previewUpgraded = ref(false);
let upgradeTimer: ReturnType<typeof setTimeout> | null = null;

function clearUpgradeTimer(): void {
  if (upgradeTimer !== null) {
    clearTimeout(upgradeTimer);
    upgradeTimer = null;
  }
}

function glyphToUnicode(glyph: string): string {
  const parts = glyph.split('-');
  const codePoints: number[] = [];
  for (const part of parts) {
    const cp = Number.parseInt(part, 16);
    if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) {
      return '';
    }
    codePoints.push(cp);
  }
  try {
    return String.fromCodePoint(...codePoints);
  } catch {
    return '';
  }
}

watch(
  () => [props.image, props.previewMode] as const,
  ([image, previewMode]) => {
    clearUpgradeTimer();
    previewUpgraded.value = false;

    if (image.kind === 'sprite') {
      props.requestEmojiShard(image.shard);
      return;
    }

    if (previewMode) {
      const baseUrl = baseImageUrl(image.sources);
      const bestUrl = bestPreviewUrl(image.sources);
      if (bestUrl !== '' && bestUrl !== baseUrl) {
        upgradeTimer = setTimeout(() => {
          upgradeTimer = null;
          previewUpgraded.value = true;
        }, PREVIEW_UPGRADE_DELAY_MS);
      }
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  clearUpgradeTimer();
});

const rasterSrc = computed(() => {
  if (props.image.kind !== 'raster') {
    return '';
  }
  if (props.previewMode) {
    return previewUpgraded.value
      ? bestPreviewUrl(props.image.sources)
      : baseImageUrl(props.image.sources);
  }
  return baseImageUrl(props.image.sources);
});

const rasterSrcset = computed(() => {
  if (props.image.kind !== 'raster' || props.previewMode) {
    return undefined;
  }
  const value = buildSrcset(props.image.sources);
  return value.length > 0 ? value : undefined;
});

const emojiDataUrl = computed(() => {
  void props.emojiVersion;
  if (props.image.kind !== 'sprite') {
    return null;
  }
  return props.getEmojiDataUrl(props.image.glyph);
});

const emojiFallback = computed(() => {
  if (props.image.kind !== 'sprite') {
    return '';
  }
  if (props.fallbackText !== undefined && props.fallbackText.length > 0) {
    return props.fallbackText;
  }
  return glyphToUnicode(props.image.glyph) || props.alt;
});
</script>

<template>
  <img
    v-if="image.kind === 'raster'"
    class="stv-emote-img"
    :src="rasterSrc"
    :srcset="rasterSrcset"
    :alt="alt"
    :width="image.width ?? undefined"
    :height="image.height ?? undefined"
    :loading="eager || previewMode ? 'eager' : 'lazy'"
    decoding="async"
    draggable="false"
  />
  <img
    v-else-if="emojiDataUrl !== null"
    class="stv-emote-img stv-emoji-img"
    :src="emojiDataUrl"
    :alt="alt"
    decoding="async"
    draggable="false"
  />
  <span
    v-else
    class="stv-emoji-fallback"
    role="img"
    :aria-label="alt"
  >
    {{ emojiFallback }}
  </span>
</template>
