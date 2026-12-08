import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { Slice, Fragment } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { GapCursor } from '@tiptap/pm/gapcursor'
import { defineBlock } from '../../src/blocks/defineBlock'
import { allowLockedMeta } from '../../src/extensions/behavior'
import { deleteNodeById, findNodes, insertAtEnd } from '../../src/api/nodes'
import { createCollaborativePair, createTestEditor, paragraphs, tick } from './helpers'

const Recorder = defineBlock({ name: 'recorder', placement: 'pinned-end', locked: true })
const Banner = defineBlock({ name: 'banner', placement: 'pinned-start' })
const Live = defineBlock({ name: 'live', attrs: { lineId: { default: null, type: 'string' } }, locked: true })
const Dictation = defineBlock({ name: 'dictation', pinnedNeighbour: true })
const Properties = defineBlock({ name: 'properties', placement: 'pinned-start', locked: true, selectable: false })
const Quiet = defineBlock({ name: 'quiet', placement: 'pinned-end', locked: true, selectable: false })

let editors: Editor[] = []

afterEach(() => {
  editors.forEach((editor) => editor.destroy())
  editors = []
})

async function make(options: Parameters<typeof createTestEditor>[0] = {}) {
  const editor = await createTestEditor({ blocks: [Recorder, Banner, Live, Dictation], ...options })
  editors.push(editor)
  return editor
}

function types(editor: Editor): string[] {
  const result: string[] = []
  editor.state.doc.forEach((node) => result.push(node.type.name))
  return result
}

describe('pinned blocks', () => {
  it('inserts missing pinned blocks with an editable neighbour', async () => {
    const editor = await make({ content: paragraphs('a') })
    expect(types(editor)).toEqual(['banner', 'paragraph', 'paragraph', 'recorder'].filter((_, index) => index !== 2))
  })

  it('keeps exactly one pinned block and moves it back into place', async () => {
    const editor = await make({ content: paragraphs('a', 'b') })
    const recorder = findNodes(editor, 'recorder')[0]!
    editor.view.dispatch(editor.state.tr.insert(1, recorder.node.type.create()).setMeta(allowLockedMeta, true))
    expect(findNodes(editor, 'recorder')).toHaveLength(1)
    expect(types(editor).at(-1)).toBe('recorder')
    expect(types(editor)[0]).toBe('banner')
  })

  it('puts an editable paragraph before the pinned end block', async () => {
    const editor = await make({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'horizontalRule' }] } })
    expect(types(editor).slice(-3)).toEqual(['horizontalRule', 'paragraph', 'recorder'])
  })

  it('accepts a pinned neighbour block before the pinned end block', async () => {
    const editor = await make({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'dictation' }] } })
    expect(types(editor).slice(-3)).toEqual(['paragraph', 'dictation', 'recorder'])
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, { type: 'dictation' })
    expect(types(editor).slice(-3)).toEqual(['dictation', 'dictation', 'recorder'])
  })

  it('marks the paragraph placeholder visible when only pinned blocks surround it', async () => {
    const visible = (editor: Editor) => Array.from(editor.view.dom.querySelectorAll('.votion-placeholder-visible')).map((element) => element.tagName.toLowerCase())
    const empty = await make({ content: paragraphs('') })
    expect(types(empty)).toEqual(['banner', 'paragraph', 'recorder'])
    expect(visible(empty)).toEqual(['p'])
    const filled = await make({ content: paragraphs('a') })
    expect(visible(filled)).toEqual([])
    const twoEmpty = await make({ content: paragraphs('', '') })
    expect(visible(twoEmpty)).toEqual([])
    const titled = await make({ withTitle: true, content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] }, { type: 'paragraph' }] } })
    expect(visible(titled)).toEqual(['p'])
  })

  it('deletes everything around locked blocks on Backspace over a block selection', async () => {
    const editor = await make({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'live', attrs: { lineId: '1' } }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] } })
    editor.commands.selectAll()
    editor.view.someProp('handleKeyDown', (handler) => handler(editor.view, new KeyboardEvent('keydown', { key: 'Backspace' })))
    expect(types(editor)).toEqual(['banner', 'paragraph', 'live', 'paragraph', 'recorder'])
    expect(editor.state.doc.textContent).toBe('')
  })

  it('types over select-all between locked pinned blocks', async () => {
    const editor = await createTestEditor({ blocks: [Properties, Quiet], content: paragraphs('') })
    editors.push(editor)
    editor.commands.selectAll()
    const { from, to } = editor.state.selection
    editor.view.someProp('handleTextInput', (handler) => handler(editor.view, from, to, 'x', () => editor.state.tr.insertText('x')))
    expect(types(editor)).toEqual(['properties', 'paragraph', 'quiet'])
    expect(editor.state.doc.textContent).toBe('x')
    expect(editor.state.selection).toBeInstanceOf(TextSelection)
  })

  it('types over select-all with a locked block in the middle', async () => {
    const editor = await make({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'live', attrs: { lineId: '1' } }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] } })
    editor.commands.selectAll()
    const { from, to } = editor.state.selection
    editor.view.someProp('handleTextInput', (handler) => handler(editor.view, from, to, 'x', () => editor.state.tr.insertText('x')))
    expect(types(editor)).toEqual(['banner', 'paragraph', 'live', 'paragraph', 'recorder'])
    expect(editor.state.doc.textContent).toBe('x')
  })

  it('splits the paragraph on Enter over select-all between locked pinned blocks', async () => {
    const editor = await createTestEditor({ blocks: [Properties, Quiet], content: paragraphs('a') })
    editors.push(editor)
    editor.commands.selectAll()
    editor.view.someProp('handleKeyDown', (handler) => handler(editor.view, new KeyboardEvent('keydown', { key: 'Enter' })))
    expect(types(editor)).toEqual(['properties', 'paragraph', 'paragraph', 'quiet'])
    expect(editor.state.doc.textContent).toBe('')
  })

  it('moves a gap cursor next to a non-selectable block into the nearest text', async () => {
    const editor = await createTestEditor({ blocks: [Quiet], content: paragraphs('a') })
    editors.push(editor)
    const end = editor.state.doc.content.size
    editor.view.dispatch(editor.state.tr.setSelection(new GapCursor(editor.state.doc.resolve(end))))
    expect(editor.state.selection).toBeInstanceOf(TextSelection)
    expect(editor.state.selection.from).toBe(2)
  })

  it('places pinned-start after the title in title mode', async () => {
    const editor = await make({ withTitle: true, content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'T' }] }] } })
    expect(types(editor).slice(0, 3)).toEqual(['heading', 'banner', 'paragraph'])
    expect(types(editor).at(-1)).toBe('recorder')
  })

  it('restores the pinned block after select-all delete', async () => {
    const editor = await make({ content: paragraphs('a', 'b') })
    editor.commands.selectAll()
    editor.view.dispatch(editor.state.tr.deleteSelection().setMeta(allowLockedMeta, true))
    expect(types(editor).at(-1)).toBe('recorder')
    expect(types(editor)[0]).toBe('banner')
  })

  it('keeps pinned block enforcement out of undo history', async () => {
    const editor = await make({ content: paragraphs('a') })
    expect(editor.can().undo()).toBe(false)
  })

  it('converges to a single pinned block across collaborating editors', async () => {
    const { left, right, disconnect } = await createCollaborativePair({ blocks: [Recorder] })
    editors.push(left, right)
    left.commands.insertContent('x')
    right.commands.insertContent('y')
    await tick()
    expect(findNodes(left, 'recorder')).toHaveLength(1)
    expect(findNodes(right, 'recorder')).toHaveLength(1)
    expect(left.getJSON()).toEqual(right.getJSON())
    disconnect()
  })
})

describe('locked blocks', () => {
  it('blocks user deletion of locked nodes', async () => {
    const editor = await make({ content: paragraphs('a') })
    insertAtEnd(editor, { type: 'live', attrs: { lineId: 'l1' } }, { history: false })
    const live = findNodes(editor, 'live')[0]!
    editor.view.dispatch(editor.state.tr.delete(live.pos, live.pos + live.node.nodeSize))
    expect(findNodes(editor, 'live')).toHaveLength(1)
  })

  it('blocks deleting a range that contains a locked node', async () => {
    const editor = await make({ content: paragraphs('a') })
    insertAtEnd(editor, { type: 'live', attrs: { lineId: 'l1' } }, { history: false })
    editor.commands.selectAll()
    editor.commands.deleteSelection()
    expect(findNodes(editor, 'live')).toHaveLength(1)
  })

  it('allows programmatic deletion through the node API', async () => {
    const editor = await make({ content: paragraphs('a') })
    insertAtEnd(editor, { type: 'live', attrs: { lineId: 'l1' } }, { history: false })
    const live = findNodes(editor, 'live')[0]!
    expect(deleteNodeById(editor, live.node.attrs.id)).toBe(true)
    expect(findNodes(editor, 'live')).toHaveLength(0)
  })

  it('locks nodes listed in lockedNodes', async () => {
    const editor = await make({ content: paragraphs('a', 'b'), lockedNodes: ['horizontalRule'] })
    editor.commands.insertContentAt(0, { type: 'horizontalRule' })
    const rule = findNodes(editor, 'horizontalRule')[0]!
    editor.view.dispatch(editor.state.tr.delete(rule.pos, rule.pos + rule.node.nodeSize))
    expect(findNodes(editor, 'horizontalRule')).toHaveLength(1)
  })

  it('keeps locked nodes intact when pasting over them', async () => {
    const editor = await make({ content: paragraphs('a') })
    insertAtEnd(editor, { type: 'live', attrs: { lineId: 'l1' } }, { history: false })
    editor.commands.selectAll()
    const paragraph = editor.schema.nodes.paragraph!.create(null, editor.schema.text('pasted'))
    editor.view.dispatch(editor.state.tr.replaceSelection(new Slice(Fragment.from(paragraph), 0, 0)))
    expect(findNodes(editor, 'live')).toHaveLength(1)
  })

  it('lets remote collaborators delete locked nodes', async () => {
    const { left, right, disconnect } = await createCollaborativePair({ blocks: [Live] })
    editors.push(left, right)
    left.commands.setContent({ type: 'doc', content: [{ type: 'live', attrs: { lineId: 'x' } }, { type: 'paragraph' }] } as JSONContent)
    await tick()
    expect(findNodes(right, 'live')).toHaveLength(1)
    const live = findNodes(left, 'live')[0]!
    deleteNodeById(left, live.node.attrs.id)
    await tick()
    expect(findNodes(right, 'live')).toHaveLength(0)
    disconnect()
  })
})
