<script setup lang="ts">
import type { EmoteSet } from '@/domain/emote';
import ProviderIcon from '@/ui/ProviderIcon.vue';

withDefaults(
  defineProps<{
    sets: readonly EmoteSet[];
    activeSetId?: string | null;
  }>(),
  {
    activeSetId: null,
  },
);

const emit = defineEmits<{
  jump: [setId: string];
}>();

function setInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : '#';
}
</script>

<template>
  <nav class="stv-set-sidebar" aria-label="Emote sets">
    <button
      v-for="set in sets"
      :key="set.id"
      type="button"
      class="stv-rail-item"
      :class="{ 'stv-rail-item--active': set.id === activeSetId }"
      :aria-label="`Jump to ${set.name}`"
      :title="set.name"
      :data-set-id="set.id"
      @click="emit('jump', set.id)"
    >
      <img
        v-if="set.iconUrl"
        class="stv-rail-icon-img"
        :src="set.iconUrl"
        alt=""
        width="18"
        height="18"
        loading="lazy"
        decoding="async"
      />
      <span v-else-if="set.provider === 'EMOJI'" class="stv-rail-initial" aria-hidden="true">
        {{ setInitial(set.name) }}
      </span>
      <ProviderIcon v-else class="stv-rail-icon-svg" :provider="set.provider" />
    </button>
  </nav>
</template>
