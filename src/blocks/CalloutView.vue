<script setup lang="ts">
import { NodeViewContent } from '@tiptap/vue-3'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useBlock } from './BlockView'
import { useVotionContext } from '../components/context'
import { useFloating } from '../floating/useFloating'
import EmojiPicker from '../components/EmojiPicker.vue'

const block = useBlock()
const context = useVotionContext()
const pickerOpen = ref(false)
const iconButton = ref<HTMLElement | null>(null)
const picker = ref<HTMLElement | null>(null)
const floatingStyle = useFloating(iconButton, picker, { placement: 'bottom-start', offset: 6 })

function choose(icon: string) {
  block.update({ icon })
  pickerOpen.value = false
}

function onOutsidePointer(event: PointerEvent) {
  const target = event.target as Node
  if (pickerOpen.value && !iconButton.value?.contains(target) && !picker.value?.contains(target)) {
    pickerOpen.value = false
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (pickerOpen.value && event.key === 'Escape') {
    event.preventDefault()
    pickerOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutsidePointer, true)
  document.addEventListener('keydown', onKeyDown, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  document.removeEventListener('keydown', onKeyDown, true)
})
</script>

<template>
  <div class="votion-callout" :data-color="block.attrs.value.color">
    <span class="votion-callout__icon-wrapper" contenteditable="false">
      <button
        ref="iconButton"
        type="button"
        class="votion-callout__icon"
        :disabled="!block.editable.value"
        :aria-expanded="pickerOpen"
        @mousedown.prevent
        @click="pickerOpen = !pickerOpen"
      >
        {{ block.attrs.value.icon }}
      </button>
    </span>
    <NodeViewContent class="votion-callout__content" />
    <Teleport v-if="pickerOpen" :to="context?.teleportTo.value ?? 'body'">
      <div
        ref="picker"
        class="votion votion-floating votion-emoji-popover"
        :class="context?.themeClass.value"
        :style="{ left: floatingStyle.left, top: floatingStyle.top, visibility: floatingStyle.visibility, zIndex: context?.zIndex.value }"
      >
        <EmojiPicker @select="choose" />
      </div>
    </Teleport>
  </div>
</template>
