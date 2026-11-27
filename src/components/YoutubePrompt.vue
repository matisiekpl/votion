<script setup lang="ts">
import type { Editor, Range } from '@tiptap/core'
import { computed, onMounted, ref } from 'vue'
import { useLabels, useVotionContext } from './context'
import { IconYoutube } from './icons'

const props = defineProps<{ editor: Editor; range: Range }>()
const emit = defineEmits<{ submit: [src: string]; cancel: [] }>()

const youtubePattern = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com\/(watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)[\w-]+/i

const labels = useLabels()
const context = useVotionContext()
const input = ref<HTMLInputElement | null>(null)
const url = ref('')
const invalid = ref(false)

const position = computed(() => {
  const coordinates = props.editor.view.coordsAtPos(Math.min(props.range.from, props.editor.state.doc.content.size))
  return { top: `${coordinates.bottom + 6}px`, left: `${coordinates.left}px` }
})

const teleportTarget = computed(() => context?.teleportTo.value ?? 'body')

function submit() {
  const value = url.value.trim()
  if (!youtubePattern.test(value)) {
    invalid.value = true
    return
  }
  emit('submit', /^https?:\/\//i.test(value) ? value : `https://${value}`)
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('cancel')
  }
}

onMounted(() => input.value?.focus())
</script>

<template>
  <Teleport :to="teleportTarget">
    <form
      class="votion votion-floating votion-youtube-prompt"
      :class="context?.themeClass.value"
      :style="{ ...position, zIndex: context?.zIndex.value }"
      @submit.prevent="submit"
      @keydown="onKeyDown"
      @focusout="(event) => !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node) && emit('cancel')"
    >
      <IconYoutube :size="16" class="votion-youtube-prompt__icon" />
      <input ref="input" v-model="url" class="votion-input" type="url" :placeholder="labels.youtubePlaceholder" :aria-invalid="invalid" @input="invalid = false" />
      <button type="submit" class="votion-button">{{ labels.youtubeEmbed }}</button>
      <p v-if="invalid" class="votion-youtube-prompt__error" role="alert">{{ labels.youtubeInvalid }}</p>
    </form>
  </Teleport>
</template>
