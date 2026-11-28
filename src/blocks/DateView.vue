<script setup lang="ts">
import { computed, ref } from 'vue'
import { useBlock } from './BlockView'
import { useLabels, useVotionContext } from '../components/context'
import { useFloating } from '../floating/useFloating'
import { useDismiss } from '../floating/useDismiss'
import { formatDate } from '../extensions/dates'
import DatePicker from '../components/DatePicker.vue'

const block = useBlock()
const labels = useLabels()
const context = useVotionContext()
const open = ref(false)
const chip = ref<HTMLElement | null>(null)
const picker = ref<HTMLElement | null>(null)
const floatingStyle = useFloating(chip, picker, { placement: 'bottom-start', offset: 6 })

const text = computed(() => (block.attrs.value.date ? formatDate(block.attrs.value.date, block.attrs.value.time ?? null, context?.locale.value ?? 'en', labels, new Date()) : ''))

function onChange(value: { date: string; time: string | null }) {
  block.update(value)
}

function onClear() {
  open.value = false
  block.remove()
}

useDismiss(open, () => [chip.value, picker.value])
</script>

<template>
  <span class="votion-date">
    <button ref="chip" type="button" class="votion-date__chip" :disabled="!block.editable.value" :aria-expanded="open" @mousedown.prevent @click="open = !open">
      <span class="votion-date__at">@</span>{{ text }}
    </button>
    <Teleport v-if="open" :to="context?.teleportTo.value ?? 'body'">
      <div
        ref="picker"
        class="votion votion-floating votion-date-popover"
        :class="context?.themeClass.value"
        :style="{ left: floatingStyle.left, top: floatingStyle.top, visibility: floatingStyle.visibility, zIndex: context?.zIndex.value }"
      >
        <DatePicker :date="block.attrs.value.date ?? null" :time="block.attrs.value.time ?? null" @change="onChange" @clear="onClear" />
      </div>
    </Teleport>
  </span>
</template>
