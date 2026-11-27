import type { Labels } from '../i18n'
import { normalize } from '../commands/registry'

export type EmojiCategory = 'people' | 'nature' | 'food' | 'activity' | 'travel' | 'objects' | 'symbols' | 'flags'

export interface EmojiEntry {
  emoji: string
  name: string
  search: string
}

export interface EmojiGroup {
  category: EmojiCategory
  emojis: EmojiEntry[]
}

interface CompactEmoji {
  label: string
  group?: number
  order?: number
  tags?: string[]
  shortcodes?: string[]
  unicode: string
}

export const emojiCategories: EmojiCategory[] = ['people', 'nature', 'food', 'activity', 'travel', 'objects', 'symbols', 'flags']

const categoryByGroup: Record<number, EmojiCategory> = { 0: 'people', 1: 'people', 3: 'nature', 4: 'food', 5: 'travel', 6: 'activity', 7: 'objects', 8: 'symbols', 9: 'flags' }

const loaders: Record<string, () => Promise<{ default: CompactEmoji[] }>> = {
  en: () => import('emojibase-data/en/compact.json'),
  pl: () => import('emojibase-data/pl/compact.json'),
}

const cache = new Map<string, Promise<EmojiGroup[]>>()
const probeSize = 20
let probe: CanvasRenderingContext2D | null | undefined

export function isEmojiSupported(emoji: string): boolean {
  if (probe === undefined) {
    const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
    probe = canvas?.getContext('2d', { willReadFrequently: true }) ?? null
    if (canvas && probe) {
      canvas.width = probeSize * 2
      canvas.height = probeSize
      probe.font = `${probeSize / 2}px sans-serif`
      probe.textBaseline = 'top'
    }
  }
  if (!probe) {
    return true
  }
  probe.clearRect(0, 0, probeSize * 2, probeSize)
  probe.fillStyle = '#ff0000'
  probe.fillText(emoji, 0, 0)
  probe.fillStyle = '#0000ff'
  probe.fillText(emoji, probeSize, 0)
  const left = probe.getImageData(0, 0, probeSize, probeSize).data
  const right = probe.getImageData(probeSize, 0, probeSize, probeSize).data
  const painted = left.findIndex((value, index) => index % 4 === 3 && value > 0)
  if (painted < 0) {
    return false
  }
  return left[painted - 3] === right[painted - 3] && left[painted - 1] === right[painted - 1] && probe.measureText(emoji).width < probeSize
}

export function emojiCategoryLabel(category: EmojiCategory, labels: Labels): string {
  const names: Record<EmojiCategory, string> = {
    people: labels.emojiPeople,
    nature: labels.emojiNature,
    food: labels.emojiFood,
    activity: labels.emojiActivity,
    travel: labels.emojiTravel,
    objects: labels.emojiObjects,
    symbols: labels.emojiSymbols,
    flags: labels.emojiFlags,
  }
  return names[category]
}

export function loadEmojiGroups(locale: string): Promise<EmojiGroup[]> {
  const key = locale in loaders ? locale : 'en'
  const cached = cache.get(key)
  if (cached) {
    return cached
  }
  const promise = loaders[key]!().then(({ default: data }) => {
    const groups = new Map<EmojiCategory, EmojiGroup>(emojiCategories.map((category) => [category, { category, emojis: [] }]))
    const sorted = [...data].sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
    for (const item of sorted) {
      const category = item.group === undefined ? undefined : categoryByGroup[item.group]
      if (!category || !isEmojiSupported(item.unicode)) {
        continue
      }
      groups.get(category)!.emojis.push({
        emoji: item.unicode,
        name: item.label,
        search: normalize([item.label, ...(item.tags ?? []), ...(item.shortcodes ?? [])].join(' ')),
      })
    }
    return [...groups.values()]
  })
  cache.set(key, promise)
  return promise
}
