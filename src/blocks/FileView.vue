<script setup lang="ts">
import { computed, ref } from 'vue'
import { useBlock } from './BlockView'
import { IconDownload, IconFile } from '../components/icons'
import { useLabels } from '../components/context'

const block = useBlock()
const labels = useLabels()
const download = ref<HTMLAnchorElement | null>(null)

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
  <div class="votion-file" @dblclick="download?.click()">
    <IconFile class="votion-file__icon" :size="18" />
    <span class="votion-file__name">{{ block.attrs.value.name }}</span>
    <span v-if="size" class="votion-file__size">{{ size }}</span>
    <a
      v-if="block.attrs.value.src"
      ref="download"
      class="votion-file__download"
      :href="block.attrs.value.src"
      :download="block.attrs.value.name || ''"
      target="_blank"
      rel="noopener noreferrer"
      draggable="false"
      :aria-label="labels.downloadFile"
      :title="labels.downloadFile"
    >
      <IconDownload :size="16" />
    </a>
  </div>
</template>
