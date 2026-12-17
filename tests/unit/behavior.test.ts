import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { Slice, Fragment } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { GapCursor } from '@tiptap/pm/gapcursor'
import { defineBlock } from '../../src/blocks/defineBlock'
import { allowLockedMeta } from '../../src/extensions/behavior'
import { deleteNodeById, findNodes, insertAtEnd } from '../../src/api/nodes'
import { createCollaborativePair, createTestEditor, paragraphs, placeCursor, pressKey, tick, typeWithRules } from './helpers'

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

  it('ignores typing over select-all between locked pinned blocks', async () => {
    const editor = await createTestEditor({ blocks: [Properties, Quiet], content: paragraphs('a') })
    editors.push(editor)
    editor.commands.selectAll()
    const { from, to } = editor.state.selection
    expect(editor.view.someProp('handleTextInput', (handler) => handler(editor.view, from, to, 'x', () => editor.state.tr.insertText('x')))).toBe(true)
    expect(types(editor)).toEqual(['properties', 'paragraph', 'quiet'])
    expect(editor.state.doc.textContent).toBe('a')
  })

  it('ignores typing over select-all with a locked block in the middle', async () => {
    const editor = await make({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'live', attrs: { lineId: '1' } }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] } })
    editor.commands.selectAll()
    const { from, to } = editor.state.selection
    editor.view.someProp('handleTextInput', (handler) => handler(editor.view, from, to, 'x', () => editor.state.tr.insertText('x')))
    expect(types(editor)).toEqual(['banner', 'paragraph', 'live', 'paragraph', 'recorder'])
    expect(editor.state.doc.textContent).toBe('ab')
  })

  it('types over a text selection that spans a locked block', async () => {
    const editor = await make({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ab' }] }, { type: 'live', attrs: { lineId: '1' } }, { type: 'paragraph', content: [{ type: 'text', text: 'cd' }] }] } })
    placeCursor(editor, 'cd', 1)
    const end = editor.state.selection.from
    placeCursor(editor, 'ab', 1)
    editor.commands.setTextSelection({ from: editor.state.selection.from, to: end })
    const { from, to } = editor.state.selection
    editor.view.someProp('handleTextInput', (handler) => handler(editor.view, from, to, 'x', () => editor.state.tr.insertText('x')))
    expect(editor.state.doc.textContent).toBe('axd')
  })

  it('puts the caret at the end of the last selected block on Enter over select-all', async () => {
    const editor = await createTestEditor({ blocks: [Properties, Quiet], content: paragraphs('a', 'b') })
    editors.push(editor)
    editor.commands.selectAll()
    pressKey(editor, 'Enter')
    expect(types(editor)).toEqual(['properties', 'paragraph', 'paragraph', 'quiet'])
    expect(editor.state.doc.textContent).toBe('ab')
    expect(editor.state.selection.empty).toBe(true)
    expect(editor.state.selection.$from.parent.textContent).toBe('b')
    expect(editor.state.selection.$from.parentOffset).toBe(1)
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

describe('delete before a list', () => {
  const listDocument = (items: string[]): JSONContent => ({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'alpha' }] },
      { type: 'bulletList', content: items.map((text) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })) },
    ],
  })

  it('pulls the text of the first item into the block on Delete', async () => {
    const editor = await createTestEditor({ content: listDocument(['one', 'two']) })
    editors.push(editor)
    placeCursor(editor, 'alpha')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(editor.state.doc.child(0).textContent).toBe('alphaone')
    expect(editor.state.doc.child(1).childCount).toBe(1)
    expect(editor.state.doc.child(1).textContent).toBe('two')
    expect(editor.state.selection.from).toBe(6)
  })

  it('removes the list when its only item is pulled in', async () => {
    const editor = await createTestEditor({ content: listDocument(['one']) })
    editors.push(editor)
    placeCursor(editor, 'alpha')
    pressKey(editor, 'Delete')
    expect(editor.state.doc.child(0).textContent).toBe('alphaone')
    expect(editor.state.doc.child(1).type.name).toBe('paragraph')
  })

  const line = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
  const bullets = (...items: JSONContent[][]): JSONContent => ({ type: 'bulletList', content: items.map((content) => ({ type: 'listItem', content })) })
  const todos = (...items: JSONContent[][]): JSONContent => ({ type: 'taskList', content: items.map((content) => ({ type: 'taskItem', attrs: { checked: false }, content })) })

  it.each([
    ['moves the children of the first item up into the list', [line('hh'), bullets([line('aa'), bullets([line('cc')])], [line('bb')])], 'hh', 'doc(paragraph("hhaa"), bulletList(listItem(paragraph("cc")), listItem(paragraph("bb"))), paragraph)'],
    ['keeps children of another list type before the rest of the list', [line('hh'), bullets([line('aa'), todos([line('cc')])], [line('bb')])], 'hh', 'doc(paragraph("hhaa"), taskList(taskItem(paragraph("cc"))), bulletList(listItem(paragraph("bb"))), paragraph)'],
    ['pulls the block after a list into its last item', [bullets([line('aa')]), line('pp')], 'aa', 'doc(bulletList(listItem(paragraph("aapp"))), paragraph)'],
    ['pulls the block after a list into its last nested item', [bullets([line('aa'), bullets([line('cc')])]), line('pp')], 'cc', 'doc(bulletList(listItem(paragraph("aa"), bulletList(listItem(paragraph("ccpp"))))), paragraph)'],
    ['pulls the block after a callout into its last list item', [{ type: 'callout', content: [bullets([line('aa')])] }, line('pp')], 'aa', 'doc(callout(bulletList(listItem(paragraph("aapp")))), paragraph)'],
  ])('%s on Delete', async (_name, content, marker, expected) => {
    const editor = await createTestEditor({ content: { type: 'doc', content } })
    editors.push(editor)
    placeCursor(editor, marker)
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(editor.state.doc.toString()).toBe(expected)
    expect(editor.state.selection.$from.parentOffset).toBe(2)
  })
})

describe('backspace at the start of a container', () => {
  const text = (value: string): JSONContent => ({ type: 'paragraph', content: value ? [{ type: 'text', text: value }] : [] })
  const heading: JSONContent = { type: 'heading', attrs: { level: 1 } }
  const toggle = (...body: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] }, { type: 'detailsContent', content: body }] })
  const outline = (target: Editor) => {
    const result: string[] = []
    target.state.doc.descendants((node, _position, parent) => {
      if (node.isTextblock) {
        result.push(`${parent!.type.name === 'doc' ? '' : parent!.type.name + '>'}${node.type.name === 'heading' ? 'heading:' : ''}${node.textContent}`)
      }
    })
    return result
  }
  const caret = (target: Editor) => `${target.state.selection.$from.parent.textContent}@${target.state.selection.$from.parentOffset}`
  const firstEmptyHeading = (target: Editor) => {
    let position = -1
    target.state.doc.descendants((node, offset) => {
      if (position < 0 && node.type.name === 'heading') {
        position = offset + 1
      }
    })
    target.view.dispatch(target.state.tr.setSelection(TextSelection.create(target.state.doc, position)))
  }

  it('removes an empty heading that is the only block of a toggle', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), toggle(heading), text('after')] } })
    firstEmptyHeading(editor)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'details>T', 'detailsContent>', 'after'])
    expect(caret(editor)).toBe('T@1')
  })

  it('moves the text of the first block of a toggle into its title', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), toggle(text('child'), text('next')), text('after')] } })
    placeCursor(editor, 'child', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'details>Tchild', 'detailsContent>next', 'after'])
    expect(caret(editor)).toBe('Tchild@1')
  })

  it('joins the first block of a callout with the block above it', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), { type: 'callout', content: [text('c1'), text('c2')] }, text('after')] } })
    placeCursor(editor, 'c1', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['beforec1', 'callout>c2', 'after'])
    expect(caret(editor)).toBe('beforec1@6')
    placeCursor(editor, 'c2', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['beforec1c2', 'after'])
    expect(caret(editor)).toBe('beforec1c2@8')
  })

  it('removes an empty heading at the start of a callout', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), { type: 'callout', content: [heading, text('c2')] }, text('after')] } })
    firstEmptyHeading(editor)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'callout>c2', 'after'])
    expect(caret(editor)).toBe('before@6')
  })
})

describe('joining next to a container', () => {
  const text = (value: string): JSONContent => ({ type: 'paragraph', content: value ? [{ type: 'text', text: value }] : [] })
  const toggle = (...body: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] }, { type: 'detailsContent', content: body }] })
  const callout = (...body: JSONContent[]): JSONContent => ({ type: 'callout', content: body })
  const outline = (target: Editor) => {
    const result: string[] = []
    target.state.doc.descendants((node, _position, parent) => {
      if (node.isTextblock) {
        result.push(`${parent!.type.name === 'doc' ? '' : parent!.type.name + '>'}${node.textContent}`)
      }
    })
    return result
  }
  const caret = (target: Editor) => `${target.state.selection.$from.parent.textContent}@${target.state.selection.$from.parentOffset}`
  const openToggles = async (target: Editor) => {
    target.view.hasFocus = () => true
    target.view.dom.querySelectorAll<HTMLButtonElement>('[data-type="details"] > button').forEach((button) => button.click())
    await tick()
  }

  it('appends a block to the last line of the callout above it on backspace', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), callout(text('cc'), text('c2')), text('z'), text('after')] } })
    placeCursor(editor, 'z', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'callout>cc', 'callout>c2z', 'after'])
    expect(caret(editor)).toBe('c2z@2')
  })

  it('merges a block into the last line of the open toggle above it on backspace', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), toggle(text('tc')), text('moved'), text('after')] } })
    await openToggles(editor)
    placeCursor(editor, 'moved', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'details>T', 'detailsContent>tcmoved', 'after'])
    expect(caret(editor)).toBe('tcmoved@2')
  })

  it('appends a block to the title of the open empty toggle above it on backspace', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), toggle({ type: 'paragraph' }), text('moved'), text('after')] } })
    await openToggles(editor)
    placeCursor(editor, 'moved', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'details>Tmoved', 'detailsContent>', 'after'])
    expect(caret(editor)).toBe('Tmoved@1')
  })

  it('appends a block to the title of the closed toggle above it on backspace', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), toggle(text('tc')), text('moved'), text('after')] } })
    placeCursor(editor, 'moved', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'details>Tmoved', 'detailsContent>tc', 'after'])
    expect(caret(editor)).toBe('Tmoved@1')
  })

  it('pulls the first line of the callout below on delete', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('after'), callout(text('cc'), text('c2'))] } })
    placeCursor(editor, 'after')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(outline(editor)).toEqual(['aftercc', 'callout>c2', ''])
    expect(caret(editor)).toBe('aftercc@5')
  })

  it('pulls the text of the quote below on delete', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('pre'), { type: 'blockquote', content: [text('Q'), text('Q2')] }, text('post')] } })
    placeCursor(editor, 'pre')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(outline(editor)).toEqual(['preQ', 'blockquote>Q2', 'post'])
    expect(caret(editor)).toBe('preQ@3')
    placeCursor(editor, 'preQ')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(outline(editor)).toEqual(['preQQ2', 'post'])
  })

  it('joins across a divider on backspace and keeps the divider', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('pp'), { type: 'horizontalRule' }, text('dv'), text('after')] } })
    placeCursor(editor, 'dv', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['ppdv', 'after'])
    expect(caret(editor)).toBe('ppdv@2')
    expect(findNodes(editor, 'horizontalRule')).toHaveLength(1)
  })

  it('pulls the block after a divider on delete and keeps the divider', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('pp'), { type: 'horizontalRule' }, toggle(text('tc')), text('after')] } })
    placeCursor(editor, 'pp')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(outline(editor)).toEqual(['ppT', 'tc', 'after'])
    expect(caret(editor)).toBe('ppT@2')
    expect(findNodes(editor, 'horizontalRule')).toHaveLength(1)
  })

  it('pulls the title of the toggle below and lifts its children on delete', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('pre'), toggle(text('tc'), text('t2')), text('after')] } })
    placeCursor(editor, 'pre')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(outline(editor)).toEqual(['preT', 'tc', 't2', 'after'])
    expect(caret(editor)).toBe('preT@3')
  })

  it('pulls the block after a container into its last line on delete', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('before'), callout(text('cc'), text('c2')), text('k4'), toggle(text('tc')), { type: 'orderedList', content: [{ type: 'listItem', content: [text('k6')] }, { type: 'listItem', content: [text('k7')] }] }] } })
    await openToggles(editor)
    placeCursor(editor, 'c2')
    expect(pressKey(editor, 'Delete')).toBe(true)
    placeCursor(editor, 'tc')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'callout>cc', 'callout>c2k4', 'details>T', 'detailsContent>tck6', 'listItem>k7', ''])
    expect(caret(editor)).toBe('tck6@2')
  })
})

describe('backspace in a nested list', () => {
  const text = (value: string): JSONContent => ({ type: 'paragraph', content: value ? [{ type: 'text', text: value }] : [] })
  const levels = (target: Editor) => {
    const result: string[] = []
    target.state.doc.descendants((node, position, parent) => {
      if (node.isTextblock) {
        result.push(`${target.state.doc.resolve(position).depth}:${parent!.type.name}>${node.textContent}`)
      }
    })
    return result
  }

  it.each([['bulletList', 'listItem'], ['taskList', 'taskItem']])('turns a nested %s item into text under its parent, then outdents it, then joins it', async (list, item) => {
    const attributes = item === 'taskItem' ? { attrs: { checked: false } } : {}
    const editor = await make({ content: { type: 'doc', content: [text('pre'), { type: list, content: [{ type: item, ...attributes, content: [text('a1'), { type: list, content: [{ type: item, ...attributes, content: [text('b1')] }] }] }] }, text('post')] } })
    placeCursor(editor, 'b1', 0)
    expect(levels(editor)).toContain(`4:${item}>b1`)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(levels(editor)).toEqual(['0:doc>pre', `2:${item}>a1`, `2:${item}>b1`, '0:doc>post'])
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(levels(editor)).toEqual(['0:doc>pre', `2:${item}>a1`, '0:doc>b1', '0:doc>post'])
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(levels(editor)).toEqual(['0:doc>pre', `2:${item}>a1b1`, '0:doc>post'])
    expect(editor.state.selection.$from.parentOffset).toBe(2)
  })

  it('keeps the children of a nested item after its text on each backspace', async () => {
    const bullets = (...content: JSONContent[]): JSONContent => ({ type: 'bulletList', content: [{ type: 'listItem', content }] })
    const editor = await make({ content: { type: 'doc', content: [text('pre'), bullets(text('a1'), bullets(text('b1'), bullets(text('c1')))), text('post')] } })
    placeCursor(editor, 'b1', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(levels(editor)).toEqual(['0:doc>pre', '2:listItem>a1', '2:listItem>b1', '4:listItem>c1', '0:doc>post'])
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(levels(editor)).toEqual(['0:doc>pre', '2:listItem>a1', '0:doc>b1', '2:listItem>c1', '0:doc>post'])
    expect(editor.state.selection.$from.parent.textContent).toBe('b1')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })
})

describe('enter like notion', () => {
  const text = (value: string): JSONContent => ({ type: 'paragraph', content: value ? [{ type: 'text', text: value }] : [] })
  const plain = async (content: JSONContent) => {
    const editor = await createTestEditor({ content })
    editors.push(editor)
    return editor
  }
  const outline = (target: Editor) => {
    const result: string[] = []
    target.state.doc.descendants((node, _position, parent) => {
      if (node.isTextblock) {
        result.push(`${parent!.type.name === 'doc' ? '' : parent!.type.name + '>'}${node.type.name === 'heading' ? 'heading:' : ''}${node.textContent}`)
      }
    })
    return result
  }

  it('turns the text after the caret in a heading into a paragraph', async () => {
    const editor = await plain({ type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'abcd' }] }] })
    placeCursor(editor, 'ab')
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(['heading:ab', 'cd', ''])
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it('moves the text after the caret in a quote below the quote', async () => {
    const editor = await plain({ type: 'doc', content: [{ type: 'blockquote', content: [text('Q1Q2')] }, text('after')] })
    placeCursor(editor, 'Q1')
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(['blockquote>Q1', 'Q2', 'after'])
    expect(editor.state.selection.$from.parent.textContent).toBe('Q2')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it('starts a plain block below a quote on enter at its end', async () => {
    const editor = await plain({ type: 'doc', content: [{ type: 'blockquote', content: [text('quote')] }] })
    placeCursor(editor, 'quote')
    expect(pressKey(editor, 'Enter')).toBe(true)
    editor.commands.insertContent('X')
    expect(outline(editor)).toEqual(['blockquote>quote', 'X', ''])
  })

  it('leaves a callout on enter in its empty last line', async () => {
    const editor = await plain({ type: 'doc', content: [{ type: 'callout', content: [text('cc'), text('')] }, text('after')] })
    editor.commands.setTextSelection(6)
    expect(editor.state.selection.$from.node(-1).type.name).toBe('callout')
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(['callout>cc', '', 'after'])
    expect(editor.state.selection.$from.depth).toBe(1)
  })

  it('keeps the caret in a toggle on enter in its empty last line', async () => {
    const editor = await plain({ type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] }, { type: 'detailsContent', content: [text('tc'), text('')] }] }, text('after')] })
    editor.commands.setTextSelection(10)
    expect(editor.state.selection.$from.parent.content.size).toBe(0)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(['details>T', 'detailsContent>tc', 'detailsContent>', 'detailsContent>', 'after'])
  })

  it('adds a text block above a quote on enter at its start', async () => {
    const editor = await plain({ type: 'doc', content: [text('before'), { type: 'blockquote', content: [text('quote')] }] })
    placeCursor(editor, 'quote', 0)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(['before', '', 'blockquote>quote', ''])
    expect(editor.state.selection.$from.parent.textContent).toBe('quote')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it('adds an empty toggle above a toggle on enter at the start of its title', async () => {
    const editor = await plain({ type: 'doc', content: [text('before'), { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'Tg' }] }, { type: 'detailsContent', content: [text('ch')] }] }] })
    placeCursor(editor, 'Tg', 0)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(['before', 'details>', 'detailsContent>', 'details>Tg', 'detailsContent>ch', ''])
    expect(editor.state.selection.$from.parent.textContent).toBe('Tg')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it('ignores backspace at the start of a code block with text', async () => {
    const editor = await make({ content: { type: 'doc', content: [text('pre'), { type: 'codeBlock', content: [{ type: 'text', text: 'code' }] }, text('after')] } })
    placeCursor(editor, 'code', 0)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(outline(editor)).toEqual(['pre', 'code', 'after'])
    expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it('keeps a triple enter inside a code block', async () => {
    const editor = await make({ content: { type: 'doc', content: [{ type: 'codeBlock', content: [{ type: 'text', text: 'code' }] }, text('after')] } })
    placeCursor(editor, 'code')
    pressKey(editor, 'Enter')
    pressKey(editor, 'Enter')
    pressKey(editor, 'Enter')
    expect(editor.state.selection.$from.parent.textContent).toBe('code\n\n\n')
    expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock')
  })

  it('turns an empty quote into text on enter', async () => {
    const editor = await plain({ type: 'doc', content: [text('before'), { type: 'blockquote', content: [text('')] }, text('after')] })
    editor.commands.setTextSelection(10)
    expect(editor.state.selection.$from.node(-1).type.name).toBe('blockquote')
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(['before', '', 'after'])
  })

  it.each([
    [true, 0, [true, true], 'tdo'],
    [true, 1, [true, false], 'do'],
    [true, 3, [true, false], ''],
    [false, 0, [false, false], 'tdo'],
  ])('splits a to-do checked %s at offset %i like notion', async (checked, offset, states, caret) => {
    const editor = await plain({ type: 'doc', content: [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked }, content: [text('tdo')] }] }] })
    placeCursor(editor, 'tdo', offset)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(findNodes(editor, 'taskItem').map(({ node }) => node.attrs.checked)).toEqual(states)
    expect(editor.state.selection.$from.parent.textContent).toBe(caret)
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })
})

describe('tab on the first item of a list after another list', () => {
  const line = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
  const shape = (node: JSONContent): string => node.content ? `${node.type}(${node.content.map(shape).join(',')})` : node.type === 'text' ? node.text! : node.type!
  const bullets = (...items: JSONContent[][]): JSONContent => ({ type: 'bulletList', content: items.map((content) => ({ type: 'listItem', content })) })
  const todos = (...names: string[]): JSONContent => ({ type: 'taskList', content: names.map((name) => ({ type: 'taskItem', attrs: { checked: false }, content: [line(name)] })) })

  it.each([
    ['nests a to-do under the last bullet', [bullets([line('a')]), todos('tt')], 'bulletList(listItem(paragraph(a),taskList(taskItem(paragraph(tt)))))'],
    ['keeps the items after it in place', [bullets([line('a')]), todos('tt', 'u')], 'bulletList(listItem(paragraph(a),taskList(taskItem(paragraph(tt))))),taskList(taskItem(paragraph(u)))'],
    ['joins an existing nested list of the same type', [bullets([line('a'), todos('s')]), todos('tt')], 'bulletList(listItem(paragraph(a),taskList(taskItem(paragraph(s)),taskItem(paragraph(tt)))))'],
    ['moves the item into an empty toggle above', [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tq' }] }, { type: 'detailsContent', content: [{ type: 'paragraph' }] }] }, todos('tt')], 'details(detailsSummary(tq),detailsContent(taskList(taskItem(paragraph(tt)))))'],
    ['appends the item to the children of a toggle above', [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tq' }] }, { type: 'detailsContent', content: [line('kid')] }] }, todos('tt')], 'details(detailsSummary(tq),detailsContent(paragraph(kid),taskList(taskItem(paragraph(tt)))))'],
  ])('%s', async (_name, content, expected) => {
    const editor = await createTestEditor({ content: { type: 'doc', content } })
    editors.push(editor)
    placeCursor(editor, 'tt', 1)
    expect(pressKey(editor, 'Tab')).toBe(true)
    expect(editor.state.doc.content.content.slice(0, -1).map((node) => shape(node.toJSON())).join(',')).toBe(expected)
    expect(editor.state.selection.$from.parent.textContent).toBe('tt')
    expect(editor.state.selection.$from.parentOffset).toBe(1)
  })
})

describe('empty block between blocks', () => {
  const line = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
  const numbered = (...names: string[]): JSONContent => ({ type: 'orderedList', content: names.map((name) => ({ type: 'listItem', content: [line(name)] })) })

  it.each([
    ['blockquote', { type: 'blockquote', content: [line('qq')] }, 'doc(paragraph("before"), blockquote(paragraph("qq")))'],
    ['callout', { type: 'callout', content: [line('cc')] }, 'doc(paragraph("before"), callout(paragraph("cc")))'],
    ['details', { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tt' }] }, { type: 'detailsContent', content: [line('kid')] }] }, 'doc(paragraph("before"), details(detailsSummary("tt"), detailsContent(paragraph("kid"))))'],
    ['taskList', { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [line('td')] }] }, 'doc(paragraph("before"), taskList(taskItem(paragraph("td"))))'],
  ])('removes the empty block on Delete and keeps the %s after it', async (type, next, expected) => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [line('before'), { type: 'paragraph' }, next as JSONContent] } })
    editors.push(editor)
    editor.commands.setTextSelection(9)
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(editor.state.doc.toString().replace(/, paragraph\)$/, ')')).toBe(expected)
    expect(editor.state.selection.$from.parentOffset).toBe(0)
    expect(editor.state.selection.$from.node(1).type.name).toBe(type)
  })

  it('removes an empty to-do on delete and keeps the next to-do checked', async () => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [line('pre'), { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] }, { type: 'taskItem', attrs: { checked: true }, content: [line('done')] }] }] } })
    editors.push(editor)
    editor.commands.setTextSelection(8)
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(editor.state.doc.toString()).toBe('doc(paragraph("pre"), taskList(taskItem(paragraph("done"))), paragraph)')
    expect(editor.state.doc.child(1).firstChild!.attrs.checked).toBe(true)
    expect(editor.state.selection.$from.parent.textContent).toBe('done')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it('joins a numbered item typed between two numbered lists with both of them', async () => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [numbered('a'), line('b'), numbered('c')] } })
    editors.push(editor)
    placeCursor(editor, 'b', 0)
    typeWithRules(editor, '1. ')
    expect(editor.state.doc.toString()).toBe('doc(orderedList(listItem(paragraph("a")), listItem(paragraph("b")), listItem(paragraph("c"))), paragraph)')
    expect(editor.state.selection.$from.parent.textContent).toBe('b')
  })

  it('keeps a numbered list with its own start apart from the list before it', async () => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [numbered('a'), line('b')] } })
    editors.push(editor)
    placeCursor(editor, 'b', 0)
    typeWithRules(editor, '5. ')
    expect(editor.state.doc.childCount).toBe(3)
    expect(editor.state.doc.child(1).attrs.start).toBe(5)
  })

  it.each([
    ['Backspace', 'b', 1],
    ['Delete', 'c', 0],
  ])('joins the numbered lists around the empty block on %s', async (key, caret, offset) => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [numbered('a', 'b'), { type: 'paragraph' }, numbered('c')] } })
    editors.push(editor)
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize + 1)
    expect(pressKey(editor, key)).toBe(true)
    expect(editor.state.doc.toString()).toBe('doc(orderedList(listItem(paragraph("a")), listItem(paragraph("b")), listItem(paragraph("c"))), paragraph)')
    expect(editor.state.selection.$from.parent.textContent).toBe(caret)
    expect(editor.state.selection.$from.parentOffset).toBe(offset)
  })
})

describe('enter on an empty last list item in a container', () => {
  const line = (value: string): JSONContent => (value ? { type: 'paragraph', content: [{ type: 'text', text: value }] } : { type: 'paragraph' })
  const list = (type: string, ...values: string[]): JSONContent => ({ type, content: values.map((value) => ({ type: type === 'taskList' ? 'taskItem' : 'listItem', ...(type === 'taskList' ? { attrs: { checked: true } } : {}), content: [line(value)] })) })
  const toggle = (...content: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 't' }] }, { type: 'detailsContent', content }] })

  it.each([
    ['the last bullet of a callout', [{ type: 'callout', content: [list('bulletList', 'q1', '')] }, line('after')], 'doc(callout(bulletList(listItem(paragraph("q1")))), bulletList(listItem(paragraph)), paragraph("after"))', 'listItem'],
    ['the only bullet of a callout', [{ type: 'callout', content: [list('bulletList', '')] }, line('after')], 'doc(callout(paragraph), bulletList(listItem(paragraph)), paragraph("after"))', 'listItem'],
    ['the last to-do of a toggle', [toggle(line('x'), list('taskList', 'q1', '')), list('taskList', 'next')], 'doc(details(detailsSummary("t"), detailsContent(paragraph("x"), taskList(taskItem(paragraph("q1"))))), taskList(taskItem(paragraph), taskItem(paragraph("next"))), paragraph)', 'taskItem'],
    ['a bullet before the last block of a callout', [{ type: 'callout', content: [list('bulletList', 'q1', ''), line('tail')] }, line('after')], 'doc(callout(bulletList(listItem(paragraph("q1"))), paragraph, paragraph("tail")), paragraph("after"))', 'callout'],
  ])('handles %s like notion', async (_name, content, expected, wrapper) => {
    const editor = await createTestEditor({ content: { type: 'doc', content: content as JSONContent[] } })
    editors.push(editor)
    let empty = -1
    editor.state.doc.descendants((node, position, parent) => {
      if (empty < 0 && node.type.name === 'paragraph' && node.content.size === 0 && parent?.type.name.endsWith('Item')) empty = position + 1
    })
    editor.commands.setTextSelection(empty)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(editor.state.doc.toString()).toBe(expected)
    expect(editor.state.selection.$from.node(-1).type.name).toBe(wrapper)
    if (wrapper.endsWith('Item')) {
      expect(editor.state.selection.$from.node(-1).attrs.checked ?? false).toBe(false)
    }
  })
})

describe('mod backspace at the start of a block', () => {
  const line = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
  const numbered = (...values: string[]): JSONContent => ({ type: 'orderedList', content: values.map((value) => ({ type: 'listItem', content: [line(value)] })) })

  it.each([
    ['a first item across a divider', [numbered('na'), { type: 'horizontalRule' }, numbered('nb', 'nc')], 'nb', 'doc(orderedList(listItem(paragraph("nanb"))), horizontalRule, orderedList(listItem(paragraph("nc"))), paragraph)', 'nanb'],
    ['a first item after a paragraph', [line('pa'), numbered('nb', 'nc')], 'nb', 'doc(paragraph("panb"), orderedList(listItem(paragraph("nc"))), paragraph)', 'panb'],
    ['a second item', [line('pa'), numbered('nb', 'nc')], 'nc', 'doc(paragraph("pa"), orderedList(listItem(paragraph("nbnc"))), paragraph)', 'nbnc'],
    ['a heading', [line('pa'), { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'nb' }] }], 'nb', 'doc(paragraph("panb"), paragraph)', 'panb'],
  ])('merges %s into the text block before it', async (_name, content, at, expected, merged) => {
    const editor = await createTestEditor({ content: { type: 'doc', content: content as JSONContent[] } })
    editors.push(editor)
    placeCursor(editor, at, 0)
    expect(pressKey(editor, 'Backspace', { ctrlKey: true })).toBe(true)
    expect(editor.state.doc.toString()).toBe(expected)
    expect(editor.state.selection.$from.parent.textContent).toBe(merged)
    expect(editor.state.selection.$from.parentOffset).toBe(2)
  })
})

describe('enter in a code block', () => {
  it.each([
    ['kz\n  ab', 'kz\n  ab\n  z'],
    ['kz\n\tab', 'kz\n\tab\n\tz'],
    ['kz\nab', 'kz\nab\nz'],
  ])('keeps the indentation of the line in %j', async (text, expected) => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'codeBlock', content: [{ type: 'text', text }] }] } })
    editors.push(editor)
    editor.commands.setTextSelection(1 + text.length)
    expect(pressKey(editor, 'Enter')).toBe(true)
    editor.commands.insertContent('z')
    expect(editor.state.doc.firstChild!.textContent).toBe(expected)
  })
})

describe('delete at the end of a code block', () => {
  it('pulls the text of the first list item below into the code block', async () => {
    const item = (content: JSONContent[]): JSONContent => ({ type: 'listItem', content: [{ type: 'paragraph', content }] })
    const editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'codeBlock', content: [{ type: 'text', text: 'cc' }] }, { type: 'bulletList', content: [item([{ type: 'text', text: 'h', marks: [{ type: 'bold' }] }, { type: 'text', text: 'd' }]), item([{ type: 'text', text: 'h2' }])] }] } })
    editors.push(editor)
    editor.commands.setTextSelection(3)
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(editor.state.doc.toString()).toBe('doc(codeBlock("cchd"), bulletList(listItem(paragraph("h2"))), paragraph)')
    expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock')
    expect(editor.state.selection.$from.parentOffset).toBe(2)
  })
})

describe('enter in an empty heading', () => {
  it('splits a heading into a heading and text on enter in the middle', async () => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 4 }, content: [{ type: 'text', text: 'xcZYX' }] }] } })
    editors.push(editor)
    editor.commands.setTextSelection(3)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(editor.state.doc.toString()).toBe('doc(heading("xc"), paragraph("ZYX"), paragraph)')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it.each([1, 2, 3, 4])('turns an empty heading %i into text', async (level) => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'pre' }] }, { type: 'heading', attrs: { level } }, { type: 'paragraph', content: [{ type: 'text', text: 'post' }] }] } })
    editors.push(editor)
    editor.commands.setTextSelection(6)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(editor.state.doc.toString()).toBe('doc(paragraph("pre"), paragraph, paragraph("post"))')
    expect(editor.state.selection.$from.index(0)).toBe(1)
  })
})
