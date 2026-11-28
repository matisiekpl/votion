<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { addDays, formatDate, fromDateValue, parseDateQuery, toDateValue } from '../extensions/dates'
import { useLabels, useVotionContext } from './context'
import { IconChevronLeft, IconChevronRight } from './icons'

const props = defineProps<{
  date: string | null
  time: string | null
}>()

const emit = defineEmits<{
  change: [value: { date: string; time: string | null }]
  clear: []
}>()

const labels = useLabels()
const context = useVotionContext()
const locale = computed(() => context?.locale.value ?? 'en')
const todayValue = toDateValue(new Date())
const shown = ref(fromDateValue(props.date ?? todayValue))

const monthTitle = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'short', year: 'numeric' }).format(shown.value))

const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(new Date(2024, 0, 1 + index)).slice(0, 2)),
)

const days = computed(() => {
  const first = new Date(shown.value.getFullYear(), shown.value.getMonth(), 1)
  const start = addDays(first, -((first.getDay() + 6) % 7))
  return Array.from({ length: 42 }, (_, index) => {
    const day = addDays(start, index)
    return { value: toDateValue(day), label: day.getDate(), outside: day.getMonth() !== first.getMonth() }
  })
})

const text = ref(props.date ? formatDate(props.date, props.time, locale.value, labels, null) : '')

function select(value: string) {
  shown.value = fromDateValue(value)
  emit('change', { date: value, time: props.time })
}

function moveMonth(step: number) {
  shown.value = new Date(shown.value.getFullYear(), shown.value.getMonth() + step, 1)
}

function toggleTime() {
  emit('change', { date: props.date ?? todayValue, time: props.time ? null : '09:00' })
}

function onTimeInput(event: Event) {
  const value = (event.target as HTMLInputElement).value
  if (value) {
    emit('change', { date: props.date ?? todayValue, time: value })
  }
}

function submitText() {
  const parsed = parseDateQuery(text.value, locale.value, new Date())
  if (parsed) {
    select(toDateValue(parsed))
  }
}

watch(
  () => [props.date, props.time] as const,
  ([date, time]) => {
    text.value = date ? formatDate(date, time, locale.value, labels, null) : ''
  },
)
</script>

<template>
  <div class="votion-date-picker" data-testid="date-picker">
    <input v-model="text" class="votion-input votion-date-picker__input" type="text" @keydown.enter.prevent="submitText" @blur="submitText" />
    <div class="votion-date-picker__header">
      <span class="votion-date-picker__title">{{ monthTitle }}</span>
      <button type="button" class="votion-date-picker__nav votion-date-picker__today" @click="shown = fromDateValue(todayValue)">{{ labels.dateToday }}</button>
      <button type="button" class="votion-date-picker__nav" :aria-label="labels.datePrevious" @click="moveMonth(-1)"><IconChevronLeft :size="16" /></button>
      <button type="button" class="votion-date-picker__nav" :aria-label="labels.dateNext" @click="moveMonth(1)"><IconChevronRight :size="16" /></button>
    </div>
    <div class="votion-date-picker__grid" role="grid">
      <span v-for="weekday in weekdays" :key="weekday" class="votion-date-picker__weekday">{{ weekday }}</span>
      <button
        v-for="day in days"
        :key="day.value"
        type="button"
        class="votion-date-picker__day"
        :class="{ 'votion-date-picker__day--outside': day.outside, 'votion-date-picker__day--today': day.value === todayValue }"
        :aria-selected="day.value === date"
        :data-date="day.value"
        @click="select(day.value)"
      >
        {{ day.label }}
      </button>
    </div>
    <div class="votion-date-picker__divider" />
    <div class="votion-date-picker__row">
      <span>{{ labels.dateIncludeTime }}</span>
      <button type="button" role="switch" class="votion-switch" :aria-checked="!!time" :aria-label="labels.dateIncludeTime" @click="toggleTime" />
    </div>
    <input v-if="time" class="votion-input votion-date-picker__time" type="time" :value="time" @change="onTimeInput" />
    <div class="votion-date-picker__divider" />
    <button type="button" class="votion-date-picker__clear" @click="emit('clear')">{{ labels.dateClear }}</button>
  </div>
</template>
