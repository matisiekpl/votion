import { Extension, InputRule, markInputRule, textblockTypeInputRule, wrappingInputRule, type ChainedCommands } from '@tiptap/core'
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { listTypes } from './blockMove'
import { selectBlockMeta, selectedBlocks, spansBlocks } from './blockSelection'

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
    return blockquote ? [wrappingInputRule({ find: /^\s*["|]\s$/, type: blockquote })] : []
  },
})

export const TurnIntoShortcut = Extension.create({
  name: 'votionTurnIntoShortcut',
  priority: 200,

  addInputRules() {
    const { orderedList, codeBlock } = this.editor.schema.nodes
    const { strike } = this.editor.schema.marks
    return [
      ...(orderedList ? [wrappingInputRule({ find: /^(\d+)\)\s$/, type: orderedList, getAttributes: (match) => ({ start: Number(match[1]) }), joinPredicate: (match, node) => node.childCount + node.attrs.start === Number(match[1]) })] : []),
      ...(codeBlock ? [textblockTypeInputRule({ find: /^```$/, type: codeBlock })] : []),
      ...(strike ? [markInputRule({ find: /(?:^|\s)(~(?!\s)([^~]+)(?<!\s)~)$/, type: strike })] : []),
      new InputRule({
        find: /^(?:(#{1,3}|[-+*]|\d+[.)]|>|"|\|)\s|(```|---|—-))$/,
        handler: ({ state, range, match, chain }) => {
          const $from = state.doc.resolve(range.from)
          const marker = match[1] ?? match[2]!
          const list = $from.depth > 2 && $from.index(-1) === 0 ? $from.node(-2).type.name : ''
          const target = marker.startsWith('#') ? 'heading' : /^[-+*]$/.test(marker) ? 'bulletList' : /^\d/.test(marker) ? 'orderedList' : marker === '```' ? 'codeBlock' : ['---', '—-'].includes(marker) ? 'horizontalRule' : marker === '>' ? 'details' : 'blockquote'
          const toggle = target === 'details' && $from.parent.type.name === 'paragraph'
          if (!toggle && (!['bulletList', 'orderedList', 'taskList'].includes(list) || list === target)) {
            return null
          }
          const turn = chain().deleteRange(range).clearNodes()
          if (target === 'heading') {
            turn.setNode('heading', { level: marker.length })
          } else if (target === 'bulletList') {
            turn.toggleBulletList()
          } else if (target === 'orderedList') {
            turn.toggleOrderedList().updateAttributes('orderedList', { start: parseInt(marker, 10) })
          } else if (target === 'codeBlock') {
            turn.setCodeBlock()
          } else if (target === 'horizontalRule') {
            turn.command(({ tr }) => {
              const position = tr.selection.$from.before()
              tr.replaceWith(position, tr.selection.$from.after(), [state.schema.nodes.horizontalRule!.create(), state.schema.nodes.paragraph!.create()])
              tr.setSelection(TextSelection.create(tr.doc, position + 2))
              return true
            })
          } else if (target === 'details') {
            turn.setDetails().command(({ tr }) => {
              tr.setSelection(TextSelection.create(tr.doc, tr.selection.$from.start()))
              return true
            })
          } else {
            turn.wrapIn('blockquote')
          }
          turn.run()
        },
      }),
    ]
  },

  addKeyboardShortcuts() {
    const editor = this.editor
    const turnInto = (active: boolean, build: (chain: ChainedCommands) => ChainedCommands) => {
      const { state } = editor
      const blocks = spansBlocks(state) ? selectedBlocks(state) : []
      if (blocks.length > 0) {
        let chain = editor.chain()
        for (const { node, position } of [...blocks].reverse()) {
          if (node.isTextblock || node.firstChild?.isTextblock) {
            chain = chain.setTextSelection(node.isTextblock ? position + 1 : position + 2)
            chain = build((node.type.name === 'details' ? chain.unsetDetails() : chain).clearNodes())
          }
        }
        const last = blocks[blocks.length - 1]!
        chain.command(({ tr }) => {
          const start = tr.mapping.map(blocks[0]!.position, -1)
          const end = tr.mapping.map(last.position + last.node.nodeSize, 1)
          const single = state.selection instanceof NodeSelection ? start + (listTypes.has(tr.doc.nodeAt(start)!.type.name) ? 1 : 0) : null
          tr.setSelection(single === null ? TextSelection.between(tr.doc.resolve(start), tr.doc.resolve(end)) : NodeSelection.create(tr.doc, single)).setMeta(selectBlockMeta, true)
          return true
        }).run()
        return true
      }
      if (active) {
        return true
      }
      const chain = editor.chain()
      const { $from } = editor.state.selection
      build(($from.parent.type.name === 'detailsSummary' ? chain.unsetDetails() : chain).clearNodes())
        .command(({ tr }) => {
          tr.setSelection(TextSelection.create(tr.doc, Math.min(tr.selection.$from.start() + $from.parentOffset, tr.selection.$from.end())))
          return true
        })
        .run()
      return true
    }
    const toggleToList = (type: 'bulletList' | 'orderedList' | 'taskList') => {
      const { state } = editor
      const { $from } = state.selection
      if ($from.parent.type.name !== 'detailsSummary' || spansBlocks(state)) {
        return false
      }
      const { schema } = state
      const body = $from.node(-1).lastChild!
      const children = body.childCount > 1 || !body.firstChild!.isTextblock || body.firstChild!.content.size > 0 ? body.content : Fragment.empty
      const item = (type === 'taskList' ? schema.nodes.taskItem! : schema.nodes.listItem!).create(null, Fragment.from(schema.nodes.paragraph!.create(null, $from.parent.content)).append(children))
      const transaction = state.tr.replaceWith($from.before(-1), $from.after(-1), schema.nodes[type]!.create(null, item))
      editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, $from.pos + 1)).scrollIntoView())
      return true
    }
    return {
      'Mod-Alt-0': () => turnInto(false, (chain) => chain.setParagraph()),
      ...Object.fromEntries(([1, 2, 3] as const).map((level) => [`Mod-Alt-${level}`, () => turnInto(editor.isActive('heading', { level }), (chain) => chain.setHeading({ level }))])),
      'Mod-Alt-4': () => toggleToList('taskList') || turnInto(editor.isActive('taskList'), (chain) => chain.toggleTaskList()),
      'Mod-Alt-5': () => toggleToList('bulletList') || turnInto(editor.isActive('bulletList'), (chain) => chain.toggleBulletList()),
      'Mod-Alt-6': () => toggleToList('orderedList') || turnInto(editor.isActive('orderedList'), (chain) => chain.toggleOrderedList()),
      'Mod-Alt-7': () => turnInto(editor.isActive('details'), (chain) => chain.setDetails()),
      'Mod-Alt-8': () => turnInto(editor.isActive('codeBlock'), (chain) => chain.setCodeBlock()),
    }
  },
})
