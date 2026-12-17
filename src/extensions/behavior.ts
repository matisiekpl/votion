import { Extension, type Editor } from '@tiptap/core'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import { Fragment, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { ResolvedBlockDefinition } from '../blocks/defineBlock'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { GapCursor } from '@tiptap/pm/gapcursor'
import { liftTarget } from '@tiptap/pm/transform'
import { inheritHistory } from './ids'
import { selectBlockMeta, spansBlocks } from './blockSelection'
import { containerTypes, isOpenContainer, listTypes, selectedRange, setMovedSelection } from './blockMove'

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

function removeEmptyBlock(editor: Editor): boolean {
  const { state } = editor
  const { selection } = state
  const { $from } = selection
  const item = $from.depth > 1 && ['listItem', 'taskItem'].includes($from.node(-1).type.name)
  const depth = item ? $from.depth - 1 : $from.depth
  const next = $from.index(depth - 1) < $from.node(depth - 1).childCount - 1 ? $from.node(depth - 1).child($from.index(depth - 1) + 1) : null
  if (!selection.empty || $from.parent.type.name !== 'paragraph' || $from.parent.content.size > 0 || (item && $from.node(-1).childCount > 1) || !next || next.isAtom) {
    return false
  }
  const transaction = state.tr.delete($from.before(depth), $from.after(depth))
  editor.view.dispatch(transaction.setSelection(Selection.near(transaction.doc.resolve($from.before(depth)), 1)).scrollIntoView())
  return true
}

function adjacentListJoins(node: ProseMirrorNode, start: number, joins: number[]) {
  let previous: ProseMirrorNode | null = null
  node.forEach((child, offset) => {
    if (previous?.type === child.type && listTypes.has(child.type.name) && (child.type.name !== 'orderedList' || child.attrs.start === 1)) {
      joins.push(start + offset)
    }
    if (!child.isTextblock && !child.isAtom) {
      adjacentListJoins(child, start + offset + 1, joins)
    }
    previous = child
  })
  return joins
}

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
      Enter: ({ editor }) => {
        const { state } = editor
        const { selection } = state
        const { $from, $to } = selection
        const line = $from.parent.type.spec.code ? $from.parent.textBetween(0, $from.parentOffset).split('\n').pop()! : ''
        const indent = /^[ \t]*/.exec(line)![0]
        if (indent && $from.sameParent($to)) {
          editor.view.dispatch(state.tr.insertText(`\n${indent}`, selection.from, selection.to).scrollIntoView())
          return true
        }
        if (selection.empty && $from.parent.type.name === 'heading' && $from.parent.content.size === 0) {
          return editor.commands.setParagraph()
        }
        if (selection.empty && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0 && $from.depth > 3 && ['listItem', 'taskItem'].includes($from.node(-1).type.name) && $from.node(-1).childCount === 1 && $from.index(-2) === $from.node(-2).childCount - 1 && containerTypes.has($from.node(-3).type.name) && $from.index(-3) === $from.node(-3).childCount - 1) {
          const list = $from.node(-2)
          const transaction = state.tr
          if (list.childCount > 1) {
            transaction.delete($from.before(-1), $from.after(-1))
          } else if ($from.node(-3).childCount > 1) {
            transaction.delete($from.before(-2), $from.after(-2))
          } else {
            transaction.replaceWith($from.before(-2), $from.after(-2), state.schema.nodes.paragraph!.create())
          }
          const position = transaction.mapping.map($from.after($from.node(-3).type.name === 'detailsContent' ? -4 : -3))
          transaction.insert(position, list.type.create(null, $from.node(-1).type.createAndFill()!))
          editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, position + 3)).scrollIntoView())
          return true
        }
        if (selection.empty && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0 && $from.depth > 1 && $from.node(-1).type.name === 'callout' && $from.index(-1) === $from.node(-1).childCount - 1) {
          const transaction = state.tr
          if ($from.node(-1).childCount > 1) {
            transaction.delete($from.before(), $from.after())
          }
          const position = transaction.mapping.map($from.after(-1))
          transaction.insert(position, state.schema.nodes.paragraph!.create())
          editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, position + 1)).scrollIntoView())
          return true
        }
        const wrapper = $from.depth > 1 ? $from.node(-1).type.name : ''
        if (selection.empty && $from.parentOffset === 0 && $from.parent.content.size > 0 && $from.index(-1) === 0 && ((wrapper === 'blockquote' && $from.parent.type.name === 'paragraph') || $from.parent.type.name === 'detailsSummary' || (wrapper === 'taskItem' && $from.node(-1).attrs.checked))) {
          const empty = wrapper === 'blockquote' ? state.schema.nodes.paragraph!.create() : $from.node(-1).type.createAndFill(wrapper === 'taskItem' ? { checked: true } : null)!
          const transaction = state.tr.insert($from.before(-1), empty)
          editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, $from.pos + empty.nodeSize)).scrollIntoView())
          return true
        }
        if (!(selection instanceof TextSelection) || !$from.sameParent($to) || $from.parentOffset === 0 || (this.options.withTitle && $from.depth === 1 && $from.index(0) === 0)) {
          return false
        }
        const heading = $from.parent.type.name === 'heading'
        const quote = $from.depth > 1 && $from.parent.type.name === 'paragraph' && $from.node(-1).type.name === 'blockquote'
        if (!quote && !(heading && $to.parentOffset < $to.parent.content.size)) {
          return false
        }
        const transaction = state.tr.deleteSelection()
        const position = transaction.selection.from
        transaction.split(position, 1, [{ type: state.schema.nodes.paragraph! }])
        let caret = position + 2
        if (quote) {
          const $start = transaction.doc.resolve(caret)
          const range = $start.blockRange(transaction.doc.resolve($start.end(-1)))
          const target = range && liftTarget(range)
          if (range && target !== null && target !== undefined) {
            const steps = transaction.steps.length
            transaction.lift(range, target)
            caret = transaction.mapping.slice(steps).map(caret)
          }
        }
        editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, caret)).scrollIntoView())
        return true
      },
      'Mod-Backspace': ({ editor }) => {
        const { state } = editor
        const { selection } = state
        const { $from } = selection
        const previous = selection.empty && $from.parent.isTextblock && $from.parentOffset === 0 ? Selection.findFrom(state.doc.resolve($from.before()), -1, true) : null
        if (!previous || previous.$from.parent.type.spec.code || $from.parent.type.spec.code || (this.options.withTitle && previous.$from.depth === 1 && previous.$from.index(0) === 0)) {
          return false
        }
        let depth = $from.depth
        while (depth > 1 && $from.node(depth - 1).childCount === 1) {
          depth -= 1
        }
        if (!$from.node(depth - 1).canReplace($from.index(depth - 1), $from.index(depth - 1) + 1)) {
          return false
        }
        const transaction = state.tr.delete($from.before(depth), $from.after(depth)).insert(previous.from, $from.parent.content)
        editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, previous.from)).scrollIntoView())
        return true
      },
      Backspace: ({ editor }) => {
        if (editor.state.plugins.some((plugin) => (plugin.spec as { isInputRules?: boolean }).isInputRules && plugin.getState(editor.state))) {
          editor.view.dispatch(editor.state.tr.setSelection(editor.state.selection).setMeta('addToHistory', false))
        }
        const { state } = editor
        const { selection } = state
        const { $from } = selection
        if (selection.empty && $from.parent.type.spec.code && $from.parentOffset === 0 && $from.parent.content.size > 0) {
          return true
        }
        if (!selection.empty || !$from.parent.isTextblock || $from.parent.type.spec.code || $from.parentOffset !== 0) {
          return false
        }
        const range = $from.depth > 2 && listTypes.has($from.node(-2).type.name) && ($from.index(-1) > 0 || ($from.depth > 4 && listTypes.has($from.node(-4).type.name))) ? $from.blockRange(state.doc.resolve($from.end(-1))) : null
        const target = range ? liftTarget(range) : null
        if (range && target !== null) {
          editor.view.dispatch(state.tr.lift(range, target).scrollIntoView())
          return true
        }
        const container = $from.node(-1)
        const first = $from.index(-1) === 0 && containerTypes.has(container.type.name)
        const sibling = $from.index(-1) > 0 ? container.child($from.index(-1) - 1) : null
        const siblingPosition = $from.before() - (sibling?.nodeSize ?? 0)
        if (!first && sibling?.type.name !== 'callout' && sibling?.type.name !== 'details' && sibling?.type.name !== 'horizontalRule') {
          return false
        }
        const filler = sibling?.type.name === 'details' && sibling.lastChild!.childCount === 1 && sibling.lastChild!.firstChild!.isTextblock && sibling.lastChild!.firstChild!.content.size === 0
        const previous = !first && sibling?.type.name === 'details' && (filler || !isOpenContainer(editor, sibling, siblingPosition)) ? TextSelection.create(state.doc, siblingPosition + sibling.firstChild!.nodeSize) : Selection.findFrom(state.doc.resolve($from.before()), -1, true)
        if (!previous || !previous.$from.parent.canReplace(previous.$from.parent.childCount, previous.$from.parent.childCount, $from.parent.content)) {
          return false
        }
        const transaction = state.tr
        if (!first || container.childCount > 1) {
          transaction.delete($from.before(), $from.after())
        } else if (container.type.name === 'callout') {
          transaction.delete($from.before(-1), $from.after(-1))
        } else {
          transaction.replaceWith($from.before(), $from.after(), state.schema.nodes.paragraph!.create())
        }
        transaction.insert(previous.from, $from.parent.content)
        editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, previous.from)).scrollIntoView())
        return true
      },
      Delete: ({ editor }) => {
        if (removeEmptyBlock(editor)) {
          return true
        }
        const { state } = editor
        const { selection } = state
        const { $from } = selection
        if (!selection.empty || !$from.parent.isTextblock || $from.parentOffset !== $from.parent.content.size) {
          return false
        }
        let depth = $from.depth
        while (depth > 2 && ['listItem', 'taskItem'].includes($from.node(depth - 1).type.name) && $from.index(depth - 1) === $from.node(depth - 1).childCount - 1 && $from.index(depth - 2) === $from.node(depth - 2).childCount - 1) {
          depth -= 2
        }
        const container = $from.node(depth - 1)
        const leaving = depth > 1 && containerTypes.has(container.type.name) && $from.index(depth - 1) === container.childCount - 1
        const summary = $from.parent.type.name === 'detailsSummary'
        const open = summary && isOpenContainer(editor, $from.node(-1), $from.before(-1))
        let after = open ? $from.after() + 1 : summary ? $from.after(-1) : leaving ? $from.after(container.type.name === 'callout' ? depth - 1 : depth - 2) : $from.after(depth)
        const divider = !leaving && state.doc.nodeAt(after)?.type.name === 'horizontalRule'
        if (divider) {
          after += state.doc.nodeAt(after)!.nodeSize
        }
        const next = state.doc.nodeAt(after)
        const transaction = state.tr
        let source: ProseMirrorNode
        if (next && listTypes.has(next.type.name) && next.firstChild!.firstChild!.isTextblock) {
          const item = next.firstChild!
          source = item.firstChild!
          const blocks: ProseMirrorNode[] = []
          item.content.cut(source.nodeSize).addToEnd(next.copy(next.content.cut(item.nodeSize))).forEach((node) => {
            const last = blocks[blocks.length - 1]
            if (last?.type === node.type && listTypes.has(node.type.name)) {
              blocks[blocks.length - 1] = last.copy(last.content.append(node.content))
            } else if (node.childCount > 0 || !listTypes.has(node.type.name)) {
              blocks.push(node)
            }
          })
          transaction.replaceWith(after, after + next.nodeSize, blocks)
        } else if ((next?.type.name === 'callout' || next?.type.name === 'blockquote') && next.firstChild!.isTextblock && !next.firstChild!.type.spec.code) {
          source = next.firstChild!
          transaction.delete(next.childCount === 1 ? after : after + 1, next.childCount === 1 ? after + next.nodeSize : after + 1 + source.nodeSize)
        } else if (next?.type.name === 'details') {
          source = next.firstChild!
          transaction.replaceWith(after, after + next.nodeSize, next.lastChild!.content)
        } else if ((leaving || divider || summary || depth < $from.depth) && next?.isTextblock && (!next.type.spec.code || (summary && !open))) {
          source = next
          if (open && $from.node(-1).lastChild!.childCount === 1) {
            transaction.replaceWith(after, after + next.nodeSize, state.schema.nodes.paragraph!.create())
          } else {
            transaction.delete(after, after + next.nodeSize)
          }
        } else {
          return false
        }
        const text = source.textBetween(0, source.content.size, undefined, '\n')
        transaction.insert($from.pos, !$from.parent.type.spec.code ? source.content : text ? state.schema.text(text) : Fragment.empty)
        editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, $from.pos)).scrollIntoView())
        return true
      },
      Tab: ({ editor }) => {
        const { state } = editor
        const { $from } = state.selection
        const range = selectedRange(editor, state.selection) ?? ($from.parent.type.name === 'detailsSummary' ? state.doc.resolve($from.before(-1)).blockRange(state.doc.resolve($from.after(-1))) : $from.blockRange())
        const sibling = range && range.startIndex > 0 && !listTypes.has(range.parent.type.name) && !$from.parent.type.spec.code ? range.parent.child(range.startIndex - 1) : null
        if (range && sibling && (sibling.type.name === 'details' || listTypes.has(sibling.type.name))) {
          const siblingPosition = range.start - sibling.nodeSize
          if (sibling.type.name === 'details' && !isOpenContainer(editor, sibling, siblingPosition)) {
            (editor.view.nodeDOM(siblingPosition) as HTMLElement | null)?.querySelector<HTMLButtonElement>(':scope > button')?.click()
          }
          const last = sibling.lastChild!
          const filler = sibling.type.name === 'details' && last.childCount === 1 && last.firstChild!.isTextblock && last.firstChild!.content.size === 0 ? last.firstChild!.nodeSize : 0
          const transaction = state.tr.delete(range.start, range.end).replaceWith(range.start - 2 - filler, range.start - 2, state.doc.slice(range.start, range.end).content)
          setMovedSelection(transaction, state.selection, -2 - filler)
          editor.view.dispatch(spansBlocks(state) ? transaction.setMeta(selectBlockMeta, true) : transaction)
          return true
        }
        if ($from.depth < 3 || !['listItem', 'taskItem'].includes($from.node(-1).type.name) || $from.index(-2) !== 0 || $from.index(-3) === 0) {
          return false
        }
        const list = $from.node(-2)
        const previous = $from.node(-3).child($from.index(-3) - 1)
        const toggle = previous.type.name === 'details'
        if (!listTypes.has(previous.type.name) && !toggle) {
          return false
        }
        const item = $from.node(-1)
        const last = previous.lastChild!
        const lastPosition = $from.before(-2) - 1 - last.nodeSize
        if (toggle && !isOpenContainer(editor, previous, $from.before(-2) - previous.nodeSize)) {
          (editor.view.nodeDOM($from.before(-2) - previous.nodeSize) as HTMLElement | null)?.querySelector<HTMLButtonElement>(':scope > button')?.click()
        }
        const empty = toggle && last.childCount === 1 && last.firstChild!.isTextblock && last.firstChild!.content.size === 0
        const moved = empty ? last.copy(Fragment.from(list.type.create(list.attrs, item))) : last.lastChild!.type === list.type ? last.copy(last.content.replaceChild(last.childCount - 1, last.lastChild!.copy(last.lastChild!.content.addToEnd(item)))) : last.copy(last.content.addToEnd(list.type.create(list.attrs, item)))
        const transaction = list.childCount === 1 ? state.tr.delete($from.before(-2), $from.after(-2)) : state.tr.delete($from.before(-1), $from.after(-1))
        transaction.replaceWith(lastPosition, lastPosition + last.nodeSize, moved)
        const start = lastPosition + moved.nodeSize - 2 - item.nodeSize
        editor.view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, start + ($from.pos - $from.before(-1)))).scrollIntoView())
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
        key: new PluginKey('votionJoinLists'),
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((transaction) => transaction.docChanged && !isChangeOrigin(transaction))) {
            return null
          }
          const joins = adjacentListJoins(newState.doc, 0, [])
          if (joins.length === 0) {
            return null
          }
          const transaction = newState.tr
          joins.reverse().forEach((position) => transaction.join(position))
          return inheritHistory(transaction, transactions)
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
