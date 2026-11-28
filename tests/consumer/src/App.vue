<script setup lang="ts">
import { ref } from 'vue'
import 'votion/style.css'
import { DatePicker, VotionEditor, VotionInline, createMention, defineBlock, useBlock, type JSONContent, type InlineAllow, type MentionItem } from 'votion'

const content = ref<JSONContent | null>(null)
const allow: InlineAllow = { text: false, mentionGroups: ['drug'] }
const items: MentionItem[] = [{ id: 'a', label: 'Aspirin', group: 'drug' }]
const terms = createMention({ name: 'term', char: '@', items: () => items })
const Chip = defineBlock({ name: 'chip', kind: 'inline', attrs: { label: { default: '' } }, stopEvent: (event) => event.type === 'click' })
const Dictation = defineBlock({ name: 'dictation', pinnedNeighbour: true })
const block = useBlock()
const label: unknown = block.attrs.value.label
function save(value: JSONContent) {
  content.value = value
}
// @ts-expect-error unknown option
createMention({ name: 'x', char: '@', items: () => [], unknownOption: true })
</script>

<template>
  <VotionEditor v-model="content" with-title theme="system" locale="pl" :blocks="[Chip, Dictation]" :extensions="[terms]" @update:title="(title: string) => title.toUpperCase()">
    <template #header="{ editor }">
      <VotionInline v-model="content" :allow="allow" placeholder="Pusto" :extensions="[terms]" :editable="!!editor" @submit="save" />
    </template>
  </VotionEditor>
  <VotionInline :allow="{ text: false, mentionGroups: [], dates: true }" :date-mentions="true" />
  <DatePicker date="2026-12-05" :time="null" @change="(value) => value.date.toUpperCase()" @clear="() => undefined" />
  <!-- @vue-expect-error dates is a boolean -->
  <VotionInline :allow="{ dates: 'yes' }" />
  <!-- @vue-expect-error theme is a union -->
  <VotionEditor theme="blue" />
  <!-- @vue-expect-error text is a boolean -->
  <VotionInline :allow="{ text: 'no' }" />
  <!-- @vue-expect-error submit passes JSONContent -->
  <VotionInline @submit="(value: number) => value" />
  {{ label }}
</template>
