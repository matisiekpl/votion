import { Extension, type Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode, NodeRange, ResolvedPos, Slice } from '@tiptap/pm/model'
import { NodeSelection, Plugin, TextSelection, type Selection, type Transaction } from '@tiptap/pm/state'
import { dropPoint } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'
import type { BehaviorStorage } from './behavior'
import { selectBlockMeta, spansBlocks } from './blockSelection'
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
export const containerTypes = new Set(['callout', 'detailsContent'])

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
  } else if (resolved.node(depth).type.name === 'detailsSummary') {
    depth--
  } else if (parent.type.name === 'blockquote') {
    depth--
  }
  return blockFromResolved(resolved, depth)
}

export function isFixed(editor: Editor, node: ProseMirrorNode): boolean {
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

export function setMovedSelection(transaction: Transaction, selection: Selection, delta: number) {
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

export function isOpenContainer(editor: Editor, node: ProseMirrorNode, position: number): boolean {
  if (node.type.name === 'callout') {
    return true
  }
  const element = node.type.name === 'details' ? editor.view.nodeDOM(position) : null
  return element instanceof HTMLElement && element.classList.contains('is-open')
}

function moveAcrossContainers(editor: Editor, transaction: Transaction, block: MovableBlock, direction: MoveDirection, dispatch: boolean): boolean | null {
  const $block = transaction.doc.resolve(block.position)
  const siblingIndex = direction === 'up' ? block.index - 1 : block.index + 1
  let target: number
  let replace: { from: number; to: number } | null = null
  if (siblingIndex < 0 || siblingIndex >= block.parent.childCount) {
    if (!containerTypes.has(block.parent.type.name)) {
      return null
    }
    const depth = block.parent.type.name === 'detailsContent' ? $block.depth - 1 : $block.depth
    target = direction === 'up' ? $block.before(depth) : $block.after(depth)
  } else {
    const sibling = block.parent.child(siblingIndex)
    const siblingPosition = direction === 'up' ? block.position - sibling.nodeSize : block.position + block.node.nodeSize
    if (!isOpenContainer(editor, sibling, siblingPosition)) {
      return null
    }
    if (isFixed(editor, block.node) || isFixed(editor, sibling)) {
      return false
    }
    const inner = sibling.type.name === 'details' ? sibling.lastChild! : sibling
    const innerStart = sibling.type.name === 'details' ? siblingPosition + 1 + sibling.firstChild!.nodeSize + 1 : siblingPosition + 1
    const innerEnd = innerStart + inner.content.size
    const only = inner.childCount === 1 ? inner.firstChild! : null
    if (only?.type.name === 'paragraph' && only.content.size === 0) {
      replace = { from: innerStart, to: innerEnd }
    }
    target = direction === 'up' ? innerEnd : innerStart
  }
  if (isFixed(editor, block.node)) {
    return false
  }
  if (!dispatch) {
    return true
  }
  const selection = transaction.selection
  const steps = transaction.steps.length
  if (block.parent.childCount === 1) {
    transaction.replaceWith(block.position, block.position + block.node.nodeSize, transaction.doc.type.schema.nodes.paragraph!.create())
  } else {
    transaction.delete(block.position, block.position + block.node.nodeSize)
  }
  const mapping = transaction.mapping.slice(steps)
  const position = replace ? mapping.map(replace.from) : mapping.map(target)
  if (replace) {
    transaction.replaceWith(position, mapping.map(replace.to), block.node)
  } else {
    transaction.insert(position, block.node)
  }
  setMovedSelection(transaction, selection, position - block.position)
  return true
}

export function selectedRange(editor: Editor, selection: Selection): NodeRange | null {
  const range = spansBlocks(editor.state) || !selection.$from.sameParent(selection.$to) ? selection.$from.blockRange(selection.$to) : null
  return range && range.endIndex - range.startIndex > 1 ? range : null
}

function moveSelectedBlocks(editor: Editor, transaction: Transaction, direction: MoveDirection, dispatch: boolean): boolean | null {
  const selection = transaction.selection
  const range = selectedRange(editor, selection)
  if (!range) {
    return null
  }
  const siblingIndex = direction === 'up' ? range.startIndex - 1 : range.endIndex
  if (siblingIndex < 0 || siblingIndex >= range.parent.childCount) {
    return false
  }
  const sibling = range.parent.child(siblingIndex)
  const nodes: ProseMirrorNode[] = []
  for (let index = range.startIndex; index < range.endIndex; index++) {
    nodes.push(range.parent.child(index))
  }
  const block = { node: sibling, position: 0, parent: range.parent, index: siblingIndex, parentStart: range.$from.start(range.depth) }
  if (isFixed(editor, sibling) || nodes.some((node) => isFixed(editor, node)) || isTitle(editor, block, siblingIndex) || isTitle(editor, block, range.startIndex)) {
    return false
  }
  if (!dispatch) {
    return true
  }
  const start = direction === 'up' ? range.start - sibling.nodeSize : range.start
  const end = direction === 'up' ? range.end : range.end + sibling.nodeSize
  transaction.replaceWith(start, end, direction === 'up' ? [...nodes, sibling] : [sibling, ...nodes])
  setMovedSelection(transaction, selection, direction === 'up' ? -sibling.nodeSize : sibling.nodeSize)
  return true
}

export function moveBlock(editor: Editor, transaction: Transaction, direction: MoveDirection, dispatch: boolean): boolean {
  const selected = moveSelectedBlocks(editor, transaction, direction, dispatch)
  if (selected !== null) {
    return selected
  }
  const block = findMovableBlock(transaction.selection)
  if (!block) {
    return false
  }
  const across = moveAcrossLists(editor, transaction, block, direction, dispatch)
  if (across !== null) {
    return across
  }
  const container = moveAcrossContainers(editor, transaction, block, direction, dispatch)
  if (container !== null) {
    return container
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
    if (moved && spansBlocks(editor.state)) {
      tr.setMeta(selectBlockMeta, true)
    }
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

export function dropBeside(doc: ProseMirrorNode, position: number, slice: Slice, below?: (item: number) => boolean | undefined): number {
  const first = slice.content.firstChild
  if (!first || itemTypes.has(first.type.name)) {
    return position
  }
  const $position = doc.resolve(position)
  for (let depth = $position.depth; depth > 0; depth--) {
    if (itemTypes.has($position.node(depth).type.name)) {
      const after = below?.($position.before(depth)) ?? $position.index(depth) > 0
      return after ? $position.after(depth) : $position.before(depth)
    }
  }
  return position
}

export function dropBetweenItems(tr: Transaction, position: number, slice: Slice): boolean {
  const $position = tr.doc.resolve(position)
  if (!listTypes.has($position.parent.type.name)) {
    return false
  }
  let target = position
  if ($position.index() === 0) {
    target = $position.before()
  } else if ($position.index() === $position.parent.childCount) {
    target = $position.after()
  } else {
    tr.split(position)
    target = position + 1
  }
  tr.replaceRange(target, target, slice)
  return true
}

export const BlockMove = Extension.create({
  name: 'votionBlockMove',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDrop: (view, event, slice, moved) => {
            const coordinates = view.posAtCoords({ left: event.clientX, top: event.clientY })
            if (!moved || !coordinates) {
              return false
            }
            const target = dropBeside(view.state.doc, dropPoint(view.state.doc, coordinates.pos, slice) ?? coordinates.pos, slice, (item) => {
              const line = view.nodeDOM(item + 1)
              if (!(line instanceof HTMLElement)) {
                return undefined
              }
              const rect = line.getBoundingClientRect()
              return event.clientY > rect.top + rect.height / 2
            })
            if (!listTypes.has(view.state.doc.resolve(target).parent.type.name)) {
              return false
            }
            const tr = view.state.tr
            const dragging = view.dragging as { node?: NodeSelection } | null
            if (dragging?.node) {
              dragging.node.replace(tr)
            } else {
              tr.deleteSelection()
            }
            if (!dropBetweenItems(tr, tr.mapping.map(target), slice)) {
              return false
            }
            view.dispatch(tr.scrollIntoView().setMeta('uiEvent', 'drop'))
            return true
          },
        },
      }),
    ]
  },

  addCommands() {
    return {
      moveBlockUp: () => moveCommand('up'),
      moveBlockDown: () => moveCommand('down'),
      duplicateBlock:
        () =>
        ({ editor, tr, dispatch }) => {
          const range = selectedRange(editor, tr.selection)
          if (range) {
            const nodes: ProseMirrorNode[] = []
            for (let index = range.startIndex; index < range.endIndex; index++) {
              const node = range.parent.child(index)
              if (isFixed(editor, node)) {
                return false
              }
              nodes.push(node.type.create({ ...node.attrs, id: null }, node.content, node.marks))
            }
            if (dispatch) {
              tr.insert(range.end, nodes)
              tr.setSelection(TextSelection.between(tr.doc.resolve(range.end), tr.doc.resolve(range.end + range.end - range.start))).setMeta(selectBlockMeta, true)
            }
            return true
          }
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
