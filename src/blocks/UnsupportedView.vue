<script setup lang="ts">
import { useBlock } from './BlockView'
import { IconWarning } from '../components/icons'
import { useLabels } from '../components/context'

const block = useBlock()
const labels = useLabels()
</script>

<template>
  <span class="votion-unsupported" :title="String(block.attrs.value.originalType)">
    <IconWarning :size="14" />
    <span>{{ labels.blockUnsupported }}: {{ block.attrs.value.originalType }}</span>
  </span>
</template>
