import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { selectBlockMeta, spansBlocks } from '../../src/extensions/blockSelection'
import { defineBlock } from '../../src/blocks/defineBlock'
import { createTestEditor, paragraphs } from './helpers'

let editor: Editor | null = null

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

  it('highlights whole blocks when the selection spans several of them', async () => {
    editor = await createTestEditor({
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'alpha' }] },
          { type: 'callout', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'inside' }] }] },
          { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item' }] }] }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'omega' }] },
        ],
      },
    })
    const end = editor.state.doc.content.size - editor.state.doc.lastChild!.nodeSize - 2
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3, end)))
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
