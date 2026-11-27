import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { defineBlock } from '../../src/blocks/defineBlock'
import {
  deleteNodeById,
  findNodeById,
  findNodes,
  focusNode,
  insertAfter,
  insertAtEnd,
  insertBefore,
  replaceNodeById,
  updateNodeAttrsById,
  updateNodesAttrs,
} from '../../src/api/nodes'
import { getLastOrigin } from '../../src/extensions/origin'
import { createCollaborativePair, createTestEditor, paragraphs, textOf, tick } from './helpers'

const Mention = defineBlock({
  name: 'mention',
  kind: 'inline',
  attrs: { entryId: { default: null, type: 'string' }, status: { default: 'pending' } },
})
const Recorder = defineBlock({ name: 'recorder', placement: 'pinned-end', locked: true })

let editors: Editor[] = []

afterEach(() => {
  editors.forEach((editor) => editor.destroy())
  editors = []
})

async function make(content = paragraphs('a', 'b')) {
  const editor = await createTestEditor({ content, blocks: [Mention, Recorder] })
  editors.push(editor)
  return editor
}

function idOf(editor: Editor, index: number): string {
  return editor.state.doc.child(index).attrs.id as string
}

describe('node api', () => {
  it('finds nodes by type, predicate and id', async () => {
    const editor = await make({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'mention', attrs: { entryId: 'e1' } }, { type: 'mention', attrs: { entryId: 'e2', status: 'confirmed' } }] },
      ],
    })
    expect(findNodes(editor, 'mention')).toHaveLength(2)
    expect(findNodes(editor, 'mention', (node) => node.attrs.status === 'pending')).toHaveLength(1)
    expect(findNodeById(editor, 'e2', 'entryId')?.node.attrs.status).toBe('confirmed')
    expect(findNodeById(editor, idOf(editor, 0))?.node.type.name).toBe('paragraph')
    expect(findNodeById(editor, '')).toBeNull()
    expect(findNodeById(editor, 'missing')).toBeNull()
  })

  it('updates attributes by id, one or many in a single transaction', async () => {
    const editor = await make({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { entryId: 'e1' } }, { type: 'mention', attrs: { entryId: 'e2' } }] }],
    })
    expect(updateNodeAttrsById(editor, 'e1', { status: 'confirmed' }, { attribute: 'entryId' })).toBe(true)
    expect(findNodeById(editor, 'e1', 'entryId')?.node.attrs.status).toBe('confirmed')
    let transactions = 0
    editor.on('transaction', () => transactions++)
    expect(updateNodesAttrs(editor, [{ id: 'e1', attributes: { status: 'x' } }, { id: 'e2', attributes: { status: 'y' } }, { id: 'nope', attributes: {} }], { attribute: 'entryId' })).toBe(2)
    expect(transactions).toBe(1)
    expect(findNodes(editor, 'mention').map((found) => found.node.attrs.status)).toEqual(['x', 'y'])
  })

  it('inserts before and after anchors and at the end before pinned blocks', async () => {
    const editor = await make(paragraphs('a', 'b'))
    insertBefore(editor, idOf(editor, 1), { type: 'paragraph', content: [{ type: 'text', text: 'before-b' }] })
    insertAfter(editor, idOf(editor, 0), { type: 'paragraph', content: [{ type: 'text', text: 'after-a' }] })
    insertAtEnd(editor, { type: 'paragraph', content: [{ type: 'text', text: 'end' }] })
    expect(textOf(editor)).toEqual(['a', 'after-a', 'before-b', 'b', 'end', ''])
    expect(editor.state.doc.lastChild?.type.name).toBe('recorder')
  })

  it('replaces and deletes nodes by id', async () => {
    const editor = await make(paragraphs('a', 'b'))
    replaceNodeById(editor, idOf(editor, 0), [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'H' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'P' }] },
    ])
    expect(textOf(editor).slice(0, 3)).toEqual(['H', 'P', 'b'])
    deleteNodeById(editor, idOf(editor, 1))
    expect(textOf(editor).slice(0, 2)).toEqual(['H', 'b'])
    expect(replaceNodeById(editor, 'missing', { type: 'paragraph' })).toBe(false)
  })

  it('keeps history:false edits out of undo and allows undo of normal edits', async () => {
    const editor = await make(paragraphs('a'))
    insertAtEnd(editor, { type: 'paragraph', content: [{ type: 'text', text: 'silent' }] }, { history: false })
    expect(editor.can().undo()).toBe(false)
    insertAtEnd(editor, { type: 'paragraph', content: [{ type: 'text', text: 'loud' }] })
    editor.commands.undo()
    expect(editor.getText()).toContain('silent')
    expect(editor.getText()).not.toContain('loud')
  })

  it('passes custom transaction meta', async () => {
    const editor = await make()
    let seen: unknown
    editor.on('transaction', ({ transaction }) => {
      seen = transaction.getMeta('source')
    })
    updateNodeAttrsById(editor, idOf(editor, 0), {}, { meta: { source: 'scanner' } })
    expect(seen).toBe('scanner')
  })

  it('focuses text blocks and selects atoms', async () => {
    const editor = await make({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'image', attrs: { src: 'x.png' } }] })
    focusNode(editor, idOf(editor, 0))
    expect(editor.state.selection.$from.parent.textContent).toBe('a')
    focusNode(editor, idOf(editor, 1))
    expect(editor.state.selection).toBeInstanceOf(NodeSelection)
  })

  it('reports local and remote origins', async () => {
    const { left, right, disconnect } = await createCollaborativePair()
    editors.push(left, right)
    left.commands.insertContent('x')
    await tick()
    expect(getLastOrigin(left.state)).toBe('local')
    expect(getLastOrigin(right.state)).toBe('remote')
    disconnect()
  })
})
