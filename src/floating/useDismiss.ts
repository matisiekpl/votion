import { onBeforeUnmount, onMounted, type Ref } from 'vue'

export function useDismiss(open: Ref<boolean>, elements: () => (HTMLElement | null)[]) {
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as Node
    if (open.value && !elements().some((element) => element?.contains(target))) {
      open.value = false
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (open.value && event.key === 'Escape') {
      event.preventDefault()
      open.value = false
    }
  }

  onMounted(() => {
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
  })

  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    document.removeEventListener('keydown', onKeyDown, true)
  })
}
