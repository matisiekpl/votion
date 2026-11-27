<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Editor } from '@tiptap/core'
import { exitSuggestion } from '@tiptap/suggestion'
import type { CommandItem } from '../types'
import { groupCommands } from '../commands/registry'
import { slashPluginKey } from '../floating/keys'
import { useLabels } from './context'

const props = defineProps<{
  editor: Editor
  items: CommandItem[]
  query: string
  loading?: boolean
  command: (item: CommandItem) => void
}>()

const labels = useLabels()
const selectedIndex = ref(0)
const listElement = ref<HTMLElement | null>(null)
const menuId = `votion-slash-${Math.random().toString(36).slice(2, 8)}`

const groups = computed(() => (props.query ? [{ name: '', items: props.items }] : groupCommands(props.items)))
const flatItems = computed(() => groups.value.flatMap((group) => group.items))

watch(
  () => props.items,
  () => {
    selectedIndex.value = 0
  },
)

function isDisabled(item: CommandItem): boolean {
  return item.disabled?.(props.editor) ?? false
}

function select(index: number) {
  const item = flatItems.value[index]
  if (item && !isDisabled(item)) {
    props.command(item)
  }
}

function highlight(index: number, scroll: boolean) {
  selectedIndex.value = index
  nextTick(() => {
    if (scroll) {
      listElement.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
    }
  })
}

function move(step: number) {
  const count = flatItems.value.length
  if (count === 0) {
    return
  }
  highlight((selectedIndex.value + step + count) % count, true)
}

function close() {
  exitSuggestion(props.editor.view, slashPluginKey)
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
    select(selectedIndex.value)
    return true
  }
  return false
}

function indexOf(item: CommandItem): number {
  return flatItems.value.indexOf(item)
}

defineExpose({ onKeyDown })
</script>

<template>
  <div class="votion-slash-container">
    <div class="votion-menu votion-slash">
      <div :id="menuId" ref="listElement" class="votion-slash__list" role="listbox" :aria-label="labels.turnInto">
        <template v-if="flatItems.length">
          <div v-for="group in groups" :key="group.name" class="votion-menu__group" role="group" :aria-label="group.name || undefined">
            <div v-if="group.name" class="votion-menu__group-title">{{ group.name }}</div>
            <button
              v-for="item in group.items"
              :id="`${menuId}-${item.id}`"
              :key="item.id"
              type="button"
              role="option"
              class="votion-menu__item votion-slash__item"
              :class="{ 'votion-menu__item--selected': indexOf(item) === selectedIndex }"
              :aria-selected="indexOf(item) === selectedIndex"
              :title="item.description"
              :aria-disabled="isDisabled(item)"
              :data-command="item.id"
              @mousedown.prevent
              @mousemove="indexOf(item) !== selectedIndex && highlight(indexOf(item), false)"
              @click="select(indexOf(item))"
            >
              <span class="votion-slash__icon">
                <component :is="item.icon" v-if="item.icon" :size="20" />
              </span>
              <span class="votion-slash__title">{{ item.title }}</span>
              <span v-if="item.tag" class="votion-slash__tag">· {{ item.tag }}</span>
              <span v-if="item.badge" class="votion-slash__badge">{{ item.badge }}</span>
              <span v-if="item.shortcut" class="votion-slash__shortcut">{{ item.shortcut }}</span>
            </button>
          </div>
        </template>
        <div v-else class="votion-menu__empty">{{ labels.slashEmpty }}</div>
      </div>
      <button type="button" class="votion-slash__footer" @mousedown.prevent @click="close">
        <span>{{ labels.closeMenu }}</span>
        <span class="votion-slash__shortcut">esc</span>
      </button>
    </div>
  </div>
</template>
