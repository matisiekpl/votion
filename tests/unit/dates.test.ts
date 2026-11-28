import { describe, expect, it } from 'vitest'
import { parseDateQuery, toDateValue } from '../../src/extensions/dates'

const today = new Date(2026, 10, 28)

function parse(query: string, locale = 'en'): string | null {
  const date = parseDateQuery(query, locale, today)
  return date ? toDateValue(date) : null
}

describe('parseDateQuery', () => {
  it('reads numeric dates', () => {
    expect(parse('2026-12-05')).toBe('2026-12-05')
    expect(parse('5.12')).toBe('2026-12-05')
    expect(parse('5.12.27')).toBe('2027-12-05')
    expect(parse('12/5')).toBe('2026-12-05')
    expect(parse('5/12', 'pl')).toBe('2026-12-05')
  })

  it('rejects dates that do not exist', () => {
    expect(parse('31.02')).toBeNull()
    expect(parse('2026-13-01')).toBeNull()
  })

  it('reads month names in the locale and in English', () => {
    expect(parse('dec 5')).toBe('2026-12-05')
    expect(parse('5 december 2027')).toBe('2027-12-05')
    expect(parse('5 grudnia', 'pl')).toBe('2026-12-05')
    expect(parse('5 gru', 'pl')).toBe('2026-12-05')
    expect(parse('5 dec', 'pl')).toBe('2026-12-05')
  })

  it('moves weekday names to the next occurrence', () => {
    expect(parse('monday')).toBe('2026-11-30')
    expect(parse('sat')).toBe('2026-12-05')
    expect(parse('poniedzialek', 'pl')).toBe('2026-11-30')
    expect(parse('środa', 'pl')).toBe('2026-12-02')
  })

  it('ignores words that are not dates', () => {
    expect(parse('ada')).toBeNull()
    expect(parse('niezly', 'pl')).toBeNull()
    expect(parse('')).toBeNull()
  })
})
