import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { Slice } from '@tiptap/pm/model'
import { createTestEditor, paragraphs, placeCursor, textOf } from './helpers'

let editor: Editor | null = null

const paste = (target: Editor, data: Record<string, string>) => {
  const event = { clipboardData: { types: Object.keys(data), getData: (type: string) => data[type] ?? '' }, preventDefault: () => undefined } as unknown as ClipboardEvent
  return target.view.someProp('handlePaste', (handler) => handler(target.view, event, Slice.empty)) ?? false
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

describe('markdown paste', () => {
  it('turns pasted markdown text into blocks', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha', '') })
    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    expect(paste(editor, { 'text/plain': '# Heading\n\n- one\n- two\n\n1. first\n\n> quote\n\ntext with **bold**' })).toBe(true)
    expect(types(editor)).toEqual(['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'paragraph'])
    expect(editor.state.doc.lastChild!.firstChild!.marks).toEqual([])
    expect(editor.state.doc.lastChild!.child(1).marks.map((mark) => mark.type.name)).toEqual(['bold'])
  })

  it('leaves plain text to the default paste', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha') })
    placeCursor(editor, 'alpha')
    expect(paste(editor, { 'text/plain': 'just words\nmore words' })).toBe(false)
  })

  it('leaves html to the default paste', async () => {
    editor = await createTestEditor({ content: paragraphs('alpha') })
    placeCursor(editor, 'alpha')
    expect(paste(editor, { 'text/html': '<h1>Heading</h1>', 'text/plain': '# Heading' })).toBe(false)
  })

  it('keeps markdown literal inside a code block', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'codeBlock', content: [{ type: 'text', text: 'code' }] }] } })
    placeCursor(editor, 'code')
    expect(paste(editor, { 'text/plain': '# not a heading' })).toBe(false)
  })

  it('keeps markdown literal in the title', async () => {
    editor = await createTestEditor({ withTitle: true, content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] }] } })
    placeCursor(editor, 'Title')
    expect(paste(editor, { 'text/plain': '- item' })).toBe(false)
  })
})

describe('table paste', () => {
  it('pastes every table row as a paragraph with separated cells', async () => {
    editor = await createTestEditor({ content: paragraphs('') })
    editor.commands.setTextSelection(1)
    editor.view.pasteHTML('<p>before</p><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>')
    expect(textOf(editor).slice(0, 3)).toEqual(['before', 'a | b', '1 | 2'])
  })
})
