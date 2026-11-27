import type { Editor, JSONContent } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { NodeSelection, Selection, type Transaction } from '@tiptap/pm/state'
import { allowLockedMeta } from '../extensions/behavior'

export interface FoundNode {
  node: ProseMirrorNode
  pos: number
}

export interface EditOptions {
  history?: boolean
  meta?: Record<string, unknown>
}

export type NodePredicate = (node: ProseMirrorNode) => boolean

function prepare(transaction: Transaction, options: EditOptions): Transaction {
  transaction.setMeta(allowLockedMeta, true)
  if (options.history === false) {
    transaction.setMeta('addToHistory', false)
  }
  for (const [key, value] of Object.entries(options.meta ?? {})) {
    transaction.setMeta(key, value)
  }
  return transaction
}

export function findNodes(editor: Editor, type?: string | null, predicate: NodePredicate = () => true): FoundNode[] {
  const found: FoundNode[] = []
  editor.state.doc.descendants((node, pos) => {
    if ((!type || node.type.name === type) && predicate(node)) {
      found.push({ node, pos })
    }
    return true
  })
  return found
}

export function findNodeById(editor: Editor, id: string, attribute = 'id'): FoundNode | null {
  if (!id) {
    return null
  }
  let found: FoundNode | null = null
  editor.state.doc.descendants((node, pos) => {
    if (found) {
      return false
    }
    if (node.attrs[attribute] === id) {
      found = { node, pos }
      return false
    }
    return true
  })
  return found
}

export function updateNodeAttrsById(editor: Editor, id: string, attributes: Record<string, unknown>, options: EditOptions & { attribute?: string } = {}): boolean {
  const found = findNodeById(editor, id, options.attribute)
  if (!found) {
    return false
  }
  const transaction = editor.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, ...attributes })
  editor.view.dispatch(prepare(transaction, options))
  return true
}

export function updateNodesAttrs(editor: Editor, updates: { id: string; attributes: Record<string, unknown> }[], options: EditOptions & { attribute?: string } = {}): number {
  const transaction = editor.state.tr
  let count = 0
  for (const update of updates) {
    let target: FoundNode | null = null
    transaction.doc.descendants((node, pos) => {
      if (target) {
        return false
      }
      if (node.attrs[options.attribute ?? 'id'] === update.id) {
        target = { node, pos }
        return false
      }
      return true
    })
    const found = target as FoundNode | null
    if (found) {
      transaction.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, ...update.attributes })
      count++
    }
  }
  if (count > 0) {
    editor.view.dispatch(prepare(transaction, options))
  }
  return count
}

export function deleteNodeById(editor: Editor, id: string, options: EditOptions & { attribute?: string } = {}): boolean {
  const found = findNodeById(editor, id, options.attribute)
  if (!found) {
    return false
  }
  const transaction = editor.state.tr.delete(found.pos, found.pos + found.node.nodeSize)
  editor.view.dispatch(prepare(transaction, options))
  return true
}

function contentToNodes(editor: Editor, content: JSONContent | JSONContent[]): ProseMirrorNode[] {
  const list = Array.isArray(content) ? content : [content]
  return list.map((item) => editor.schema.nodeFromJSON(item))
}

export function replaceNodeById(editor: Editor, id: string, content: JSONContent | JSONContent[], options: EditOptions & { attribute?: string } = {}): boolean {
  const found = findNodeById(editor, id, options.attribute)
  if (!found) {
    return false
  }
  const transaction = editor.state.tr.replaceWith(found.pos, found.pos + found.node.nodeSize, contentToNodes(editor, content))
  editor.view.dispatch(prepare(transaction, options))
  return true
}

export function commitNodeById(editor: Editor, id: string, content: JSONContent | JSONContent[], options: { attribute?: string; meta?: Record<string, unknown> } = {}): boolean {
  const found = findNodeById(editor, id, options.attribute)
  if (!found) {
    return false
  }
  const removal = editor.state.tr.delete(found.pos, found.pos + found.node.nodeSize)
  editor.view.dispatch(prepare(removal, { history: false, meta: options.meta }))
  const position = Math.min(found.pos, editor.state.doc.content.size)
  const insertion = editor.state.tr.insert(position, contentToNodes(editor, content))
  editor.view.dispatch(prepare(insertion, { meta: options.meta }))
  return true
}

export function insertBefore(editor: Editor, id: string, content: JSONContent | JSONContent[], options: EditOptions & { attribute?: string } = {}): boolean {
  const found = findNodeById(editor, id, options.attribute)
  if (!found) {
    return false
  }
  const transaction = editor.state.tr.insert(found.pos, contentToNodes(editor, content))
  editor.view.dispatch(prepare(transaction, options))
  return true
}

export function insertAfter(editor: Editor, id: string, content: JSONContent | JSONContent[], options: EditOptions & { attribute?: string } = {}): boolean {
  const found = findNodeById(editor, id, options.attribute)
  if (!found) {
    return false
  }
  const transaction = editor.state.tr.insert(found.pos + found.node.nodeSize, contentToNodes(editor, content))
  editor.view.dispatch(prepare(transaction, options))
  return true
}

export function insertAtEnd(editor: Editor, content: JSONContent | JSONContent[], options: EditOptions & { beforePinned?: boolean } = {}): void {
  const doc = editor.state.doc
  let position = doc.content.size
  if (options.beforePinned !== false) {
    const last = doc.lastChild
    const storage = last ? (editor.storage as unknown as Record<string, { definition?: { placement?: string } }>)[last.type.name] : undefined
    if (last && storage?.definition?.placement === 'pinned-end') {
      position -= last.nodeSize
    }
  }
  const transaction = editor.state.tr.insert(position, contentToNodes(editor, content))
  editor.view.dispatch(prepare(transaction, options))
}

export function getNodeRect(editor: Editor, id: string, attribute = 'id'): DOMRect | null {
  const found = findNodeById(editor, id, attribute)
  if (!found) {
    return null
  }
  const element = editor.view.nodeDOM(found.pos)
  return element instanceof HTMLElement ? element.getBoundingClientRect() : null
}

export function focusNode(editor: Editor, id: string, options: { select?: boolean; scroll?: boolean; attribute?: string } = {}): boolean {
  const found = findNodeById(editor, id, options.attribute)
  if (!found) {
    return false
  }
  const transaction = editor.state.tr
  if ((options.select || !found.node.inlineContent) && NodeSelection.isSelectable(found.node)) {
    transaction.setSelection(NodeSelection.create(transaction.doc, found.pos))
  } else {
    transaction.setSelection(Selection.near(transaction.doc.resolve(found.pos + 1)))
  }
  if (options.scroll !== false) {
    transaction.scrollIntoView()
  }
  editor.view.dispatch(transaction)
  editor.commands.focus(null, { scrollIntoView: options.scroll !== false })
  return true
}
