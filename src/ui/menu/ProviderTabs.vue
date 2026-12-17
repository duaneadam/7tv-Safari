<script setup lang="ts">
import type { ProviderId } from '@/domain/emote';
import { PROVIDER_META } from '@/domain/providers';
import ProviderIcon from '@/ui/ProviderIcon.vue';

defineProps<{
  providers: readonly ProviderId[];
  activeProvider: ProviderId;
  gifAvailable: boolean;
}>();

const emit = defineEmits<{
  select: [provider: ProviderId];
  'open-gifs': [];
}>();
</script>

<template>
  <div class="stv-provider-bar">
    <div class="stv-provider-tabs" role="tablist" aria-label="Emote providers">
      <button
        v-for="provider in providers"
        :key="provider"
        type="button"
        role="tab"
        class="stv-provider-tab"
        :data-provider="provider"
        :data-selected="provider === activeProvider ? 'true' : 'false'"
        :aria-selected="provider === activeProvider"
        :aria-label="PROVIDER_META[provider].label"
        @click="emit('select', provider)"
      >
        <ProviderIcon :provider="provider" />
        <span v-if="provider === activeProvider" class="stv-provider-tab-label">
          {{ PROVIDER_META[provider].label.toUpperCase() }}
        </span>
      </button>
    </div>

    <button
      v-if="gifAvailable"
      type="button"
      class="stv-gifs-pill"
      aria-label="Open Twitch GIFs"
      @click="emit('open-gifs')"
    >
      GIFs
    </button>
  </div>
</template>
