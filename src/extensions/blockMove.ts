import { Extension, type Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model'
import { NodeSelection, TextSelection, type Selection, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import type { BehaviorStorage } from './behavior'
import { selectBlockMeta } from './blockSelection'
import type { ResolvedBlockDefinition } from '../blocks/defineBlock'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blockMove: {
      moveBlockUp: () => ReturnType
      moveBlockDown: () => ReturnType
      duplicateBlock: () => ReturnType
      deleteBlock: () => ReturnType
    }
  }
}

export type MoveDirection = 'up' | 'down'

export interface MovableBlock {
  node: ProseMirrorNode
  position: number
  parent: ProseMirrorNode
  index: number
  parentStart: number
}

const itemTypes = new Set(['listItem', 'taskItem'])
export const listTypes = new Set(['bulletList', 'orderedList', 'taskList'])

function blockFromResolved(resolved: ResolvedPos, depth: number): MovableBlock {
  return {
    node: resolved.node(depth),
    position: resolved.before(depth),
    parent: resolved.node(depth - 1),
    index: resolved.index(depth - 1),
    parentStart: resolved.start(depth - 1),
  }
}

export function findMovableBlock(selection: Selection): MovableBlock | null {
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    const resolved = selection.$from
    if (selection.node.type.name === 'detailsSummary' && resolved.depth > 0) {
      return { node: resolved.parent, position: resolved.before(), parent: resolved.node(-1), index: resolved.index(-1), parentStart: resolved.start(-1) }
    }
    return {
      node: selection.node,
      position: selection.from,
      parent: resolved.parent,
      index: resolved.index(),
      parentStart: resolved.start(),
    }
  }
  const resolved = selection.$from
  let depth = resolved.depth
  while (depth > 0 && !resolved.node(depth).isBlock) {
    depth--
  }
  if (depth === 0) {
    return null
  }
  const parent = resolved.node(depth - 1)
  if (itemTypes.has(parent.type.name) && resolved.index(depth - 1) === 0 && depth - 1 > 0) {
    depth--
  } else if (parent.type.name === 'detailsSummary' && depth - 2 > 0) {
    depth -= 2
  }
  return blockFromResolved(resolved, depth)
}

function isFixed(editor: Editor, node: ProseMirrorNode): boolean {
  const behavior = (editor.storage as unknown as { votionBehavior?: BehaviorStorage }).votionBehavior
  if (behavior?.lockedNodes.has(node.type.name)) {
    return true
  }
  const definition = (editor.storage as unknown as Record<string, { definition?: ResolvedBlockDefinition }>)[node.type.name]?.definition
  return !!definition && definition.placement !== 'flow'
}

export function isTitle(editor: Editor, block: MovableBlock, index: number): boolean {
  const withTitle = (editor.extensionManager.extensions.find((extension) => extension.name === 'votionBehavior')?.options as { withTitle?: boolean } | undefined)?.withTitle
  return !!withTitle && block.parent.type.name === 'doc' && index === 0
}

function setMovedSelection(transaction: Transaction, selection: Selection, delta: number) {
  if (selection instanceof NodeSelection) {
    transaction.setSelection(NodeSelection.create(transaction.doc, selection.from + delta))
  } else {
    transaction.setSelection(TextSelection.create(transaction.doc, selection.anchor + delta, selection.head + delta))
  }
  transaction.scrollIntoView()
}

function moveAcrossLists(editor: Editor, transaction: Transaction, block: MovableBlock, direction: MoveDirection, dispatch: boolean): boolean | null {
  const $block = transaction.doc.resolve(block.position)
  const depth = listTypes.has(block.parent.type.name) ? $block.depth - 1 : $block.depth
  const container = $block.node(depth)
  if (itemTypes.has(container.type.name)) {
    return null
  }
  const start = $block.start(depth)
  const units: { node: ProseMirrorNode; list: ProseMirrorNode | null; child: number; position: number }[] = []
  container.forEach((child, offset, index) => {
    if (!listTypes.has(child.type.name)) {
      units.push({ node: child, list: null, child: index, position: start + offset })
      return
    }
    child.forEach((item, itemOffset) => units.push({ node: item, list: child, child: index, position: start + offset + 1 + itemOffset }))
  })
  const current = units.findIndex((unit) => unit.position === block.position)
  const target = current + (direction === 'up' ? -1 : 1)
  const moving = units[current]
  const neighbour = units[target]
  if (!moving || !neighbour || moving.list === neighbour.list) {
    return null
  }
  if (isFixed(editor, moving.node) || isFixed(editor, neighbour.node) || isTitle(editor, { ...block, parent: container }, neighbour.child)) {
    return false
  }
  if (!dispatch) {
    return true
  }
  units[current] = neighbour
  units[target] = moving
  const first = Math.max(0, Math.min(moving.child, neighbour.child) - 1)
  const last = Math.min(container.childCount - 1, Math.max(moving.child, neighbour.child) + 1)
  const nodes: ProseMirrorNode[] = []
  let group = null as { list: ProseMirrorNode; items: ProseMirrorNode[] } | null
  let size = 0
  let movedOffset = 0
  const flush = () => {
    if (group) {
      nodes.push(group.list.type.create(group.list.attrs, group.items))
      size += nodes[nodes.length - 1]!.nodeSize
    }
    group = null
  }
  for (const unit of units.filter((item) => item.child >= first && item.child <= last)) {
    if (!unit.list || group?.list.type !== unit.list.type) {
      flush()
    }
    if (unit === moving) {
      movedOffset = size + (group ? 1 + group.items.reduce((total, item) => total + item.nodeSize, 0) : unit.list ? 1 : 0)
    }
    if (unit.list) {
      group ??= { list: unit.list, items: [] }
      group.items.push(unit.node)
    } else {
      nodes.push(unit.node)
      size += unit.node.nodeSize
    }
  }
  flush()
  const from = $block.posAtIndex(first, depth)
  const selection = transaction.selection
  transaction.replaceWith(from, $block.posAtIndex(last + 1, depth), nodes)
  setMovedSelection(transaction, selection, from + movedOffset - moving.position)
  return true
}

export function moveBlock(editor: Editor, transaction: Transaction, direction: MoveDirection, dispatch: boolean): boolean {
  const block = findMovableBlock(transaction.selection)
  if (!block) {
    return false
  }
  const across = moveAcrossLists(editor, transaction, block, direction, dispatch)
  if (across !== null) {
    return across
  }
  const siblingIndex = direction === 'up' ? block.index - 1 : block.index + 1
  if (siblingIndex < 0 || siblingIndex >= block.parent.childCount) {
    return false
  }
  const sibling = block.parent.child(siblingIndex)
  if (isFixed(editor, block.node) || isFixed(editor, sibling) || isTitle(editor, block, siblingIndex) || isTitle(editor, block, block.index)) {
    return false
  }
  if (!dispatch) {
    return true
  }
  const selection = transaction.selection
  const start = direction === 'up' ? block.position - sibling.nodeSize : block.position
  const end = direction === 'up' ? block.position + block.node.nodeSize : block.position + block.node.nodeSize + sibling.nodeSize
  const ordered = direction === 'up' ? [block.node, sibling] : [sibling, block.node]
  transaction.replaceWith(start, end, ordered)
  setMovedSelection(transaction, selection, direction === 'up' ? -sibling.nodeSize : sibling.nodeSize)
  return true
}

export function animateMove(view: EditorView, before: DOMRect | null, position: number) {
  if (!before || typeof window === 'undefined') {
    return
  }
  const element = view.nodeDOM(position)
  if (!(element instanceof HTMLElement)) {
    return
  }
  const after = element.getBoundingClientRect()
  const offset = before.top - after.top
  if (offset === 0) {
    return
  }
  element.classList.remove('votion-flip')
  element.style.transform = `translateY(${offset}px)`
  void element.offsetHeight
  element.classList.add('votion-flip')
  element.style.transform = ''
  const cleanup = () => {
    element.classList.remove('votion-flip')
    element.removeEventListener('transitionend', cleanup)
  }
  element.addEventListener('transitionend', cleanup)
}

function moveCommand(direction: MoveDirection) {
  return ({ editor, tr, dispatch }: { editor: Editor; tr: Transaction; dispatch?: unknown }) => {
    if (!dispatch) {
      return moveBlock(editor, tr, direction, false)
    }
    const block = findMovableBlock(tr.selection)
    const element = block ? editor.view.nodeDOM(block.position) : null
    const before = element instanceof HTMLElement ? element.getBoundingClientRect() : null
    const moved = moveBlock(editor, tr, direction, true)
    if (moved) {
      queueMicrotask(() => {
        const updated = findMovableBlock(editor.state.selection)
        if (updated && !editor.isDestroyed) {
          animateMove(editor.view, before, updated.position)
        }
      })
    }
    return moved
  }
}

export const BlockMove = Extension.create({
  name: 'votionBlockMove',

  addCommands() {
    return {
      moveBlockUp: () => moveCommand('up'),
      moveBlockDown: () => moveCommand('down'),
      duplicateBlock:
        () =>
        ({ editor, tr, dispatch }) => {
          const block = findMovableBlock(tr.selection)
          if (!block || isFixed(editor, block.node)) {
            return false
          }
          if (dispatch) {
            const copy = block.node.type.create({ ...block.node.attrs, id: null }, block.node.content, block.node.marks)
            tr.insert(block.position + block.node.nodeSize, copy)
            if (tr.selection instanceof NodeSelection) {
              tr.setSelection(NodeSelection.create(tr.doc, block.position + block.node.nodeSize)).setMeta(selectBlockMeta, true)
            }
          }
          return true
        },
      deleteBlock:
        () =>
        ({ editor, tr, dispatch }) => {
          const block = findMovableBlock(tr.selection)
          if (!block || isFixed(editor, block.node)) {
            return false
          }
          if (dispatch) {
            tr.delete(block.position, block.position + block.node.nodeSize)
          }
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    return {
      'Alt-Shift-ArrowUp': () => this.editor.commands.moveBlockUp(),
      'Alt-Shift-ArrowDown': () => this.editor.commands.moveBlockDown(),
      'Mod-Shift-ArrowUp': () => this.editor.commands.moveBlockUp(),
      'Mod-Shift-ArrowDown': () => this.editor.commands.moveBlockDown(),
      'Mod-d': () => this.editor.commands.duplicateBlock(),
    }
  },
})
