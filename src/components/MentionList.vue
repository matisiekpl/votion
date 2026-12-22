<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { MentionItem } from '../extensions/mention'
import { useLabels } from './context'

const props = defineProps<{
  items: MentionItem[]
  query: string
  loading?: boolean
  emptyText?: (query: string) => string
  command: (item: MentionItem) => void
}>()

const labels = useLabels()
const selectedIndex = ref(0)
const listElement = ref<HTMLElement | null>(null)

const groups = computed(() => {
  const result: { name: string; items: MentionItem[] }[] = []
  for (const item of props.items) {
    const name = item.group ?? ''
    let group = result.find((existing) => existing.name === name)
    if (!group) {
      group = { name, items: [] }
      result.push(group)
    }
    group.items.push(item)
  }
  return result
})

const flatItems = computed(() => groups.value.flatMap((group) => group.items))

watch(
  () => props.items,
  () => {
    selectedIndex.value = 0
  },
)

function initials(label: string): string {
  return label
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function move(step: number) {
  const count = flatItems.value.length
  selectedIndex.value = (selectedIndex.value + step + count) % count
  nextTick(() => listElement.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }))
}

function onKeyDown(event: KeyboardEvent): boolean {
  if (flatItems.value.length === 0) {
    return false
  }
  if (event.key === 'ArrowDown') {
    move(1)
    return true
  }
  if (event.key === 'ArrowUp') {
    move(-1)
    return true
  }
  if (event.key === 'Enter' || event.key === 'Tab') {
    const item = flatItems.value[selectedIndex.value]
    if (item) {
      props.command(item)
    }
    return true
  }
  return false
}

defineExpose({ onKeyDown })
</script>

<template>
  <div ref="listElement" class="votion-menu votion-mention" role="listbox">
    <div v-if="loading && !flatItems.length" class="votion-menu__empty">…</div>
    <template v-else-if="flatItems.length">
      <div v-for="group in groups" :key="group.name" class="votion-menu__group" role="group" :aria-label="group.name || undefined">
        <div v-if="group.name" class="votion-menu__group-title">{{ group.name }}</div>
        <button
          v-for="item in group.items"
          :key="item.id"
          type="button"
          role="option"
          class="votion-menu__item votion-mention__item"
          :class="{ 'votion-menu__item--selected': flatItems.indexOf(item) === selectedIndex }"
          :aria-selected="flatItems.indexOf(item) === selectedIndex"
          :title="item.description"
          @mousedown.prevent
          @mousemove="selectedIndex = flatItems.indexOf(item)"
          @click="command(item)"
        >
          <span v-if="item.icon" class="votion-mention__icon"><component :is="item.icon" :size="18" /></span>
          <img v-else-if="item.avatar" class="votion-mention__avatar" :src="item.avatar" alt="" />
          <span v-else class="votion-mention__avatar votion-mention__avatar--initials">{{ initials(item.label) }}</span>
          <span class="votion-mention__label">{{ item.label }}</span>
          <span v-if="item.detail" class="votion-mention__detail">— {{ item.detail }}</span>
        </button>
      </div>
    </template>
    <div v-else class="votion-menu__empty">{{ emptyText?.(query) ?? labels.slashEmpty }}</div>
  </div>
</template>
