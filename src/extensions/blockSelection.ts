import { Extension } from '@tiptap/core'
import { AllSelection, NodeSelection, Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const blockSelectionKey = new PluginKey<boolean>('votionBlockSelection')

export const selectBlockMeta = 'votion:selectBlock'

const containers = new Set(['bulletList', 'orderedList', 'taskList', 'detailsContent'])

export function spansBlocks(state: EditorState): boolean {
  const { selection } = state
  if (selection.empty) {
    return false
  }
  if (selection instanceof NodeSelection) {
    return selection.node.isBlock && blockSelectionKey.getState(state) === true
  }
  return selection instanceof AllSelection || !selection.$from.sameParent(selection.$to)
}

export const BlockSelection = Extension.create({
  name: 'votionBlockSelection',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: blockSelectionKey,
        state: {
          init: () => false,
          apply: (transaction, selected, oldState, newState) =>
            transaction.getMeta(selectBlockMeta) ? true : transaction.selectionSet && !newState.selection.eq(oldState.selection) ? false : selected,
        },
        view(view) {
          const onMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement
            if (event.button !== 0 || !view.editable || target.closest('button, a, input, textarea, select, [data-resize-handle]')) {
              return
            }
            const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.inside ?? -1
            const node = position >= 0 ? view.state.doc.nodeAt(position) : null
            if (node?.isAtom && node.isBlock && node.type.spec.selectable !== false && view.nodeDOM(position)?.contains(target)) {
              view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, position)).setMeta(selectBlockMeta, true))
            }
          }
          view.dom.addEventListener('mousedown', onMouseDown, true)
          return {
            destroy() {
              view.dom.removeEventListener('mousedown', onMouseDown, true)
            },
          }
        },
        props: {
          attributes: (state): Record<string, string> => (spansBlocks(state) ? { class: 'votion-content--blocks-selected' } : {}),
          decorations: (state) => {
            if (!spansBlocks(state)) {
              return DecorationSet.empty
            }
            const { from, to } = state.selection
            const decorations: Decoration[] = []
            state.doc.nodesBetween(from, to, (node, position) => {
              if (!node.isBlock || containers.has(node.type.name)) {
                return true
              }
              if (node.type.spec.selectable === false) {
                return false
              }
              decorations.push(Decoration.node(position, position + node.nodeSize, { class: 'votion-block-selected' }))
              return false
            })
            return DecorationSet.create(state.doc, decorations)
          },
        },
      }),
    ]
  },
})
