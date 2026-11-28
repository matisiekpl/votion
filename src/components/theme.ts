import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef } from 'vue'
import type { Theme } from '../types'

export function useThemeClass(theme: () => Theme): ComputedRef<string> {
  const prefersDark = ref(false)
  let mediaQuery: MediaQueryList | null = null
  const onSystemTheme = (event: MediaQueryListEvent) => {
    prefersDark.value = event.matches
  }

  onMounted(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      prefersDark.value = mediaQuery.matches
      mediaQuery.addEventListener('change', onSystemTheme)
    }
  })

  onBeforeUnmount(() => {
    mediaQuery?.removeEventListener('change', onSystemTheme)
  })

  return computed(() => {
    const value = theme()
    if (value === 'auto') {
      return ''
    }
    const dark = value === 'dark' || (value === 'system' && prefersDark.value)
    return dark ? 'votion--dark' : 'votion--light'
  })
}
