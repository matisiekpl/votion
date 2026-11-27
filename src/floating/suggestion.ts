import { exitSuggestion, type SuggestionKeyDownProps, type SuggestionOptions, type SuggestionProps } from '@tiptap/suggestion'
import { VueRenderer } from '@tiptap/vue-3'
import type { PluginKey } from '@tiptap/pm/state'
import type { Component } from 'vue'

export interface SuggestionListExpose {
  onKeyDown: (event: KeyboardEvent) => boolean
}

export interface FloatingOptions {
  zIndex: () => number
  className?: string
}

export function createSuggestionRenderer<Item>(component: Component, pluginKey: PluginKey, floating: FloatingOptions, extraProps: () => Record<string, unknown> = () => ({})): SuggestionOptions<Item>['render'] {
  return () => {
    let renderer: VueRenderer | null = null
    let unmount: (() => void) | null = null

    const propsFor = (props: SuggestionProps<Item>) => ({ ...props, ...extraProps() })

    return {
      onStart: (props) => {
        renderer = new VueRenderer(component, { props: propsFor(props), editor: props.editor })
        const element = renderer.element as HTMLElement
        element.classList.add('votion-floating')
        if (floating.className) {
          element.classList.add(floating.className)
        }
        element.style.zIndex = String(floating.zIndex())
        const root = props.editor.view.dom.closest('.votion')
        for (const name of ['votion--dark', 'votion--light']) {
          if (root?.classList.contains(name)) {
            element.classList.add(name)
          }
        }
        unmount = props.clientRect ? props.mount(element) : null
      },
      onUpdate: (props) => {
        renderer?.updateProps(propsFor(props))
      },
      onKeyDown: (props: SuggestionKeyDownProps) => {
        if (props.event.key === 'Escape') {
          exitSuggestion(props.view, pluginKey)
          return true
        }
        const exposed = renderer?.ref as SuggestionListExpose | undefined
        return exposed?.onKeyDown(props.event) ?? false
      },
      onExit: () => {
        unmount?.()
        unmount = null
        renderer?.destroy()
        renderer = null
      },
    }
  }
}
