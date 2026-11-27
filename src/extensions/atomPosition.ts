import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'

export const AtomPosition = Extension.create({
  name: 'votionAtomPosition',

  addProseMirrorPlugins() {
    let dragging = false
    return [
      new Plugin({
        view(view) {
          const posAtCoords = view.posAtCoords.bind(view)
          view.posAtCoords = (coordinates) => {
            const result = posAtCoords(coordinates)
            const node = result && result.inside >= 0 ? view.state.doc.nodeAt(result.inside) : null
            if (!result || !node?.isAtom || !node.isBlock || result.pos !== result.inside + node.nodeSize) {
              return result
            }
            const element = view.nodeDOM(result.inside)
            if (dragging && element instanceof HTMLElement) {
              const rect = element.getBoundingClientRect()
              if (coordinates.top > rect.top + rect.height / 2) {
                return result
              }
            }
            return { ...result, pos: result.inside }
          }
          return {
            destroy() {
              Reflect.deleteProperty(view, 'posAtCoords')
            },
          }
        },
        props: {
          handleDOMEvents: {
            dragover() {
              dragging = true
              return false
            },
            mousemove() {
              dragging = false
              return false
            },
          },
        },
      }),
    ]
  },
})
