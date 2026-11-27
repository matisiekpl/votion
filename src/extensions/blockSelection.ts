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
          apply: (transaction, selected) => (transaction.getMeta(selectBlockMeta) ? true : transaction.selectionSet ? false : selected),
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
