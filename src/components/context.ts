import { inject, type InjectionKey, type Ref } from 'vue'
import { en, type Labels } from '../i18n/en'

export interface VotionContext {
  labels: Ref<Labels>
  locale: Ref<string>
  teleportTo: Ref<string | HTMLElement>
  zIndex: Ref<number>
  themeClass: Ref<string>
}

export const votionContextKey: InjectionKey<VotionContext> = Symbol('votion')

export function useVotionContext(): VotionContext | null {
  return inject(votionContextKey, null)
}

export function useLabels(): Labels {
  const context = useVotionContext()
  return new Proxy({} as Labels, {
    get: (_target, key: string) => (context?.labels.value ?? en)[key as keyof Labels],
  })
}
