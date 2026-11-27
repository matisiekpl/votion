<script setup lang="ts">
import type { Editor } from '@tiptap/core'
import { onMounted, ref } from 'vue'
import { useLabels } from './context'
import { IconCheck, IconExternalLink, IconTrash } from './icons'

const props = defineProps<{ editor: Editor }>()
const emit = defineEmits<{ close: [] }>()

const labels = useLabels()
const input = ref<HTMLInputElement | null>(null)
const href = ref<string>((props.editor.getAttributes('link').href as string | undefined) ?? '')

function normalize(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(trimmed)) {
    return trimmed
  }
  return `https://${trimmed}`
}

function apply() {
  const value = normalize(href.value)
  const chain = props.editor.chain().focus().extendMarkRange('link')
  if (value) {
    chain.setLink({ href: value }).run()
  } else {
    chain.unsetLink().run()
  }
  emit('close')
}

function remove() {
  props.editor.chain().focus().extendMarkRange('link').unsetLink().run()
  emit('close')
}

function open() {
  const value = normalize(href.value)
  if (value) {
    window.open(value, '_blank', 'noopener,noreferrer')
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    props.editor.commands.focus()
    emit('close')
  }
}

function focusInput(attempt = 0) {
  const element = input.value
  if (!element) {
    return
  }
  element.focus()
  element.select()
  if (document.activeElement !== element && attempt < 20) {
    requestAnimationFrame(() => focusInput(attempt + 1))
  }
}

onMounted(() => focusInput())
</script>

<template>
  <form class="votion-link-popover" @submit.prevent="apply" @keydown="onKeyDown">
    <input ref="input" v-model="href" class="votion-input" type="text" :placeholder="labels.linkPlaceholder" :aria-label="labels.link" />
    <button type="submit" class="votion-icon-button" :aria-label="labels.linkApply" :title="labels.linkApply">
      <IconCheck :size="14" />
    </button>
    <button v-if="editor.isActive('link')" type="button" class="votion-icon-button" :aria-label="labels.linkOpen" :title="labels.linkOpen" @click="open">
      <IconExternalLink :size="14" />
    </button>
    <button v-if="editor.isActive('link')" type="button" class="votion-icon-button votion-icon-button--danger" :aria-label="labels.linkRemove" :title="labels.linkRemove" @click="remove">
      <IconTrash :size="14" />
    </button>
  </form>
</template>
