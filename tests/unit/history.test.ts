import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { yUndoPluginKey } from '@tiptap/y-tiptap'
import { createDefaultCommands } from '../../src/commands/registry'
import { en } from '../../src/i18n/en'
import { getUploader } from '../../src/extensions/upload'
import { commitNodeById, findNodes, updateNodeAttrsById, insertAtEnd } from '../../src/api/nodes'
import { defineBlock } from '../../src/blocks/defineBlock'
import { advanceClock, createCollaborativePair, createTestEditor, paragraphs, placeCursor, textOf, tick, useControlledClock } from './helpers'
import type { UploadHandler } from '../../src/types'

const Live = defineBlock({ name: 'live', attrs: { status: { default: 'pending' } } })

type Mode = 'standalone' | 'collaboration'

let cleanups: (() => void)[] = []

beforeEach(() => {
  useControlledClock()
})

afterEach(() => {
  cleanups.forEach((cleanup) => cleanup())
  cleanups = []
  active = []
  vi.useRealTimers()
})

async function setup(mode: Mode, content: JSONContent, options: Parameters<typeof createTestEditor>[0] = {}) {
  if (mode === 'standalone') {
    const editor = await createTestEditor({ content, blocks: [Live], ...options })
    cleanups.push(() => editor.destroy())
    return { editor, peer: null as Editor | null }
  }
  const pair = await createCollaborativePair({ blocks: [Live], ...options })
  cleanups.push(() => {
    pair.disconnect()
    pair.left.destroy()
    pair.right.destroy()
  })
  pair.left.view.dispatch(
    pair.left.state.tr
      .replaceWith(0, pair.left.state.doc.content.size, pair.left.schema.nodeFromJSON(content).content)
      .setMeta('addToHistory', false),
  )
  await tick()
  active = [pair.left, pair.right]
  pause()
  return { editor: pair.left, peer: pair.right }
}

function type(editor: Editor, text: string) {
  for (const character of text) {
    const { from, to } = editor.state.selection
    const handled = editor.view.someProp('handleTextInput', (handler) => handler(editor.view, from, to, character, () => editor.state.tr.insertText(character, from, to)))
    if (!handled) {
      editor.view.dispatch(editor.state.tr.insertText(character, from, to))
    }
    advanceClock(50)
  }
}

let active: Editor[] = []

function pause() {
  advanceClock(1000)
  for (const editor of active) {
    ;(yUndoPluginKey.getState(editor.state) as { undoManager?: { stopCapturing: () => void } } | undefined)?.undoManager?.stopCapturing()
  }
}

function commandById(id: string) {
  return createDefaultCommands(en).find((item) => item.id === id)!
}

describe.each<Mode>(['standalone', 'collaboration'])('undo/redo (%s)', (mode) => {
  it('groups fast typing into one step and splits after a pause', async () => {
    const { editor } = await setup(mode, paragraphs('start'))
    placeCursor(editor, 'start')
    pause()
    type(editor, ' one')
    pause()
    type(editor, ' two')
    pause()
    editor.commands.undo()
    expect(textOf(editor)[0]).toBe('start one')
    editor.commands.undo()
    expect(textOf(editor)[0]).toBe('start')
    editor.commands.redo()
    expect(textOf(editor)[0]).toBe('start one')
  })

  it('undoes fast typing one line at a time', async () => {
    const { editor } = await setup(mode, paragraphs('start'))
    placeCursor(editor, 'start')
    pause()
    type(editor, ' one')
    editor.commands.enter()
    type(editor, 'two')
    editor.commands.enter()
    type(editor, 'three')
    pause()
    expect(textOf(editor).slice(0, 3)).toEqual(['start one', 'two', 'three'])
    editor.commands.undo()
    expect(textOf(editor).slice(0, 2)).toEqual(['start one', 'two'])
    expect(textOf(editor)).not.toContain('three')
    editor.commands.undo()
    expect(textOf(editor)[0]).toBe('start one')
    expect(textOf(editor)).not.toContain('two')
    editor.commands.undo()
    expect(textOf(editor)[0]).toBe('start')
    editor.commands.redo()
    editor.commands.redo()
    expect(textOf(editor).slice(0, 2)).toEqual(['start one', 'two'])
  })

  it('starts a new step when typing moves to another block', async () => {
    const { editor } = await setup(mode, paragraphs('alpha', 'beta'))
    placeCursor(editor, 'alpha')
    pause()
    type(editor, '1')
    placeCursor(editor, 'beta')
    type(editor, '2')
    pause()
    editor.commands.undo()
    expect(textOf(editor).slice(0, 2)).toEqual(['alpha1', 'beta'])
  })

  it('reverts a slash command in one step', async () => {
    const { editor } = await setup(mode, paragraphs('a', ''))
    placeCursor(editor, 'a')
    editor.commands.setTextSelection(editor.state.doc.child(1).nodeSize + editor.state.doc.child(0).nodeSize - 1)
    pause()
    type(editor, '/hea')
    pause()
    const from = editor.state.selection.from - 4
    commandById('heading2').command({ editor, range: { from, to: editor.state.selection.from } })
    expect(editor.state.doc.child(1).type.name).toBe('heading')
    pause()
    editor.commands.undo()
    expect(editor.state.doc.child(1).type.name).toBe('paragraph')
    expect(textOf(editor)[1]).toBe('/hea')
  })

  it('reverts turn-into in one step', async () => {
    const { editor } = await setup(mode, paragraphs('item'))
    placeCursor(editor, 'item')
    commandById('bulletList').command({ editor })
    expect(editor.state.doc.firstChild?.type.name).toBe('bulletList')
    pause()
    editor.commands.undo()
    expect(editor.state.doc.firstChild?.type.name).toBe('paragraph')
  })

  it('reverts a color change in one step', async () => {
    const { editor } = await setup(mode, { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'textColor', attrs: { color: 'red' } }], text: 'word' }] }] })
    editor.commands.setTextSelection({ from: 1, to: 5 })
    editor.chain().focus().setTextColor('blue').run()
    expect(editor.getAttributes('textColor').color).toBe('blue')
    pause()
    editor.commands.undo()
    editor.commands.setTextSelection({ from: 1, to: 5 })
    expect(editor.getAttributes('textColor').color).toBe('red')
  })

  it('reverts a block move in one step', async () => {
    const { editor } = await setup(mode, paragraphs('a', 'b', 'c'))
    placeCursor(editor, 'a')
    editor.commands.moveBlockDown()
    pause()
    editor.commands.moveBlockDown()
    expect(textOf(editor)).toEqual(['b', 'c', 'a'])
    pause()
    editor.commands.undo()
    expect(textOf(editor)).toEqual(['b', 'a', 'c'])
    editor.commands.undo()
    expect(textOf(editor)).toEqual(['a', 'b', 'c'])
  })

  it('reverts pasted HTML in one step', async () => {
    const { editor } = await setup(mode, paragraphs('a'))
    placeCursor(editor, 'a')
    pause()
    editor.view.pasteHTML('<h2>Pasted</h2><ul><li><p>one</p></li><li><p>two</p></li></ul>')
    expect(editor.getText()).toContain('Pasted')
    pause()
    editor.commands.undo()
    expect(editor.getText()).not.toContain('Pasted')
    expect(textOf(editor)[0]).toBe('a')
  })

  it('reverts a checkbox toggle in one step', async () => {
    const { editor } = await setup(mode, { type: 'doc', content: [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'task' }] }] }] }] })
    const item = findNodes(editor, 'taskItem')[0]!
    editor.view.dispatch(editor.state.tr.setNodeMarkup(item.pos, undefined, { ...item.node.attrs, checked: true }))
    pause()
    editor.commands.undo()
    expect(findNodes(editor, 'taskItem')[0]!.node.attrs.checked).toBe(false)
  })

  it('undoes an input rule with backspace', async () => {
    const { editor } = await setup(mode, paragraphs('', 'x'))
    editor.commands.setTextSelection(1)
    pause()
    type(editor, '## ')
    expect(editor.state.doc.firstChild?.type.name).toBe('heading')
    editor.commands.undoInputRule()
    expect(editor.state.doc.firstChild?.type.name).toBe('paragraph')
    expect(textOf(editor)[0]).toBe('## ')
  })

  it('keeps edits marked history:false out of undo', async () => {
    const { editor } = await setup(mode, paragraphs('a'))
    placeCursor(editor, 'a')
    pause()
    type(editor, 'b')
    pause()
    insertAtEnd(editor, { type: 'live' }, { history: false })
    const live = findNodes(editor, 'live')[0]!
    updateNodeAttrsById(editor, live.node.attrs.id, { status: 'done' }, { history: false })
    pause()
    editor.commands.undo()
    expect(textOf(editor)[0]).toBe('a')
    expect(findNodes(editor, 'live')[0]?.node.attrs.status).toBe('done')
  })

  it('commits a live block as one undoable step without resurrecting it', async () => {
    const { editor } = await setup(mode, paragraphs('a'))
    insertAtEnd(editor, { type: 'live' }, { history: false })
    const live = findNodes(editor, 'live')[0]!
    pause()
    commitNodeById(editor, live.node.attrs.id, { type: 'paragraph', content: [{ type: 'text', text: 'committed' }] })
    expect(editor.getText()).toContain('committed')
    expect(findNodes(editor, 'live')).toHaveLength(0)
    pause()
    editor.commands.undo()
    expect(editor.getText()).not.toContain('committed')
    expect(findNodes(editor, 'live')).toHaveLength(0)
  })

  it('clears redo after a new change', async () => {
    const { editor } = await setup(mode, paragraphs('a'))
    placeCursor(editor, 'a')
    pause()
    type(editor, 'b')
    pause()
    editor.commands.undo()
    expect(editor.can().redo()).toBe(true)
    type(editor, 'c')
    expect(editor.can().redo()).toBe(false)
  })

  it('restores the selection near the change', async () => {
    const { editor } = await setup(mode, paragraphs('first', 'second'))
    placeCursor(editor, 'second')
    pause()
    type(editor, '!')
    pause()
    placeCursor(editor, 'first', 0)
    editor.commands.undo()
    expect(editor.state.selection.$from.parent.textContent).toBe('second')
  })

  it('inserts an uploaded file as one step and never restores the placeholder', async () => {
    let resolveUpload: (value: { src: string }) => void = () => undefined
    const handler: UploadHandler = () => new Promise((resolve) => (resolveUpload = resolve))
    const { editor } = await setup(mode, paragraphs('a', ''), { upload: { handler } })
    getUploader(editor).insertFile(new File(['x'], 'photo.png', { type: 'image/png' }), editor.state.doc.child(0).nodeSize + 1)
    pause()
    resolveUpload({ src: 'https://example.com/photo.png' })
    await tick()
    expect(findNodes(editor, 'image')).toHaveLength(1)
    pause()
    editor.commands.undo()
    expect(findNodes(editor, 'image')).toHaveLength(0)
    expect(editor.view.dom.querySelector('.votion-upload')).toBeNull()
  })
})

describe('collaborative undo', () => {
  it('undoes only local changes', async () => {
    const { editor, peer } = await setup('collaboration', paragraphs('a', 'b'))
    placeCursor(editor, 'a')
    pause()
    type(editor, 'L')
    pause()
    await tick()
    placeCursor(peer!, 'b')
    type(peer!, 'R')
    pause()
    await tick()
    editor.commands.undo()
    await tick()
    expect(textOf(editor)).toEqual(['a', 'bR'])
    expect(textOf(peer!)).toEqual(['a', 'bR'])
    peer!.commands.undo()
    await tick()
    expect(textOf(editor)).toEqual(['a', 'b'])
  })

  it('cannot undo remote changes', async () => {
    const { editor, peer } = await setup('collaboration', paragraphs('a'))
    placeCursor(peer!, 'a')
    type(peer!, 'R')
    await tick()
    expect(editor.can().undo()).toBe(false)
    expect(textOf(editor)).toEqual(['aR'])
  })

  it('keeps an undone local edit undone after a remote edit in the same block', async () => {
    const { editor, peer } = await setup('collaboration', paragraphs('text'))
    placeCursor(editor, 'text')
    pause()
    type(editor, '-local')
    pause()
    await tick()
    peer!.view.dispatch(peer!.state.tr.setSelection(TextSelection.create(peer!.state.doc, 1)).insertText('remote-'))
    await tick()
    editor.commands.undo()
    await tick()
    expect(textOf(editor)).toEqual(['remote-text'])
    expect(textOf(peer!)).toEqual(['remote-text'])
  })
})
