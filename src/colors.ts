export const colorTokens = [
  'default',
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
] as const

export type ColorToken = (typeof colorTokens)[number]

export function isColorToken(value: unknown): value is ColorToken {
  return typeof value === 'string' && (colorTokens as readonly string[]).includes(value)
}
