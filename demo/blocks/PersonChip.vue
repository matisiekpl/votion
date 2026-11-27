<script setup lang="ts">
import { computed } from 'vue'
import { useBlock } from '../../src'

const block = useBlock()
const initial = computed(() => String(block.attrs.value.name ?? '?').charAt(0))
</script>

<template>
  <span class="demo-person" :data-status="block.attrs.value.status">
    <button type="button" class="demo-person__chip" data-testid="person" :aria-expanded="block.popover.isOpen.value" @click="block.popover.toggle()">
      <span class="demo-person__avatar">{{ initial }}</span>{{ block.attrs.value.name }}
    </button>
  </span>
</template>
