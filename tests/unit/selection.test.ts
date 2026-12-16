import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { selectBlockMeta, spansBlocks } from '../../src/extensions/blockSelection'
import { defineBlock } from '../../src/blocks/defineBlock'
import { createTestEditor, paragraphs, placeCursor } from './helpers'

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
  const selectAll = (target: Editor) => target.commands.keyboardShortcut('Mod-a')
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
