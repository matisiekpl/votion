<script setup lang="ts">
import type { Editor } from '@tiptap/core'
import type { ColorToken } from '../colors'
import type { Labels } from '../i18n'
import { useLabels } from './context'
import { IconCheck } from './icons'

const props = defineProps<{
  editor: Editor
  textColors: ColorToken[]
  highlightColors: ColorToken[]
}>()

const emit = defineEmits<{ close: [] }>()
const labels = useLabels()

function colorLabel(token: ColorToken): string {
  const key = `color${token.charAt(0).toUpperCase()}${token.slice(1)}` as keyof Labels
  return labels[key]
}

function activeText(): ColorToken {
  return (props.editor.getAttributes('textColor').color as ColorToken | undefined) ?? 'default'
}

function activeHighlight(): ColorToken {
  return (props.editor.getAttributes('highlight').color as ColorToken | undefined) ?? 'default'
}

function setText(token: ColorToken) {
  props.editor.chain().focus().setTextColor(token).run()
  emit('close')
}

function setHighlight(token: ColorToken) {
  props.editor.chain().focus().setHighlight(token).run()
  emit('close')
}
</script>

<template>
  <div class="votion-menu votion-color-picker" role="listbox" :aria-label="labels.color">
    <div class="votion-menu__group-title">{{ labels.textColor }}</div>
    <button
      v-for="token in textColors"
      :key="`text-${token}`"
      type="button"
      role="option"
      class="votion-menu__item votion-menu__item--compact"
      :aria-selected="activeText() === token"
      :data-color="token"
      @mousedown.prevent
      @click="setText(token)"
    >
      <span class="votion-color-swatch votion-color-swatch--text" :data-text-color="token">A</span>
      <span class="votion-menu__title">{{ colorLabel(token) }}</span>
      <IconCheck v-if="activeText() === token" class="votion-menu__check" :size="14" />
    </button>
    <div class="votion-menu__group-title">{{ labels.backgroundColor }}</div>
    <button
      v-for="token in highlightColors"
      :key="`highlight-${token}`"
      type="button"
      role="option"
      class="votion-menu__item votion-menu__item--compact"
      :aria-selected="activeHighlight() === token"
      :data-highlight-color="token"
      @mousedown.prevent
      @click="setHighlight(token)"
    >
      <span class="votion-color-swatch votion-color-swatch--background" :data-highlight="token">A</span>
      <span class="votion-menu__title">{{ colorLabel(token) }}</span>
      <IconCheck v-if="activeHighlight() === token" class="votion-menu__check" :size="14" />
    </button>
  </div>
</template>
