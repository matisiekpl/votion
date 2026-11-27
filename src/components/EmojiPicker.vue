<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { normalize } from '../commands/registry'
import { emojiCategoryLabel, loadEmojiGroups, type EmojiCategory, type EmojiEntry, type EmojiGroup } from '../emoji/data'
import { useLabels, useVotionContext } from './context'
import { IconApple, IconCallout, IconClock, IconFlag, IconHash, IconLeaf, IconPlane, IconSmile, IconTrophy, type Icon } from './icons'

type SectionKey = EmojiCategory | 'recent' | 'results'

const emit = defineEmits<{ select: [emoji: string] }>()

const recentKey = 'votion:emoji-recent'
const recentLimit = 24
const categoryIcons: Record<SectionKey, Icon> = {
  recent: IconClock,
  results: IconClock,
  people: IconSmile,
  nature: IconLeaf,
  food: IconApple,
  activity: IconTrophy,
  travel: IconPlane,
  objects: IconCallout,
  symbols: IconHash,
  flags: IconFlag,
}

const labels = useLabels()
const context = useVotionContext()
const groups = shallowRef<EmojiGroup[]>([])
const query = ref('')
const recent = ref<string[]>(readRecent())
const active = ref<SectionKey>('recent')
const search = ref<HTMLInputElement | null>(null)
const body = ref<HTMLElement | null>(null)

const entries = computed(() => new Map(groups.value.flatMap((group) => group.emojis.map((entry) => [entry.emoji, entry] as const))))

const sections = computed<{ key: SectionKey; title: string; emojis: EmojiEntry[] }[]>(() => {
  const term = normalize(query.value)
  if (term) {
    const words = term.split(/\s+/)
    const rank = (entry: EmojiEntry) => {
      const name = normalize(entry.name)
      return name === term ? 0 : name.startsWith(term) ? 1 : name.split(/\s+/).some((word) => word.startsWith(term)) ? 2 : 3
    }
    const emojis = groups.value
      .flatMap((group) => group.emojis)
      .filter((entry) => words.every((word) => entry.search.includes(word)))
      .map((entry, index) => ({ entry, index, rank: rank(entry) }))
      .sort((left, right) => left.rank - right.rank || left.index - right.index)
      .map((item) => item.entry)
    return [{ key: 'results', title: '', emojis }]
  }
  const recentEntries = recent.value.map((emoji) => entries.value.get(emoji) ?? { emoji, name: emoji, search: '' })
  const categories = groups.value.map((group) => ({ key: group.category as SectionKey, title: emojiCategoryLabel(group.category, labels), emojis: group.emojis }))
  return recentEntries.length ? [{ key: 'recent', title: labels.emojiRecent, emojis: recentEntries }, ...categories] : categories
})

const tabs = computed(() => sections.value.filter((section) => section.key !== 'results'))

function readRecent(): string[] {
  try {
    const stored = JSON.parse(globalThis.localStorage?.getItem(recentKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string').slice(0, recentLimit) : []
  } catch {
    return []
  }
}

function storeRecent(values: string[]): boolean {
  try {
    globalThis.localStorage?.setItem(recentKey, JSON.stringify(values))
    return true
  } catch {
    return false
  }
}

function choose(emoji: string) {
  recent.value = [emoji, ...recent.value.filter((value) => value !== emoji)].slice(0, recentLimit)
  storeRecent(recent.value)
  emit('select', emoji)
}

function chooseFirst() {
  const first = sections.value[0]?.emojis[0]
  if (first) {
    choose(first.emoji)
  }
}

function scrollTo(key: SectionKey) {
  const section = body.value?.querySelector<HTMLElement>(`[data-section="${key}"]`)
  if (body.value && section) {
    body.value.scrollTop = section.offsetTop - body.value.offsetTop
    active.value = key
  }
}

function onScroll() {
  const container = body.value
  if (!container) {
    return
  }
  const sectionElements = Array.from(container.querySelectorAll<HTMLElement>('[data-section]'))
  const current = sectionElements.filter((element) => element.offsetTop - container.offsetTop <= container.scrollTop + 8).at(-1) ?? sectionElements[0]
  if (current) {
    active.value = current.dataset.section as SectionKey
  }
}

onMounted(async () => {
  search.value?.focus()
  groups.value = await loadEmojiGroups(context?.locale.value ?? 'en')
  await nextTick()
  onScroll()
})
</script>

<template>
  <div class="votion-emoji-picker" data-testid="emoji-picker">
    <div class="votion-emoji-picker__header">
      <input
        ref="search"
        v-model="query"
        class="votion-input votion-emoji-picker__search"
        type="text"
        :placeholder="labels.emojiSearch"
        :aria-label="labels.emojiSearch"
        @keydown.enter.prevent="chooseFirst"
      />
    </div>
    <div ref="body" class="votion-emoji-picker__body" @scroll.passive="onScroll">
      <section v-for="section in sections" :key="section.key" class="votion-emoji-picker__section" :data-section="section.key">
        <div v-if="section.title" class="votion-emoji-picker__title">{{ section.title }}</div>
        <div class="votion-emoji-picker__grid" role="listbox" :aria-label="section.title || labels.emojiSearch">
          <button
            v-for="entry in section.emojis"
            :key="entry.emoji"
            type="button"
            role="option"
            class="votion-emoji-picker__emoji"
            :title="entry.name"
            :aria-label="entry.name"
            @mousedown.prevent
            @click="choose(entry.emoji)"
          >
            {{ entry.emoji }}
          </button>
        </div>
      </section>
      <p v-if="groups.length && query && !sections[0]?.emojis.length" class="votion-emoji-picker__empty">{{ labels.emojiEmpty }}</p>
    </div>
    <div v-if="!query" class="votion-emoji-picker__tabs">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="votion-emoji-picker__tab"
        :class="{ 'votion-emoji-picker__tab--active': active === tab.key }"
        :title="tab.title"
        :aria-label="tab.title"
        @mousedown.prevent
        @click="scrollTo(tab.key)"
      >
        <component :is="categoryIcons[tab.key]" :size="18" :stroke-width="1.6" />
      </button>
    </div>
  </div>
</template>
