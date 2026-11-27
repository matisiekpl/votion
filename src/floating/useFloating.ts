import { autoUpdate, computePosition, flip, offset, shift, size, type Placement } from '@floating-ui/dom'
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

export interface FloatingStyle {
  left: string
  top: string
  maxHeight?: string
  visibility: 'visible' | 'hidden'
}

export function useFloating(reference: Ref<HTMLElement | null>, floating: Ref<HTMLElement | null>, options: { placement: Placement; offset?: number }) {
  const style = ref<FloatingStyle>({ left: '0px', top: '0px', visibility: 'hidden' })
  let stop: (() => void) | null = null

  const start = () => {
    stop?.()
    stop = null
    const anchor = reference.value
    const element = floating.value
    if (!anchor || !element) {
      style.value = { ...style.value, visibility: 'hidden' }
      return
    }
    stop = autoUpdate(anchor, element, async () => {
      let maxHeight: string | undefined
      const result = await computePosition(anchor, element, {
        placement: options.placement,
        strategy: 'fixed',
        middleware: [
          offset(options.offset ?? 4),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply: ({ availableHeight }) => {
              maxHeight = `${Math.max(160, Math.floor(availableHeight))}px`
            },
          }),
        ],
      })
      style.value = { left: `${result.x}px`, top: `${result.y}px`, maxHeight, visibility: 'visible' }
    })
  }

  watch([reference, floating], start, { flush: 'post' })
  onBeforeUnmount(() => stop?.())

  return style
}
