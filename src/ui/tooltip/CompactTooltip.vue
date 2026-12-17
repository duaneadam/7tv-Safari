<script setup lang="ts">
import type { CompactTooltipContent } from '@/domain/tooltip';

defineProps<{
  content: CompactTooltipContent;
}>();
</script>

<template>
  <div class="stv-tooltip stv-tooltip--compact">
    <span class="stv-tooltip-compact-label">{{ content.label }}</span>
  </div>
</template>
