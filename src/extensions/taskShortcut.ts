import { Extension, InputRule, wrappingInputRule } from '@tiptap/core'
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'

export const taskShortcutPattern = /^\[([ xX]?)\]\s$/

function listCopy(list: ProseMirrorNode, from: number, to: number): ProseMirrorNode | null {
  if (from >= to) {
    return null
  }
  const items: ProseMirrorNode[] = []
  for (let index = from; index < to; index++) {
    items.push(list.child(index))
  }
  return list.type.create(list.attrs, items)
}

export const TaskShortcut = Extension.create({
  name: 'votionTaskShortcut',

  priority: 200,

  addInputRules() {
    return [
      new InputRule({
        find: taskShortcutPattern,
        handler: ({ state, range, match }) => {
          const resolved = state.doc.resolve(range.from)
          const itemDepth = resolved.depth - 1
          if (itemDepth < 1 || resolved.node(itemDepth).type.name !== 'listItem') {
            return null
          }
          const schema = state.schema
          const taskList = schema.nodes.taskList
          const taskItem = schema.nodes.taskItem
          if (!taskList || !taskItem) {
            return null
          }
          const transaction = state.tr.delete(range.from, range.to)
          const current = transaction.doc.resolve(range.from)
          const list = current.node(itemDepth - 1)
          const index = current.index(itemDepth - 1)
          const item = list.child(index)
          const listStart = current.before(itemDepth - 1)
          const offset = range.from - current.start(itemDepth)
          const checked = (match[1] ?? '').toLowerCase() === 'x'
          const replacement = [
            listCopy(list, 0, index),
            taskList.create(null, taskItem.create({ checked }, item.content)),
            listCopy(list, index + 1, list.childCount),
          ].filter((node): node is ProseMirrorNode => node !== null)
          transaction.replaceWith(listStart, listStart + list.nodeSize, Fragment.from(replacement))
          const before = replacement[0] !== undefined && replacement[0].type !== taskList ? replacement[0].nodeSize : 0
          const cursor = listStart + before + 2 + offset
          transaction.setSelection(TextSelection.near(transaction.doc.resolve(Math.min(cursor, transaction.doc.content.size))))
        },
      }),
    ]
  },
})

export const QuoteShortcut = Extension.create({
  name: 'votionQuoteShortcut',

  addInputRules() {
    const blockquote = this.editor.schema.nodes.blockquote
    return blockquote ? [wrappingInputRule({ find: /^\s*"\s$/, type: blockquote })] : []
  },
})
