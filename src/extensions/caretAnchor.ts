import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

function anchor(): HTMLElement {
  const element = document.createElement('span')
  element.className = 'votion-caret-anchor'
  element.textContent = '\u200B'
  return element
}

/** Chrome has no text to place the caret against before a badge that starts a line, so it draws the caret off the text line. A zero width space in front gives it one. */
export const CaretAnchor = Extension.create({
  name: 'votionCaretAnchor',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(state) {
            const decorations: Decoration[] = []
            state.doc.descendants((node, position) => {
              if (!node.isTextblock) return true
              if (node.firstChild?.isInline && !node.firstChild.isText) decorations.push(Decoration.widget(position + 1, anchor, { side: -1, key: 'caret-anchor' }))
              return false
            })
            return DecorationSet.create(state.doc, decorations)
          },
        },
      }),
    ]
  },
})
