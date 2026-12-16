import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { createDefaultCommands } from '../../src/commands/registry'
import { en } from '../../src/i18n/en'
import { createTestEditor, paragraphs, placeCursor, pressKey, tick } from './helpers'

let editor: Editor | null = null

const toggleDocument: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [{ type: 'text', text: 'toggle' }] },
        { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'child' }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item' }] }] }] }] },
      ],
    },
  ],
}

const types = (target: Editor) => {
  const names: string[] = []
  target.state.doc.forEach((node) => names.push(node.type.name))
  return names
}

afterEach(() => {
  editor?.destroy()
  editor = null
})

describe('toggle', () => {
  it('turns the toggle into a paragraph followed by its content on Backspace at the start of the title', async () => {
    editor = await createTestEditor({ withTitle: true, content: toggleDocument })
    placeCursor(editor, 'toggle', 0)
    pressKey(editor, 'Backspace')
    expect(types(editor).slice(0, 4)).toEqual(['heading', 'paragraph', 'paragraph', 'bulletList'])
    expect(editor.state.doc.child(1).textContent).toBe('toggle')
    expect(editor.state.doc.child(2).textContent).toBe('child')
    expect(editor.state.selection.$from.parent.textContent).toBe('toggle')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  })

  it('deletes a character on Backspace inside the title', async () => {
    editor = await createTestEditor({ withTitle: true, content: toggleDocument })
    placeCursor(editor, 'toggle', 3)
    pressKey(editor, 'Backspace')
    expect(types(editor)[1]).toBe('details')
    expect(editor.state.doc.child(1).firstChild!.textContent).toBe('togle')
  })

  it('opens a toggle created from the slash menu', async () => {
    editor = await createTestEditor({ content: paragraphs('item') })
    vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
    placeCursor(editor, 'item')
    createDefaultCommands(en).find((item) => item.id === 'toggle')!.command({ editor })
    await tick()
    expect(editor.view.dom.querySelector('.votion-toggle')!.classList.contains('is-open')).toBe(true)
    expect(editor.view.dom.querySelector('[data-type="detailsContent"]')!.hasAttribute('hidden')).toBe(false)
  })

  it('keeps a loaded toggle collapsed', async () => {
    editor = await createTestEditor({ withTitle: true, content: toggleDocument })
    await tick()
    expect(editor.view.dom.querySelector('.votion-toggle')!.classList.contains('is-open')).toBe(false)
  })

  it('moves a block and the blocks after it out of the toggle on Shift-Tab', async () => {
    editor = await createTestEditor({ withTitle: true, content: toggleDocument })
    placeCursor(editor, 'child', 2)
    pressKey(editor, 'Tab', { shiftKey: true })
    expect(types(editor).slice(0, 4)).toEqual(['heading', 'details', 'paragraph', 'bulletList'])
    expect(editor.state.doc.child(1).textContent).toBe('toggle')
    expect(editor.state.doc.child(2).textContent).toBe('child')
    expect(editor.state.selection.$from.parent.textContent).toBe('child')
    expect(editor.state.selection.$from.parentOffset).toBe(2)
  })

  it('leaves Shift-Tab in a list inside the toggle to the list', async () => {
    editor = await createTestEditor({ withTitle: true, content: toggleDocument })
    placeCursor(editor, 'item', 1)
    pressKey(editor, 'Tab', { shiftKey: true })
    expect(types(editor)[1]).toBe('details')
    expect(editor.state.doc.child(1).lastChild!.lastChild!.type.name).toBe('paragraph')
  })
})

describe('code block', () => {
  it('indents with Tab instead of leaving the editor', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'codeBlock', content: [{ type: 'text', text: 'code' }] }] } })
    placeCursor(editor, 'code', 0)
    expect(pressKey(editor, 'Tab')).toBe(true)
    expect(editor.state.doc.firstChild!.textContent).toBe('  code')
  })
})

describe('Mod-Enter', () => {
  it('checks and unchecks a to-do item', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'task' }] }] }] }] } })
    placeCursor(editor, 'task', 2)
    expect(pressKey(editor, 'Enter', { ctrlKey: true })).toBe(true)
    expect(editor.state.doc.firstChild!.firstChild!.attrs.checked).toBe(true)
    pressKey(editor, 'Enter', { ctrlKey: true })
    expect(editor.state.doc.firstChild!.firstChild!.attrs.checked).toBe(false)
    expect(editor.state.doc.textContent).toBe('task')
  })

  it('opens and closes a toggle from its title', async () => {
    editor = await createTestEditor({ withTitle: true, content: toggleDocument })
    placeCursor(editor, 'toggle', 2)
    const toggle = () => editor!.view.dom.querySelector('.votion-toggle')!.classList.contains('is-open')
    expect(pressKey(editor, 'Enter', { ctrlKey: true })).toBe(true)
    expect(toggle()).toBe(true)
    pressKey(editor, 'Enter', { ctrlKey: true })
    expect(toggle()).toBe(false)
  })
})

describe('turn into toggle', () => {
  it('keeps the paragraph text as the toggle title', async () => {
    editor = await createTestEditor({ content: paragraphs('Plan', 'next') })
    placeCursor(editor, 'Plan', 2)
    expect(editor.chain().clearNodes().setDetails().run()).toBe(true)
    const toggle = editor.state.doc.firstChild!
    expect(toggle.type.name).toBe('details')
    expect(toggle.firstChild!.textContent).toBe('Plan')
    expect(toggle.lastChild!.childCount).toBe(1)
    expect(toggle.lastChild!.textContent).toBe('')
    expect(editor.state.selection.$from.parent.type.name).toBe('detailsSummary')
    expect(editor.state.selection.$from.parentOffset).toBe(4)
  })
})
