import { Extension } from '@tiptap/core'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import { closeHistory } from '@tiptap/pm/history'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { AddMarkStep, RemoveMarkStep, ReplaceStep } from '@tiptap/pm/transform'
import { yUndoPluginKey } from '@tiptap/y-tiptap'

function editedBlock(state: EditorState): unknown {
  const { $head } = state.selection
  for (let depth = $head.depth; depth > 0; depth--) {
    const id = $head.node(depth).attrs.id
    if (id) {
      return id
    }
  }
  return $head.before(Math.max($head.depth, 1))
}

export function isInlineEdit(transaction: Transaction): boolean {
  return transaction.steps.every((step, index) => {
    if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) {
      return true
    }
    if (!(step instanceof ReplaceStep)) {
      return false
    }
    const document = transaction.docs[index]!
    const $from = document.resolve(step.from)
    const $to = document.resolve(step.to)
    let inline = step.slice.openStart === 0 && step.slice.openEnd === 0
    step.slice.content.forEach((node) => {
      inline = inline && node.isInline
    })
    return inline && $from.parent.isTextblock && $from.sameParent($to)
  })
}

export const HistoryBoundary = Extension.create({
  name: 'votionHistoryBoundary',

  addStorage() {
    return { block: null as unknown }
  },

  dispatchTransaction({ transaction, next }) {
    const tracked = transaction.docChanged && transaction.getMeta('addToHistory') !== false && !isChangeOrigin(transaction)
    if (tracked && (!isInlineEdit(transaction) || editedBlock(this.editor.state) !== this.storage.block)) {
      const undoManager = yUndoPluginKey.getState(this.editor.state)?.undoManager
      if (undoManager) {
        undoManager.stopCapturing()
      } else {
        closeHistory(transaction)
      }
    }
    next(transaction)
    if (tracked) {
      this.storage.block = editedBlock(this.editor.state)
    }
  },
})
