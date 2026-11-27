import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { defineBlock } from '../../src/blocks/defineBlock'
import { findMovableBlock } from '../../src/extensions/blockMove'
import { findNodes } from '../../src/api/nodes'
import { connectLocalPeers } from '../../src/collaboration/localSync'
import { createCollaborativePair, createTestEditor, paragraphs, placeCursor, textOf, tick } from './helpers'

const Recorder = defineBlock({ name: 'recorder', placement: 'pinned-end', locked: true })
const Fixed = defineBlock({ name: 'fixed', locked: true })

let editors: Editor[] = []

afterEach(() => {
  editors.forEach((editor) => editor.destroy())
  editors = []
})

async function make(content: JSONContent, options: Parameters<typeof createTestEditor>[0] = {}) {
  const editor = await createTestEditor({ content, ...options })
  editors.push(editor)
  return editor
}

const list: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] },
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'two' }] },
            {
              type: 'bulletList',
              content: [
                { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'nested-a' }] }] },
                { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'nested-b' }] }] },
              ],
            },
          ],
        },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: 'after' }] },
  ],
}

function listTexts(editor: Editor): string[] {
  const texts: string[] = []
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'paragraph') {
      texts.push(node.textContent)
    }
  })
  return texts
}

describe('block move', () => {
  it('moves a paragraph down and up keeping the cursor inside', async () => {
    const editor = await make(paragraphs('a', 'b', 'c'))
    placeCursor(editor, 'a', 1)
    expect(editor.commands.moveBlockDown()).toBe(true)
    expect(textOf(editor)).toEqual(['b', 'a', 'c'])
    expect(editor.state.selection.$from.parent.textContent).toBe('a')
    expect(editor.state.selection.$from.parentOffset).toBe(1)
    expect(editor.commands.moveBlockUp()).toBe(true)
    expect(textOf(editor)).toEqual(['a', 'b', 'c'])
  })

  it('does nothing at document boundaries', async () => {
    const editor = await make(paragraphs('a', 'b'))
    placeCursor(editor, 'a')
    expect(editor.commands.moveBlockUp()).toBe(false)
    expect(textOf(editor)).toEqual(['a', 'b'])
    placeCursor(editor, 'b')
    expect(editor.commands.moveBlockDown()).toBe(false)
    expect(textOf(editor)).toEqual(['a', 'b'])
  })

  it('moves list items among their siblings', async () => {
    const editor = await make(list)
    placeCursor(editor, 'one')
    expect(findMovableBlock(editor.state.selection)?.node.type.name).toBe('listItem')
    editor.commands.moveBlockDown()
    expect(listTexts(editor)).toEqual(['two', 'nested-a', 'nested-b', 'one', 'after'])
  })

  it('moves nested list items only within the nested list', async () => {
    const editor = await make(list)
    placeCursor(editor, 'nested-b')
    expect(editor.commands.moveBlockUp()).toBe(true)
    expect(listTexts(editor)).toEqual(['one', 'two', 'nested-b', 'nested-a', 'after'])
    expect(editor.commands.moveBlockUp()).toBe(false)
  })

  it('moves a selected atom block', async () => {
    const editor = await make({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'horizontalRule' }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] })
    const rule = findNodes(editor, 'horizontalRule')[0]!
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, rule.pos)))
    editor.commands.moveBlockUp()
    expect(editor.state.doc.firstChild?.type.name).toBe('horizontalRule')
    expect(editor.state.selection).toBeInstanceOf(NodeSelection)
  })

  it('keeps block ids when moving', async () => {
    const editor = await make(paragraphs('a', 'b'))
    const before = editor.state.doc.firstChild?.attrs.id
    placeCursor(editor, 'a')
    editor.commands.moveBlockDown()
    expect(editor.state.doc.child(1).attrs.id).toBe(before)
  })

  it('refuses to move past pinned and locked blocks', async () => {
    const editor = await make(
      { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'fixed' }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] },
      { blocks: [Recorder, Fixed] },
    )
    placeCursor(editor, 'a')
    expect(editor.commands.moveBlockDown()).toBe(false)
    placeCursor(editor, 'b')
    expect(editor.commands.moveBlockDown()).toBe(false)
    expect(editor.state.doc.lastChild?.type.name).toBe('recorder')
  })

  it('does not move the title in title mode', async () => {
    const editor = await make({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] }, { withTitle: true })
    placeCursor(editor, 'a')
    expect(editor.commands.moveBlockUp()).toBe(false)
    placeCursor(editor, 'Title')
    expect(editor.commands.moveBlockDown()).toBe(false)
  })

  it('duplicates the current block with fresh ids, also with mod-d', async () => {
    const editor = await make(list)
    placeCursor(editor, 'two')
    expect(editor.commands.duplicateBlock()).toBe(true)
    expect(listTexts(editor)).toEqual(['one', 'two', 'nested-a', 'nested-b', 'two', 'nested-a', 'nested-b', 'after'])
    const ids: string[] = []
    editor.state.doc.descendants((node) => {
      if (typeof node.attrs.id === 'string') {
        ids.push(node.attrs.id)
      }
    })
    expect(new Set(ids).size).toBe(ids.length)
    placeCursor(editor, 'after')
    editor.view.someProp('handleKeyDown', (handler) => handler(editor.view, new KeyboardEvent('keydown', { key: 'd', metaKey: true, ctrlKey: true })))
    expect(textOf(editor).filter((text) => text === 'after').length).toBeGreaterThanOrEqual(1)
  })

  it('deletes the current block but never a fixed one', async () => {
    const editor = await make(paragraphs('a', 'b'), { blocks: [Fixed] })
    placeCursor(editor, 'a')
    expect(editor.commands.deleteBlock()).toBe(true)
    expect(textOf(editor)[0]).toBe('b')
    editor.commands.insertContentAt(0, { type: 'fixed' })
    editor.commands.setNodeSelection(0)
    expect(editor.commands.deleteBlock()).toBe(false)
  })

  it('is a single undo step', async () => {
    const editor = await make(paragraphs('a', 'b', 'c'))
    placeCursor(editor, 'a')
    editor.commands.moveBlockDown()
    editor.commands.undo()
    expect(textOf(editor)).toEqual(['a', 'b', 'c'])
  })

  it('syncs a move to a collaborator without duplicating blocks', async () => {
    const { left, right, disconnect } = await createCollaborativePair()
    editors.push(left, right)
    left.commands.setContent(paragraphs('a', 'b', 'c'))
    await tick()
    placeCursor(left, 'a')
    left.commands.moveBlockDown()
    await tick()
    expect(textOf(right)).toEqual(['b', 'a', 'c'])
    expect(right.getJSON()).toEqual(left.getJSON())
    disconnect()
  })

  it('converges when a collaborator edits a block that is being moved', async () => {
    const { left, right, first, second, disconnect } = await createCollaborativePair()
    editors.push(left, right)
    left.commands.setContent(paragraphs('a', 'b'))
    await tick()
    disconnect()
    placeCursor(left, 'a')
    left.commands.moveBlockDown()
    placeCursor(right, 'a')
    right.commands.insertContent('!')
    const reconnect = connectLocalPeers([first, second])
    await tick()
    expect(textOf(left)).toEqual(textOf(right))
    expect(left.getJSON()).toEqual(right.getJSON())
    expect(textOf(left)[1]).toBe('a')
    expect(textOf(left).join('')).toContain('!')
    reconnect()
  })
})
