import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { createBlockCommands, createDefaultCommands, filterCommands, groupCommands, resolveCommands } from '../../src/commands/registry'
import { defineBlock } from '../../src/blocks/defineBlock'
import { en } from '../../src/i18n/en'
import { pl } from '../../src/i18n/pl'
import { getUi } from '../../src/extensions/ui'
import { createTestEditor, paragraphs, placeCursor, textOf, typeWithRules } from './helpers'

let editors: Editor[] = []

afterEach(() => {
  editors.forEach((editor) => editor.destroy())
  editors = []
})

async function make(content = paragraphs('item')) {
  const editor = await createTestEditor({ content })
  editors.push(editor)
  return editor
}

const ids = (items: { id: string }[]) => items.map((item) => item.id)

describe('command registry', () => {
  const commands = createDefaultCommands(en)

  it('contains every built-in block', () => {
    expect(ids(commands)).toEqual([
      'text', 'heading1', 'heading2', 'heading3', 'heading4', 'heading5', 'heading6', 'bulletList', 'orderedList', 'taskList', 'toggle', 'quote', 'callout', 'code', 'divider', 'image', 'video', 'file', 'youtube',
    ])
  })

  it('ranks title prefixes before keywords and descriptions', () => {
    expect(ids(filterCommands(commands, 'head')).slice(0, 6)).toEqual(['heading1', 'heading2', 'heading3', 'heading4', 'heading5', 'heading6'])
    expect(ids(filterCommands(commands, 'h2'))[0]).toBe('heading2')
    expect(ids(filterCommands(commands, 'todo'))).toEqual(['taskList'])
    expect(ids(filterCommands(commands, 'LIST')).slice(0, 3)).toEqual(['bulletList', 'orderedList', 'taskList'])
    expect(filterCommands(commands, 'zzz')).toEqual([])
  })

  it('ignores diacritics and case in queries', () => {
    const polish = createDefaultCommands(pl)
    expect(ids(filterCommands(polish, 'naglowek 2'))[0]).toBe('heading2')
    expect(ids(filterCommands(polish, 'LISTA ZADAN'))[0]).toBe('taskList')
  })

  it('hides items whose visible guard fails', async () => {
    const editor = await make()
    expect(ids(filterCommands(commands, '', editor))).not.toContain('image')
    getUi(editor).uploadEnabled = true
    expect(ids(filterCommands(commands, '', editor))).toContain('image')
  })

  it.each(['image', 'video', 'file'])('inserts an upload box for %s in place of the slash query', async (kind) => {
    const editor = await make(paragraphs('/x'))
    commands.find((item) => item.id === kind)!.command({ editor, range: { from: 1, to: 3 } })
    const box = editor.state.doc.firstChild!
    expect(box.type.name).toBe('mediaUpload')
    expect(box.attrs.kind).toBe(kind)
    expect(getUi(editor).pendingUpload).toBe(box.attrs.id)
    expect(editor.getText()).not.toContain('/x')
  })

  it('groups items in first-appearance order', () => {
    const groups = groupCommands(commands)
    expect(groups.map((group) => group.name)).toEqual([en.groupBasic, en.groupMedia])
  })

  it('lets the host replace or extend the defaults', () => {
    const custom = { id: 'x', title: 'X', command: () => undefined }
    expect(ids(resolveCommands(commands, [custom]))).toEqual(['x'])
    expect(ids(resolveCommands(commands, (defaults) => [...defaults.filter((item) => item.id !== 'youtube'), custom])).slice(-2)).toEqual(['file', 'x'])
  })

  it('creates slash items for custom blocks and calls onInsert', async () => {
    const calls: unknown[] = []
    const block = defineBlock({ name: 'poll', slash: { title: 'Poll', onInsert: ({ insert }) => { calls.push('insert'); insert({}) } } })
    const items = createBlockCommands([block, defineBlock({ name: 'hidden' })], en)
    expect(ids(items)).toEqual(['poll'])
    expect(items[0]!.group).toBe(en.groupCustom)
    const editor = await createTestEditor({ blocks: [block], content: paragraphs('a') })
    editors.push(editor)
    placeCursor(editor, 'a')
    items[0]!.command({ editor })
    expect(calls).toEqual(['insert'])
    expect(editor.state.doc.child(1).type.name).toBe('poll')
  })
})

describe('turn into', () => {
  const commands = createDefaultCommands(en)
  const run = (editor: Editor, id: string) => commands.find((item) => item.id === id)!.command({ editor })

  it.each([
    ['heading3', 'heading'],
    ['bulletList', 'bulletList'],
    ['orderedList', 'orderedList'],
    ['taskList', 'taskList'],
    ['toggle', 'details'],
    ['quote', 'blockquote'],
    ['callout', 'callout'],
    ['code', 'codeBlock'],
  ])('turns a paragraph into %s', async (id, type) => {
    const editor = await make()
    placeCursor(editor, 'item')
    run(editor, id)
    expect(editor.state.doc.firstChild?.type.name).toBe(type)
    expect(editor.getText()).toContain('item')
  })

  it('converts between list types and back to text', async () => {
    const editor = await make()
    placeCursor(editor, 'item')
    run(editor, 'bulletList')
    run(editor, 'orderedList')
    expect(editor.state.doc.firstChild?.type.name).toBe('orderedList')
    run(editor, 'text')
    expect(editor.state.doc.firstChild?.type.name).toBe('paragraph')
    expect(textOf(editor)[0]).toBe('item')
  })

  it('does not toggle off when the block already has the target type', async () => {
    const editor = await make()
    placeCursor(editor, 'item')
    run(editor, 'bulletList')
    run(editor, 'bulletList')
    expect(editor.state.doc.firstChild?.type.name).toBe('bulletList')
  })

  it('inserts a divider from the slash range', async () => {
    const editor = await make(paragraphs('/div'))
    commands.find((item) => item.id === 'divider')!.command({ editor, range: { from: 1, to: 5 } })
    expect(editor.state.doc.content.content.map((node) => node.type.name)).toContain('horizontalRule')
    expect(editor.getText()).not.toContain('/div')
  })
})

describe('task list shortcut', () => {
  it.each([
    ['- [ ] ', false],
    ['- [] ', false],
    ['- [x] ', true],
    ['[ ] ', false],
  ])('turns "%s" into a to-do item', async (shortcut, checked) => {
    const editor = await make(paragraphs(''))
    editor.commands.setTextSelection(1)
    typeWithRules(editor, `${shortcut}task`)
    expect(editor.state.doc.firstChild?.type.name).toBe('taskList')
    expect(editor.state.doc.firstChild?.firstChild?.attrs.checked).toBe(checked)
    expect(editor.state.doc.textContent).toBe('task')
  })

  it.each(['> ', '" '])('turns "%s" into a quote', async (shortcut) => {
    const editor = await make(paragraphs(''))
    editor.commands.setTextSelection(1)
    typeWithRules(editor, `${shortcut}quoted`)
    expect(editor.state.doc.firstChild?.type.name).toBe('blockquote')
  })

  it('converts only the current item of a longer bulleted list', async () => {
    const editor = await make({ type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }, { type: 'listItem', content: [{ type: 'paragraph' }] }] }] })
    const end = editor.state.doc.firstChild!.nodeSize - 3
    editor.commands.setTextSelection(end)
    typeWithRules(editor, '[ ] two')
    expect(editor.state.doc.content.content.map((node) => node.type.name)).toEqual(['bulletList', 'taskList', 'paragraph'].slice(0, editor.state.doc.childCount))
    expect(editor.state.doc.child(0).textContent).toBe('one')
    expect(editor.state.doc.child(1).textContent).toBe('two')
  })
})

describe('auto replace', () => {
  it('replaces arrows, dashes and comparison signs while typing', async () => {
    const editor = await createTestEditor({ content: paragraphs('') })
    editor.commands.setTextSelection(1)
    typeWithRules(editor, 'a -> b <- c -- d => e != f')
    expect(editor.state.doc.firstChild!.textContent).toBe('a → b ← c — d ⇒ e ≠ f')
  })

  it('keeps the divider shortcut working', async () => {
    const editor = await createTestEditor({ content: paragraphs('') })
    editor.commands.setTextSelection(1)
    typeWithRules(editor, '---')
    expect(editor.state.doc.firstChild!.type.name).toBe('horizontalRule')
  })

  it('leaves code untouched', async () => {
    const editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'codeBlock' }] } })
    editor.commands.setTextSelection(1)
    typeWithRules(editor, 'a -> b')
    expect(editor.state.doc.firstChild!.textContent).toBe('a -> b')
  })
})
