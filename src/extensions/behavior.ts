import { Extension, type Editor } from '@tiptap/core'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { ResolvedBlockDefinition } from '../blocks/defineBlock'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { GapCursor } from '@tiptap/pm/gapcursor'
import { inheritHistory } from './ids'
import { selectBlockMeta } from './blockSelection'
import { listTypes } from './blockMove'

export interface BehaviorOptions {
  blocks: ResolvedBlockDefinition[]
  lockedNodes: string[]
  withTitle: boolean
  trailingParagraph: boolean
}

export interface BehaviorStorage {
  lockedNodes: Set<string>
}

export const allowLockedMeta = 'votion:allowLocked'

function lockedKeys(doc: ProseMirrorNode, locked: Set<string>): Map<string, number> {
  const keys = new Map<string, number>()
  if (locked.size === 0) {
    return keys
  }
  doc.descendants((node) => {
    if (locked.has(node.type.name)) {
      keys.set(node.type.name, (keys.get(node.type.name) ?? 0) + 1)
    }
    return !node.isTextblock
  })
  return keys
}

export function removesLockedNode(before: ProseMirrorNode, after: ProseMirrorNode, locked: Set<string>): boolean {
  const previous = lockedKeys(before, locked)
  if (previous.size === 0) {
    return false
  }
  const next = lockedKeys(after, locked)
  for (const [key, count] of previous) {
    if ((next.get(key) ?? 0) < count) {
      return true
    }
  }
  return false
}

function topLevelPositions(doc: ProseMirrorNode, name: string): number[] {
  const positions: number[] = []
  doc.forEach((node, offset) => {
    if (node.type.name === name) {
      positions.push(offset)
    }
  })
  return positions
}

function nestedPositions(doc: ProseMirrorNode, name: string): number[] {
  const positions: number[] = []
  doc.descendants((node, position, parent) => {
    if (node.type.name === name && parent !== doc) {
      positions.push(position)
    }
    return !node.isTextblock
  })
  return positions
}

function isEditableNeighbour(node: ProseMirrorNode | null | undefined, neighbours: Set<string>): boolean {
  return !!node && (node.isTextblock || neighbours.has(node.type.name))
}

function enforcePinned(
  transaction: Transaction,
  schema: Schema,
  definition: ResolvedBlockDefinition,
  withTitle: boolean,
  neighbours: Set<string>,
): boolean {
  const type = schema.nodes[definition.name]
  const paragraph = schema.nodes.paragraph
  if (!type || !paragraph) {
    return false
  }
  let changed = false
  for (const position of nestedPositions(transaction.doc, definition.name).reverse()) {
    const node = transaction.doc.nodeAt(position)
    if (node) {
      transaction.delete(position, position + node.nodeSize)
      changed = true
    }
  }
  const positions = topLevelPositions(transaction.doc, definition.name)
  const keep = definition.placement === 'pinned-end' ? positions[positions.length - 1] : positions[0]
  for (const position of [...positions].reverse()) {
    if (position === keep) {
      continue
    }
    const node = transaction.doc.nodeAt(position)
    if (node) {
      transaction.delete(position, position + node.nodeSize)
      changed = true
    }
  }
  const remaining = topLevelPositions(transaction.doc, definition.name)
  let pinned = remaining[0] === undefined ? null : transaction.doc.nodeAt(remaining[0])
  if (remaining[0] !== undefined && pinned) {
    const startIndex = withTitle ? 1 : 0
    const index = transaction.doc.resolve(remaining[0]).index(0)
    const targetIndex = definition.placement === 'pinned-end' ? transaction.doc.childCount - 1 : startIndex
    if (index !== targetIndex) {
      transaction.delete(remaining[0], remaining[0] + pinned.nodeSize)
      changed = true
    } else {
      pinned = null
    }
  } else {
    pinned = type.createAndFill()
  }
  if (pinned) {
    const doc = transaction.doc
    if (definition.placement === 'pinned-end') {
      transaction.insert(doc.content.size, pinned)
    } else {
      let insertAt = 0
      if (withTitle && doc.firstChild) {
        insertAt = doc.firstChild.nodeSize
      }
      transaction.insert(insertAt, pinned)
    }
    changed = true
  }
  const doc = transaction.doc
  const index = topLevelIndex(doc, definition.name)
  if (index === null) {
    return changed
  }
  if (definition.placement === 'pinned-end') {
    const previous = index > 0 ? doc.child(index - 1) : null
    const previousIsTitle = withTitle && index - 1 === 0
    if (!isEditableNeighbour(previous, neighbours) || previousIsTitle) {
      transaction.insert(positionOfIndex(doc, index), paragraph.create())
      changed = true
    }
  } else {
    const next = index + 1 < doc.childCount ? doc.child(index + 1) : null
    if (!isEditableNeighbour(next, neighbours)) {
      transaction.insert(positionOfIndex(doc, index + 1), paragraph.create())
      changed = true
    }
  }
  return changed
}

function topLevelIndex(doc: ProseMirrorNode, name: string): number | null {
  for (let index = 0; index < doc.childCount; index++) {
    if (doc.child(index).type.name === name) {
      return index
    }
  }
  return null
}

function positionOfIndex(doc: ProseMirrorNode, index: number): number {
  let position = 0
  for (let current = 0; current < index; current++) {
    position += doc.child(current).nodeSize
  }
  return position
}

export function applyPinnedBlocks(state: EditorState, blocks: ResolvedBlockDefinition[], withTitle: boolean, transactions: readonly Transaction[] = []): Transaction | null {
  const pinned = blocks.filter((block) => block.placement !== 'flow')
  if (pinned.length === 0) {
    return null
  }
  const neighbours = new Set(blocks.filter((block) => block.pinnedNeighbour).map((block) => block.name))
  const transaction = state.tr
  let changed = false
  for (const definition of pinned) {
    changed = enforcePinned(transaction, state.schema, definition, withTitle, neighbours) || changed
  }
  if (!changed) {
    return null
  }
  transaction.setMeta(allowLockedMeta, true).setMeta('votion:pinned', true)
  const userEdit = transactions.some((item) => item.docChanged && item.getMeta('addToHistory') !== false && !isChangeOrigin(item))
  return userEdit ? transaction : transaction.setMeta('addToHistory', false)
}

const behaviorKey = new PluginKey('votionBehavior')

function emptyDocumentPlaceholder(doc: ProseMirrorNode, withTitle: boolean, pinned: Set<string>): DecorationSet {
  let first: number | null = null
  let empty = true
  doc.forEach((node, offset, index) => {
    if ((withTitle && index === 0) || pinned.has(node.type.name)) {
      return
    }
    empty = empty && first === null && node.type.name === 'paragraph' && node.content.size === 0
    first = first ?? offset
  })
  if (!empty || first === null) {
    return DecorationSet.empty
  }
  const node = doc.nodeAt(first)!
  return DecorationSet.create(doc, [Decoration.node(first, first + node.nodeSize, { class: 'votion-placeholder-visible' })])
}

function deleteAroundLocked(editor: Editor): boolean {
  const { state } = editor
  const { selection } = state
  const locked = (editor.storage as unknown as { votionBehavior?: BehaviorStorage }).votionBehavior?.lockedNodes
  if (selection.empty || !locked?.size) {
    return false
  }
  const kept: { from: number; to: number }[] = []
  state.doc.nodesBetween(selection.from, selection.to, (node, position) => {
    if (locked.has(node.type.name)) {
      kept.push({ from: position, to: position + node.nodeSize })
      return false
    }
    return !node.isTextblock
  })
  if (kept.length === 0) {
    return false
  }
  const transaction = state.tr
  let end = selection.to
  for (const range of kept.reverse()) {
    if (range.to < end) {
      transaction.delete(range.to, end)
    }
    end = Math.min(end, range.from)
  }
  if (selection.from < end) {
    transaction.delete(selection.from, end)
  }
  if (!transaction.docChanged) {
    return true
  }
  const position = transaction.mapping.map(selection.from)
  transaction.setSelection(Selection.near(transaction.doc.resolve(position)))
  editor.view.dispatch(transaction.scrollIntoView())
  if (!(editor.state.selection instanceof TextSelection)) {
    const target = Selection.findFrom(editor.state.doc.resolve(Math.min(position, editor.state.doc.content.size)), 1, true)
    if (target) {
      editor.view.dispatch(editor.state.tr.setSelection(target))
    }
  }
  return true
}

export const LockedDelete = Extension.create({
  name: 'votionLockedDelete',
  priority: 1000,

  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => deleteAroundLocked(editor),
      Delete: ({ editor }) => deleteAroundLocked(editor),
      Enter: ({ editor }) => {
        deleteAroundLocked(editor)
        return false
      },
    }
  },

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('votionLockedInput'),
        props: {
          handleTextInput: (view, _from, _to, text) => {
            if (!deleteAroundLocked(editor)) {
              return false
            }
            view.dispatch(view.state.tr.insertText(text))
            return true
          },
        },
      }),
    ]
  },
})

export const Behavior = Extension.create<BehaviorOptions, BehaviorStorage>({
  name: 'votionBehavior',

  addOptions() {
    return { blocks: [], lockedNodes: [], withTitle: false, trailingParagraph: true }
  },

  addStorage() {
    return { lockedNodes: new Set<string>() }
  },

  onBeforeCreate() {
    this.storage.lockedNodes = new Set([
      ...this.options.lockedNodes,
      ...this.options.blocks.filter((block) => block.locked).map((block) => block.name),
    ])
  },

  addKeyboardShortcuts() {
    return {
      'Mod-a': ({ editor }) => {
        const { doc, selection } = editor.state
        const titleSize = this.options.withTitle ? (doc.firstChild?.nodeSize ?? 0) : 0
        if (titleSize && selection.$head.pos < titleSize) {
          return editor.commands.setTextSelection({ from: 1, to: titleSize - 1 })
        }
        const { $from, $to } = selection
        if (selection instanceof TextSelection && $from.sameParent($to) && $from.parent.isTextblock && $from.parent.content.size > 0 && (selection.from !== $from.start() || selection.to !== $from.end())) {
          return editor.commands.setTextSelection({ from: $from.start(), to: $from.end() })
        }
        if (!titleSize) {
          return editor.commands.selectAll()
        }
        if (titleSize < doc.content.size) {
          editor.view.dispatch(editor.state.tr.setSelection(TextSelection.between(doc.resolve(titleSize), doc.resolve(doc.content.size))).setMeta(selectBlockMeta, true))
        }
        return true
      },
      Delete: ({ editor }) => {
        const { state } = editor
        const { selection } = state
        const { $from } = selection
        if (!selection.empty || !$from.parent.isTextblock || $from.parentOffset !== $from.parent.content.size) {
          return false
        }
        const after = $from.after()
        const list = state.doc.nodeAt(after)
        const item = list?.firstChild
        if (!list || !listTypes.has(list.type.name) || item?.childCount !== 1 || !item.firstChild!.isTextblock) {
          return false
        }
        const transaction = list.childCount === 1 ? state.tr.delete(after, after + list.nodeSize) : state.tr.delete(after + 1, after + 1 + item.nodeSize)
        transaction.insert($from.pos, item.firstChild!.content)
        editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, $from.pos)).scrollIntoView())
        return true
      },
    }
  },

  addProseMirrorPlugins() {
    const storage = this.storage
    const options = this.options
    const pinnedNames = new Set(options.blocks.filter((block) => block.placement !== 'flow').map((block) => block.name))
    return [
      new Plugin({
        key: behaviorKey,
        props: {
          decorations: (state) => emptyDocumentPlaceholder(state.doc, options.withTitle, pinnedNames),
        },
        filterTransaction: (transaction, state) => {
          if (!transaction.docChanged || transaction.getMeta(allowLockedMeta) || isChangeOrigin(transaction)) {
            return true
          }
          return !removesLockedNode(state.doc, transaction.doc, storage.lockedNodes)
        },
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((transaction) => transaction.docChanged) && !transactions.some((transaction) => transaction.getMeta('votion:init'))) {
            return null
          }
          if (transactions.every((transaction) => transaction.getMeta('votion:pinned'))) {
            return null
          }
          return applyPinnedBlocks(newState, options.blocks, options.withTitle, transactions)
        },
      }),
      new Plugin({
        key: new PluginKey('votionGapCursor'),
        appendTransaction: (transactions, _oldState, newState) => {
          const { selection } = newState
          if (!transactions.some((transaction) => transaction.selectionSet) || !(selection instanceof GapCursor)) {
            return null
          }
          const { nodeBefore, nodeAfter } = selection.$from
          if (nodeBefore?.type.spec.selectable !== false && nodeAfter?.type.spec.selectable !== false) {
            return null
          }
          const target = Selection.findFrom(selection.$from, -1, true) ?? Selection.findFrom(selection.$from, 1, true)
          return target ? newState.tr.setSelection(target) : null
        },
      }),
      new Plugin({
        key: new PluginKey('votionTrailingParagraph'),
        appendTransaction: (transactions, _oldState, newState) => {
          if (!options.trailingParagraph || !transactions.some((transaction) => transaction.docChanged || transaction.getMeta('votion:init'))) {
            return null
          }
          const last = newState.doc.lastChild
          const paragraph = newState.schema.nodes.paragraph
          if (!paragraph || (last && last.type === paragraph)) {
            return null
          }
          return inheritHistory(newState.tr.insert(newState.doc.content.size, paragraph.create()), transactions)
        },
      }),
    ]
  },
})
