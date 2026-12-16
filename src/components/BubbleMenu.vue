<script setup lang="ts">
import type { Editor } from '@tiptap/core'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import { NodeSelection, PluginKey } from '@tiptap/pm/state'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { CommandItem } from '../types'
import type { ColorToken } from '../colors'
import { getUi } from '../extensions/ui'
import { useLabels, useVotionContext } from './context'
import { IconBold, IconChevronDown, IconCode, IconItalic, IconLink, IconStrike, IconUnderline } from './icons'
import LinkPopover from './LinkPopover.vue'
import ColorPicker from './ColorPicker.vue'

const props = defineProps<{
  editor: Editor
  commands: CommandItem[]
  textColors: ColorToken[]
  highlightColors: ColorToken[]
}>()

const labels = useLabels()
const context = useVotionContext()
const openPanel = ref<'turnInto' | 'link' | 'color' | null>(null)
const revision = shallowRef(0)
const pluginKey = new PluginKey('votionBubbleMenu')
let visible = false
const floatingOptions = {
  placement: 'top-start' as const,
  offset: 8,
  flip: true,
  shift: { padding: 8 },
  onShow: () => {
    visible = true
  },
  onHide: () => {
    visible = false
  },
}

const turnIntoItems = computed(() => props.commands.filter((item) => item.turnInto))

const activeTitle = computed(() => {
  void revision.value
  const active = turnIntoItems.value.filter((item) => item.id !== 'text' && item.isActive?.(props.editor))
  if (active.length === 0) {
    return labels.blockText
  }
  return active.length === 1 ? active[0]!.title : labels.multiple
})

const marks = [
  { name: 'bold', icon: IconBold, label: () => labels.bold, toggle: () => props.editor.chain().focus().toggleBold().run() },
  { name: 'italic', icon: IconItalic, label: () => labels.italic, toggle: () => props.editor.chain().focus().toggleItalic().run() },
  { name: 'underline', icon: IconUnderline, label: () => labels.underline, toggle: () => props.editor.chain().focus().toggleUnderline().run() },
  { name: 'strike', icon: IconStrike, label: () => labels.strike, toggle: () => props.editor.chain().focus().toggleStrike().run() },
  { name: 'code', icon: IconCode, label: () => labels.code, toggle: () => props.editor.chain().focus().toggleCode().run() },
]

function isActive(name: string): boolean {
  void revision.value
  return props.editor.isActive(name)
}

function toggle(panel: 'turnInto' | 'link' | 'color') {
  openPanel.value = openPanel.value === panel ? null : panel
}

function turnInto(item: CommandItem) {
  item.command({ editor: props.editor })
  openPanel.value = null
}

function shouldShow({ editor, state, from, to }: { editor: Editor; state: Editor['state']; from: number; to: number }) {
  if (!editor.isEditable || from === to || state.selection instanceof NodeSelection) {
    return false
  }
  if (editor.isActive('codeBlock')) {
    return false
  }
  return state.doc.textBetween(from, to).trim().length > 0 || editor.isActive('link')
}

const appendTo = () => {
  const target = context?.teleportTo.value ?? 'body'
  return (typeof target === 'string' ? document.querySelector(target) : target) as HTMLElement
}

const onTransaction = () => {
  revision.value++
}

const onSelection = () => {
  openPanel.value = null
}

const onScroll = () => {
  if (visible) {
    props.editor.view.dispatch(props.editor.state.tr.setMeta(pluginKey, 'updatePosition'))
  }
}

const onKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && openPanel.value) {
    openPanel.value = null
  }
}

onMounted(() => {
  props.editor.on('transaction', onTransaction)
  props.editor.on('selectionUpdate', onSelection)
  document.addEventListener('keydown', onKeyDown)
  document.addEventListener('scroll', onScroll, { capture: true, passive: true })
  getUi(props.editor).openLink = () => {
    openPanel.value = 'link'
  }
})

onBeforeUnmount(() => {
  props.editor.off('transaction', onTransaction)
  props.editor.off('selectionUpdate', onSelection)
  document.removeEventListener('keydown', onKeyDown)
  document.removeEventListener('scroll', onScroll, { capture: true })
  getUi(props.editor).openLink = null
})
</script>

<template>
  <BubbleMenu
    :editor="editor"
    :plugin-key="pluginKey"
    :should-show="shouldShow"
    :append-to="appendTo"
    :options="floatingOptions"
    class="votion-floating votion-bubble"
    :class="context?.themeClass.value"
    :style="{ zIndex: context?.zIndex.value }"
  >
    <div class="votion-bubble__bar" role="toolbar">
      <div v-if="turnIntoItems.length > 0" class="votion-bubble__section">
        <button type="button" class="votion-bubble__button votion-bubble__button--text" :aria-expanded="openPanel === 'turnInto'" @mousedown.prevent @click="toggle('turnInto')">
          <span>{{ activeTitle }}</span>
          <IconChevronDown :size="12" />
        </button>
        <div v-if="openPanel === 'turnInto'" class="votion-menu votion-bubble__dropdown" role="listbox" :aria-label="labels.turnInto">
          <div class="votion-menu__group-title">{{ labels.turnInto }}</div>
          <button
            v-for="item in turnIntoItems"
            :key="item.id"
            type="button"
            role="option"
            class="votion-menu__item votion-menu__item--compact"
            :aria-selected="item.isActive?.(editor) ?? false"
            :data-command="item.id"
            @mousedown.prevent
            @click="turnInto(item)"
          >
            <span class="votion-menu__icon votion-menu__icon--small"><component :is="item.icon" :size="14" /></span>
            <span class="votion-menu__title">{{ item.title }}</span>
          </button>
        </div>
      </div>
      <span v-if="turnIntoItems.length > 0" class="votion-bubble__divider" />
      <div class="votion-bubble__section">
        <button
          type="button"
          class="votion-bubble__button votion-bubble__button--text"
          :class="{ 'votion-bubble__button--active': isActive('link') }"
          :aria-label="labels.link"
          :aria-expanded="openPanel === 'link'"
          @mousedown.prevent
          @click="toggle('link')"
        >
          <IconLink :size="14" />
          <span>{{ labels.link }}</span>
        </button>
        <LinkPopover v-if="openPanel === 'link'" :editor="editor" class="votion-bubble__dropdown" @close="openPanel = null" />
      </div>
      <span class="votion-bubble__divider" />
      <button
        v-for="mark in marks"
        :key="mark.name"
        type="button"
        class="votion-bubble__button"
        :class="{ 'votion-bubble__button--active': isActive(mark.name) }"
        :aria-label="mark.label()"
        :aria-pressed="isActive(mark.name)"
        :title="mark.label()"
        :data-mark="mark.name"
        @mousedown.prevent
        @click="mark.toggle()"
      >
        <component :is="mark.icon" :size="15" />
      </button>
      <span class="votion-bubble__divider" />
      <div class="votion-bubble__section">
        <button type="button" class="votion-bubble__button" :aria-label="labels.color" :aria-expanded="openPanel === 'color'" data-mark="color" @mousedown.prevent @click="toggle('color')">
          <span class="votion-bubble__color-letter">A</span>
          <IconChevronDown :size="12" />
        </button>
        <ColorPicker v-if="openPanel === 'color'" :editor="editor" :text-colors="textColors" :highlight-colors="highlightColors" class="votion-bubble__dropdown" @close="openPanel = null" />
      </div>
    </div>
  </BubbleMenu>
</template>
