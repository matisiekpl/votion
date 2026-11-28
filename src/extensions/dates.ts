import { Extension, type Editor } from '@tiptap/core'
import { normalize } from '../commands/registry'
import { IconCalendar } from '../components/icons'
import { en, type Labels } from '../i18n'
import type { MentionItem } from './mention'
import { getInlineAllow } from './inline'

export function toDateValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function fromDateValue(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1)
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function createDate(year: number, month: number, day: number): Date | null {
  const date = new Date(year < 100 ? 2000 + year : year, month - 1, day)
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

function localizedNames(locale: string, options: Intl.DateTimeFormatOptions, dates: Date[]): string[][] {
  return dates.map((date) => [...new Set([locale, 'en'].map((language) => normalize(new Intl.DateTimeFormat(language, options).format(date))))])
}

function findName(token: string, names: string[][], inflected: boolean): number {
  if (token.length < 3) {
    return -1
  }
  return names.findIndex((variants) => variants.some((name) => name.startsWith(token) || (inflected && token.startsWith(name.slice(0, 3)))))
}

export function parseDateQuery(query: string, locale: string, today: Date): Date | null {
  const text = normalize(query).trim().replace(/\s+/g, ' ')
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (iso) {
    return createDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  }
  const numeric = text.match(/^(\d{1,2})([./])(\d{1,2})(?:\2(\d{2}|\d{4}))?$/)
  if (numeric) {
    const monthFirst = numeric[2] === '/' && locale.startsWith('en')
    const day = Number(monthFirst ? numeric[3] : numeric[1])
    const month = Number(monthFirst ? numeric[1] : numeric[3])
    return createDate(numeric[4] ? Number(numeric[4]) : today.getFullYear(), month, day)
  }
  const months = localizedNames(locale, { month: 'long' }, Array.from({ length: 12 }, (_, index) => new Date(2024, index, 1)))
  const named = text.match(/^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/) ?? text.match(/^([a-z]+) (\d{1,2})(?:,? (\d{4}))?$/)
  if (named) {
    const dayFirst = /^\d/.test(named[1] ?? '')
    const month = findName(dayFirst ? named[2]! : named[1]!, months, true)
    const day = Number(dayFirst ? named[1] : named[2])
    return month < 0 ? null : createDate(named[3] ? Number(named[3]) : today.getFullYear(), month + 1, day)
  }
  const weekdays = localizedNames(locale, { weekday: 'long' }, Array.from({ length: 7 }, (_, index) => new Date(2024, 0, 1 + index)))
  const weekday = findName(text, weekdays, false)
  if (weekday >= 0) {
    const current = (today.getDay() + 6) % 7
    return addDays(today, ((weekday - current + 6) % 7) + 1)
  }
  return null
}

export function formatDate(value: string, time: string | null, locale: string, labels: Labels, today: Date | null): string {
  const date = fromDateValue(value)
  const offset = today ? Math.round((date.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000) : null
  const relative = offset === null ? undefined : { [-1]: labels.dateYesterday, 0: labels.dateToday, 1: labels.dateTomorrow }[offset]
  const text = relative ?? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
  return time ? `${text}, ${time}` : text
}

export function dateMentionItems(query: string, locale: string, labels: Labels, today: Date): MentionItem[] {
  const text = normalize(query)
  const relative: [string, string, number][] = [
    [labels.dateToday, 'today', 0],
    [labels.dateTomorrow, 'tomorrow', 1],
    [labels.dateYesterday, 'yesterday', -1],
  ]
  const dates = relative
    .filter(([label, english, offset]) => (text ? normalize(label).startsWith(text) || english.startsWith(text) : offset >= 0))
    .map(([, , offset]) => addDays(today, offset))
  const parsed = text ? parseDateQuery(query, locale, today) : null
  if (parsed) {
    dates.push(parsed)
  }
  const values = [...new Set(dates.map(toDateValue))]
  return values.map((value) => ({
    id: `date:${value}`,
    label: formatDate(value, null, locale, labels, today),
    detail: new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(fromDateValue(value)),
    group: labels.dateGroup,
    icon: IconCalendar,
    dateValue: value,
  }))
}

export interface DateMentionsOptions {
  enabled: () => boolean
  locale: () => string
  labels: () => Labels
}

export const DateMentions = Extension.create<DateMentionsOptions>({
  name: 'votionDateMentions',

  addOptions() {
    return { enabled: () => true, locale: () => 'en', labels: () => en }
  },
})

export function getDateMentions(editor: Editor): DateMentionsOptions | null {
  const extension = editor.extensionManager.extensions.find((item) => item.name === 'votionDateMentions')
  const options = extension?.options as DateMentionsOptions | undefined
  return options?.enabled() && getInlineAllow(editor)?.dates !== false ? options : null
}
