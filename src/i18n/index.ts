import { en, type Labels } from './en'
import { pl } from './pl'

export type { Labels }
export { en, pl }

export const locales = { en, pl }

export type Locale = keyof typeof locales

export function resolveLabels(locale: Locale = 'en', overrides: Partial<Labels> = {}): Labels {
  return { ...locales[locale], ...overrides }
}
