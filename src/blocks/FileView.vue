<script setup lang="ts">
import { computed } from 'vue'
import { useBlock } from './BlockView'
import { IconFile } from '../components/icons'

const block = useBlock()

const size = computed(() => {
  const bytes = Number(block.attrs.value.size ?? 0)
  if (!bytes) {
    return ''
  }
  const units = ['B', 'KB', 'MB', 'GB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`
})
</script>

<template>
  <a
    class="votion-file"
    :href="block.attrs.value.src ?? undefined"
    target="_blank"
    rel="noopener noreferrer"
    draggable="false"
  >
    <IconFile class="votion-file__icon" :size="18" />
    <span class="votion-file__name">{{ block.attrs.value.name }}</span>
    <span v-if="size" class="votion-file__size">{{ size }}</span>
  </a>
</template>
