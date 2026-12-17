import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { selectBlockMeta, spansBlocks } from '../../src/extensions/blockSelection'
import { defineBlock } from '../../src/blocks/defineBlock'
import { createTestEditor, paragraphs, placeCursor, pressKey } from './helpers'

let editor: Editor | null = null

const mixed: JSONContent = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'alpha' }] },
    { type: 'callout', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'inside' }] }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item' }] }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'omega' }] },
  ],
}

afterEach(() => {
  editor?.destroy()
  editor = null
})

describe('block selection', () => {
  it('keeps text selection inside a single block', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', 'beta') })
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2, 4)))
    expect(spansBlocks(editor.state)).toBe(false)
    expect(editor.view.dom.classList.contains('votion-content--blocks-selected')).toBe(false)
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(0)
  })

  it('keeps a partial text selection across several blocks', async () => {
    editor = await createTestEditor({ content: mixed })
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3, 22)))
    expect(spansBlocks(editor.state)).toBe(false)
    expect(editor.view.dom.classList.contains('votion-content--blocks-selected')).toBe(false)
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(0)
    expect(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, '|')).toBe('pha|inside|it')
  })

  it('highlights whole blocks for a cross-block text selection marked as block selection', async () => {
    editor = await createTestEditor({ content: mixed })
    const end = editor.state.doc.content.size - editor.state.doc.lastChild!.nodeSize - 2
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3, end)).setMeta(selectBlockMeta, true))
    expect(spansBlocks(editor.state)).toBe(true)
    expect(editor.view.dom.classList.contains('votion-content--blocks-selected')).toBe(true)
    const selected = Array.from(editor.view.dom.querySelectorAll('.votion-block-selected')).map((element) => element.tagName.toLowerCase() + (element.getAttribute('data-block') ? `:${element.getAttribute('data-block')}` : ''))
    expect(selected).toEqual(['p', 'div:callout', 'li'])
  })

  it('highlights every block after select all', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', 'beta', '') })
    editor.commands.selectAll()
    expect(spansBlocks(editor.state)).toBe(true)
    expect(editor.view.dom.classList.contains('votion-content--blocks-selected')).toBe(true)
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(3)
  })

  it('skips blocks that are not selectable', async () => {
    const Recorder = defineBlock({ name: 'recorder', placement: 'pinned-end', locked: true, selectable: false })
    editor = await createTestEditor({ blocks: [Recorder], content: paragraphs('alpha', 'beta') })
    editor.commands.selectAll()
    const selected = Array.from(editor.view.dom.querySelectorAll('.votion-block-selected')).map((element) => element.getAttribute('data-block') ?? element.tagName.toLowerCase())
    expect(selected).toEqual(['p', 'p'])
  })

  it('highlights a node selection only when it comes from the block handle', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', 'beta') })
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)))
    expect(spansBlocks(editor.state)).toBe(false)
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)).setMeta(selectBlockMeta, true))
    expect(spansBlocks(editor.state)).toBe(true)
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(1)
    editor.commands.setTextSelection(2)
    expect(spansBlocks(editor.state)).toBe(false)
  })
})

describe('select all', () => {
  const selectAll = (target: Editor) => pressKey(target, 'a', { ctrlKey: true })
  const selectedText = (target: Editor) => target.state.doc.textBetween(target.state.selection.from, target.state.selection.to, '|')
  const highlighted = (target: Editor) => Array.from(target.view.dom.querySelectorAll('.votion-block-selected')).map((element) => element.getAttribute('data-block') ?? element.tagName.toLowerCase())

  it('selects the block text on the first press and every block on the second', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', 'beta') })
    placeCursor(editor, 'alpha', 2)
    selectAll(editor)
    expect(selectedText(editor)).toBe('alpha')
    expect(spansBlocks(editor.state)).toBe(false)
    expect(highlighted(editor)).toEqual([])
    selectAll(editor)
    expect(spansBlocks(editor.state)).toBe(true)
    expect(editor.view.dom.classList.contains('votion-content--blocks-selected')).toBe(true)
    expect(highlighted(editor)).toEqual(['p', 'p'])
  })

  it('extends a partial selection inside a block to the whole block text', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', 'beta') })
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2, 4)))
    selectAll(editor)
    expect(selectedText(editor)).toBe('alpha')
    expect(spansBlocks(editor.state)).toBe(false)
  })

  it('selects every block on the first press in an empty block', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', '') })
    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    selectAll(editor)
    expect(spansBlocks(editor.state)).toBe(true)
    expect(highlighted(editor)).toEqual(['p', 'p'])
  })

  it('selects every block after a partial selection across blocks', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', 'beta') })
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3, 10)))
    selectAll(editor)
    expect(spansBlocks(editor.state)).toBe(true)
    expect(highlighted(editor)).toEqual(['p', 'p'])
  })

  it('selects the list item text first and every block next', async () => {
    editor = await createTestEditor({ content: mixed })
    placeCursor(editor, 'item', 1)
    selectAll(editor)
    expect(selectedText(editor)).toBe('item')
    expect(spansBlocks(editor.state)).toBe(false)
    selectAll(editor)
    expect(highlighted(editor)).toEqual(['p', 'callout', 'li', 'p'])
  })

  it('selects the title text in the title and the content blocks in two steps below it', async () => {
    editor = await createTestEditor({
      withTitle: true,
      content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] }, ...paragraphs('alpha', 'beta').content!] },
    })
    placeCursor(editor, 'Title', 2)
    selectAll(editor)
    expect(selectedText(editor)).toBe('Title')
    expect(spansBlocks(editor.state)).toBe(false)
    placeCursor(editor, 'beta', 1)
    selectAll(editor)
    expect(selectedText(editor)).toBe('beta')
    expect(spansBlocks(editor.state)).toBe(false)
    selectAll(editor)
    expect(spansBlocks(editor.state)).toBe(true)
    expect(highlighted(editor)).toEqual(['p', 'p'])
  })
})

describe('block keyboard', () => {
  const highlighted = (target: Editor) => Array.from(target.view.dom.querySelectorAll('.votion-block-selected')).map((element) => element.textContent)
  const listDocument: JSONContent = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'alpha' }] },
      { type: 'bulletList', content: ['one', 'two'].map((text) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })) },
      { type: 'paragraph', content: [{ type: 'text', text: 'omega' }] },
    ],
  }

  it('walks over a closed toggle as one block', async () => {
    editor = await createTestEditor({ withTitle: true, content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'pre' }] }, { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'Head' }] }, { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Kid' }] }] }] }, { type: 'paragraph', content: [{ type: 'text', text: 'After' }] }] } })
    placeCursor(editor, 'pre', 1)
    pressKey(editor, 'Escape')
    pressKey(editor, 'ArrowDown')
    expect(highlighted(editor)).toEqual(['HeadKid'])
    pressKey(editor, 'ArrowDown')
    expect(highlighted(editor)).toEqual(['After'])
    pressKey(editor, 'ArrowUp')
    pressKey(editor, 'ArrowUp')
    expect(highlighted(editor)).toEqual(['pre'])
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    expect(highlighted(editor)).toEqual(['pre', 'HeadKid', 'After'])
  })

  it('selects the current block on Escape and walks blocks and list items with the arrows', async () => {
    editor = await createTestEditor({ withTitle: true, content: listDocument })
    placeCursor(editor, 'alpha', 2)
    expect(pressKey(editor, 'Escape')).toBe(true)
    expect(editor.state.selection).toBeInstanceOf(NodeSelection)
    expect(highlighted(editor)).toEqual(['alpha'])
    pressKey(editor, 'ArrowDown')
    expect(highlighted(editor)).toEqual(['one'])
    pressKey(editor, 'ArrowDown')
    pressKey(editor, 'ArrowDown')
    expect(highlighted(editor)).toEqual(['omega'])
    pressKey(editor, 'ArrowUp')
    expect(highlighted(editor)).toEqual(['two'])
    pressKey(editor, 'ArrowUp')
    pressKey(editor, 'ArrowUp')
    pressKey(editor, 'ArrowUp')
    expect(highlighted(editor)).toEqual(['alpha'])
  })

  it('extends and shrinks the block selection with Shift and the arrows', async () => {
    editor = await createTestEditor({ withTitle: true, content: listDocument })
    placeCursor(editor, 'alpha', 2)
    pressKey(editor, 'Escape')
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    expect(highlighted(editor)).toEqual(['alpha', 'one', 'two'])
    pressKey(editor, 'ArrowUp', { shiftKey: true })
    expect(highlighted(editor)).toEqual(['alpha', 'one'])
    pressKey(editor, 'ArrowUp', { shiftKey: true })
    expect(editor.state.selection).toBeInstanceOf(NodeSelection)
    expect(highlighted(editor)).toEqual(['alpha'])
  })

  it('returns to editing at the end of the block on Enter and ignores typing while selected', async () => {
    editor = await createTestEditor({ withTitle: true, content: listDocument })
    placeCursor(editor, 'one', 1)
    pressKey(editor, 'Escape')
    const { from, to } = editor.state.selection
    expect(editor.view.someProp('handleTextInput', (handler) => handler(editor!.view, from, to, 'x', () => editor!.state.tr.insertText('x')))).toBe(true)
    expect(editor.state.doc.textContent).not.toContain('x')
    pressKey(editor, 'Enter')
    expect(editor.state.selection.empty).toBe(true)
    expect(editor.state.selection.$from.parent.textContent).toBe('one')
    expect(editor.state.selection.$from.parentOffset).toBe(3)
  })

  it('clears the block selection on a second Escape', async () => {
    editor = await createTestEditor({ withTitle: true, content: listDocument })
    placeCursor(editor, 'alpha', 2)
    pressKey(editor, 'Escape')
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    expect(highlighted(editor)).toEqual(['alpha', 'one'])
    expect(pressKey(editor, 'Escape')).toBe(true)
    expect(highlighted(editor)).toEqual([])
    expect(spansBlocks(editor.state)).toBe(false)
    expect(editor.state.selection.$from.parent.textContent).toBe('alpha')
  })

  it('moves a selection of several blocks to the single block past its edge with a plain arrow', async () => {
    editor = await createTestEditor({ content: paragraphs('one', 'two', 'three', 'four') })
    vi.spyOn(editor.view, 'endOfTextblock').mockReturnValue(false)
    placeCursor(editor, 'three', 1)
    pressKey(editor, 'Escape')
    pressKey(editor, 'ArrowUp', { shiftKey: true })
    expect(highlighted(editor)).toEqual(['two', 'three'])
    expect(pressKey(editor, 'ArrowUp')).toBe(true)
    expect(highlighted(editor)).toEqual(['one'])
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    expect(highlighted(editor)).toEqual(['one', 'two', 'three'])
    expect(pressKey(editor, 'ArrowDown')).toBe(true)
    expect(highlighted(editor)).toEqual(['four'])
  })

  it.each([
    ['ArrowDown', 'ArrowLeft', ['three']],
    ['ArrowDown', 'ArrowRight', ['three']],
    ['ArrowUp', 'ArrowRight', ['one']],
    ['ArrowUp', 'ArrowLeft', ['one']],
  ])('keeps only the head block after shift %s and %s', async (extend, key, expected) => {
    editor = await createTestEditor({ content: paragraphs('one', 'two', 'three') })
    vi.spyOn(editor.view, 'endOfTextblock').mockReturnValue(false)
    placeCursor(editor, 'two', 1)
    pressKey(editor, 'Escape')
    pressKey(editor, extend, { shiftKey: true })
    expect(pressKey(editor, key)).toBe(true)
    expect(highlighted(editor)).toEqual(expected)
    expect(pressKey(editor, key, { shiftKey: true })).toBe(true)
    expect(highlighted(editor)).toEqual(expected)
  })

  it('keeps the title out of the block selection', async () => {
    editor = await createTestEditor({ withTitle: true, content: listDocument })
    placeCursor(editor, 'Title', 2)
    expect(pressKey(editor, 'Escape')).toBe(false)
    placeCursor(editor, 'alpha', 2)
    pressKey(editor, 'Escape')
    pressKey(editor, 'ArrowUp')
    expect(highlighted(editor)).toEqual(['alpha'])
  })
})

describe('divider navigation', () => {
  it('skips a divider with the arrow keys', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'above' }] }, { type: 'horizontalRule' }, { type: 'paragraph', content: [{ type: 'text', text: 'below' }] }] } })
    vi.spyOn(editor.view, 'endOfTextblock').mockReturnValue(true)
    placeCursor(editor, 'above', 5)
    expect(pressKey(editor, 'ArrowDown')).toBe(true)
    expect(editor.state.selection.$head.parent.textContent).toBe('below')
    expect(pressKey(editor, 'ArrowUp')).toBe(true)
    expect(editor.state.selection.$head.parent.textContent).toBe('above')
  })
})
