import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { createBlockCommands, createDefaultCommands, filterCommands, groupCommands, resolveCommands } from '../../src/commands/registry'
import { defineBlock } from '../../src/blocks/defineBlock'
import { en } from '../../src/i18n/en'
import { pl } from '../../src/i18n/pl'
import { getUi } from '../../src/extensions/ui'
import { slashPluginKey } from '../../src/floating/keys'
import { spansBlocks } from '../../src/extensions/blockSelection'
import { NodeSelection } from '@tiptap/pm/state'
import { createTestEditor, paragraphs, placeCursor, pressKey, textOf, typeWithRules } from './helpers'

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

  it('matches a heading with or without a space before its level', () => {
    expect(ids(filterCommands(commands, 'heading1'))[0]).toBe('heading1')
    expect(ids(filterCommands(commands, 'heading 1'))[0]).toBe('heading1')
    expect(ids(filterCommands(commands, 'Heading3'))[0]).toBe('heading3')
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

  it.each(['"', '|'])('turns %s into a quote', async (marker) => {
    const editor = await make(paragraphs(''))
    editor.commands.setTextSelection(1)
    typeWithRules(editor, `${marker} quoted`)
    expect(editor.state.doc.firstChild?.type.name).toBe('blockquote')
    expect(editor.state.doc.firstChild?.textContent).toBe('quoted')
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
    typeWithRules(editor, 'a -> b <- c -- d => e != f >= g <= h <-> i')
    expect(editor.state.doc.firstChild!.textContent).toBe('a → b ← c — d ⇒ e ≠ f ≥ g ≤ h ↔ i')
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

describe('slash command in a block with text', () => {
  const outline = (editor: Editor) => {
    const result: string[] = []
    editor.state.doc.descendants((node, _position, parent) => {
      if (node.isTextblock) {
        result.push(`${parent!.type.name}>${node.type.name}:${node.textContent}`)
      }
    })
    return result
  }

  it.each([
    ['heading1', 'doc>heading:', 'heading'],
    ['bulletList', 'listItem>paragraph:', 'paragraph'],
    ['code', 'doc>codeBlock:', 'codeBlock'],
    ['text', 'doc>paragraph:', 'paragraph'],
  ])('keeps the text and adds an empty %s block below it', async (id, added, caret) => {
    const editor = await make(paragraphs('abc', 'next'))
    placeCursor(editor, 'abc')
    editor.view.dispatch(editor.state.tr.insertText(' /x'))
    const to = editor.state.selection.from
    createDefaultCommands(en).find((item) => item.id === id)!.command({ editor, range: { from: to - 2, to } })
    expect(outline(editor)).toEqual(['doc>paragraph:abc ', added, 'doc>paragraph:next'])
    expect(editor.state.selection.$from.parent.type.name).toBe(caret)
    expect(editor.state.selection.$from.parent.textContent).toBe('')
  })
})

describe('slash command before the text of a block', () => {
  it('keeps the text and adds the new block below, like a slash typed after the text', async () => {
    const editor = await make(paragraphs('Drag', 'next'))
    placeCursor(editor, 'Drag', 0)
    editor.view.dispatch(editor.state.tr.insertText('/h2'))
    createDefaultCommands(en).find((item) => item.id === 'heading2')!.command({ editor, range: { from: 1, to: 4 } })
    expect(editor.state.doc.child(0).type.name).toBe('paragraph')
    expect(editor.state.doc.child(0).textContent).toBe('Drag')
    expect(editor.state.doc.child(1).type.name).toBe('heading')
    expect(editor.state.doc.child(1).textContent).toBe('')
    expect(editor.state.selection.$from.parent.type.name).toBe('heading')
  })
})

describe('slash menu query', () => {
  const state = (editor: Editor) => slashPluginKey.getState(editor.state) as { active: boolean; query: string }
  const withMenu = async (content: JSONContent) => {
    const editor = await createTestEditor({ content, slash: { items: () => createDefaultCommands(en) } })
    editors.push(editor)
    return editor
  }

  it('keeps the menu open for a query with a space that has results', async () => {
    const editor = await withMenu(paragraphs(''))
    typeWithRules(editor, '/heading 1')
    expect(state(editor).active).toBe(true)
    expect(state(editor).query).toBe('heading 1')
  })

  it('closes the menu on a space after a query without results', async () => {
    const editor = await withMenu(paragraphs(''))
    typeWithRules(editor, '/xyzq')
    expect(state(editor).active).toBe(true)
    typeWithRules(editor, ' ab')
    expect(state(editor).active).toBe(false)
  })

  it('closes the menu when a space follows the slash', async () => {
    const editor = await withMenu(paragraphs('and'))
    placeCursor(editor, 'and')
    typeWithRules(editor, ' / or')
    expect(state(editor).active).toBe(false)
    expect(textOf(editor)).toEqual(['and / or'])
  })
})

describe('notion shortcuts', () => {
  it.each([
    ['bulletList', 'listItem', '# h', 'heading', 'h'],
    ['bulletList', 'listItem', '1. n', 'orderedList', 'n'],
    ['bulletList', 'listItem', '3) n', 'orderedList', 'n'],
    ['taskList', 'taskItem', '- b', 'bulletList', 'b'],
    ['orderedList', 'listItem', '* b', 'bulletList', 'b'],
    ['bulletList', 'listItem', '> q', 'details', 'q'],
    ['bulletList', 'listItem', '" q', 'blockquote', 'q'],
    ['bulletList', 'listItem', '```', 'codeBlock', ''],
  ])('turns an empty %s item into a new type when its markdown shortcut is typed (%s, %s)', async (list, item, typed, type, text) => {
    const editor = await make({ type: 'doc', content: [{ type: list, content: [{ type: item, ...(item === 'taskItem' ? { attrs: { checked: false } } : {}), content: [{ type: 'paragraph' }] }] }] })
    editor.commands.setTextSelection(3)
    typeWithRules(editor, typed)
    expect(editor.state.doc.firstChild!.type.name).toBe(type)
    expect(editor.state.doc.firstChild!.textContent).toBe(text)
    expect(editor.state.doc.firstChild!.attrs.start ?? 0).toBe(typed.startsWith('3') ? 3 : typed.startsWith('1') ? 1 : 0)
  })

  it('keeps the markdown text when the item already has that type', async () => {
    const editor = await make({ type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] }] })
    editor.commands.setTextSelection(3)
    typeWithRules(editor, '- b')
    expect(editor.state.doc.firstChild!.type.name).toBe('bulletList')
    expect(editor.state.doc.firstChild!.textContent).toBe('- b')
  })

  it.each([
    ['Mod-Alt-4', 'taskList'],
    ['Mod-Alt-5', 'bulletList'],
    ['Mod-Alt-6', 'orderedList'],
    ['Mod-Alt-7', 'details'],
    ['Mod-Alt-8', 'codeBlock'],
  ])('%s turns the block into %s and keeps its text', async (shortcut, type) => {
    const editor = await make(paragraphs('text'))
    placeCursor(editor, 'text')
    editor.commands.keyboardShortcut(shortcut)
    expect(editor.state.doc.firstChild!.type.name).toBe(type)
    expect(editor.state.doc.firstChild!.textContent).toBe('text')
    editor.commands.keyboardShortcut(shortcut)
    expect(editor.state.doc.firstChild!.type.name).toBe(type)
  })

  const shape = (node: JSONContent): string => node.content ? `${node.type}(${node.content.map(shape).join(',')})` : node.type === 'text' ? node.text! : node.type!
  const toggle = (summary: string, ...children: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: summary }] }, { type: 'detailsContent', content: children.length ? children : [{ type: 'paragraph' }] }] })
  const line = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })

  it.each([
    ['a bullet into a heading', { type: 'bulletList', content: [{ type: 'listItem', content: [line('x')] }] }, '1', 'heading(x)'],
    ['a quote into a heading', { type: 'blockquote', content: [line('x')] }, '1', 'heading(x)'],
    ['a to-do into a bullet', { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [line('x')] }] }, '5', 'bulletList(listItem(paragraph(x)))'],
    ['a toggle into a heading and lifts its children', toggle('x', line('kid')), '1', 'heading(x),paragraph(kid)'],
    ['a toggle into a bullet and keeps its children nested', toggle('x', line('kid')), '5', 'bulletList(listItem(paragraph(x),paragraph(kid)))'],
    ['an empty toggle into a to-do', toggle('x'), '4', 'taskList(taskItem(paragraph(x)))'],
    ['a line of a callout into a heading inside the callout', { type: 'callout', content: [line('x')] }, '1', 'callout(heading(x))'],
    ['a line of a callout into a bullet inside the callout', { type: 'callout', content: [line('x')] }, '5', 'callout(bulletList(listItem(paragraph(x))))'],
  ])('Mod-Alt turns %s', async (_name, node, key, expected) => {
    const editor = await make({ type: 'doc', content: [line('pre'), node as JSONContent] })
    placeCursor(editor, 'x', 1)
    expect(pressKey(editor, key, { ctrlKey: true, altKey: true })).toBe(true)
    expect(editor.state.doc.content.content.slice(1, -1).map((child) => shape(child.toJSON())).join(',')).toBe(expected)
    expect(editor.state.selection.$from.parent.textContent).toBe('x')
    expect(editor.state.selection.$from.parentOffset).toBe(1)
  })

  const item = (value: string): JSONContent => ({ type: 'listItem', content: [value ? line(value) : { type: 'paragraph' }] })

  it.each([
    ['the last', [item('')], 3, 'doc(horizontalRule, paragraph, paragraph)'],
    ['a middle', [item('a'), item(''), item('c')], 8, 'doc(bulletList(listItem(paragraph("a"))), horizontalRule, paragraph, bulletList(listItem(paragraph("c"))), paragraph)'],
  ])('replaces %s empty bullet with a divider and an empty line when three dashes are typed', async (_name, items, position, expected) => {
    const editor = await make({ type: 'doc', content: [{ type: 'bulletList', content: items }] })
    editor.commands.setTextSelection(position)
    typeWithRules(editor, '---')
    expect(editor.state.doc.toString()).toBe(expected)
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(editor.state.selection.$from.depth).toBe(1)
    expect(editor.state.doc.child(editor.state.selection.$from.index(0) - 1).type.name).toBe('horizontalRule')
  })

  it.each([
    ['1', 'heading("one"), heading("two")'],
    ['4', 'taskList(taskItem(paragraph("one")), taskItem(paragraph("two")))'],
    ['7', 'details(detailsSummary("one"), detailsContent(paragraph)), details(detailsSummary("two"), detailsContent(paragraph))'],
    ['8', 'codeBlock("one"), codeBlock("two")'],
  ])('Mod-Alt-%s turns every selected block on its own and keeps them selected', async (key, expected) => {
    const editor = await make(paragraphs('one', 'two', 'three'))
    vi.spyOn(editor.view, 'endOfTextblock').mockReturnValue(false)
    placeCursor(editor, 'one', 1)
    pressKey(editor, 'Escape')
    pressKey(editor, 'ArrowDown', { shiftKey: true })
    expect(pressKey(editor, key, { ctrlKey: true, altKey: true })).toBe(true)
    expect(editor.state.doc.toString()).toBe(`doc(${expected}, paragraph("three"))`)
    expect(spansBlocks(editor.state)).toBe(true)
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(2)
  })

  it('keeps a single block selected after Mod-Alt turns it', async () => {
    const editor = await make(paragraphs('one', 'two'))
    placeCursor(editor, 'one', 1)
    pressKey(editor, 'Escape')
    expect(pressKey(editor, '1', { ctrlKey: true, altKey: true })).toBe(true)
    expect(editor.state.doc.firstChild!.type.name).toBe('heading')
    expect(editor.state.selection).toBeInstanceOf(NodeSelection)
    expect(spansBlocks(editor.state)).toBe(true)
  })

  it.each([
    ['## ', ['prev', ''], 'prev@4'],
    ['- ', ['prev', '', ''], '@0'],
    ['[] ', ['prev', '', ''], '@0'],
    ['" ', ['prev', '', ''], '@0'],
  ])('keeps the conversion of %j and applies a plain backspace after it', async (typed, texts, caret) => {
    const editor = await make(paragraphs('prev', ''))
    editor.commands.setTextSelection(7)
    typeWithRules(editor, typed)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(editor.state.doc.content.content.map((node) => `${node.type.name === 'paragraph' ? '' : node.type.name}${node.textContent}`)).toEqual(texts)
    expect(`${editor.state.selection.$from.parent.textContent}@${editor.state.selection.$from.parentOffset}`).toBe(caret)
  })

  it('leaves a replaced arrow to the native backspace instead of restoring the typed text', async () => {
    const editor = await make(paragraphs('prev', ''))
    editor.commands.setTextSelection(7)
    typeWithRules(editor, 'a->')
    expect(pressKey(editor, 'Backspace')).toBe(false)
    expect(editor.state.doc.child(1).textContent).toBe('a→')
  })

  it('starts a code block on the third backtick', async () => {
    const editor = await make(paragraphs(''))
    typeWithRules(editor, '```x')
    expect(editor.state.doc.firstChild!.type.name).toBe('codeBlock')
    expect(editor.state.doc.firstChild!.textContent).toBe('x')
  })

  it('starts a numbered list from a number with a parenthesis', async () => {
    const editor = await make(paragraphs(''))
    typeWithRules(editor, '3) item')
    const list = editor.state.doc.firstChild!
    expect(list.type.name).toBe('orderedList')
    expect(list.attrs.start).toBe(3)
    expect(list.textContent).toBe('item')
  })

  it('strikes text wrapped in single tildes', async () => {
    const editor = await make(paragraphs(''))
    typeWithRules(editor, 'a ~gone~ b')
    let struck = ''
    editor.state.doc.descendants((node) => {
      if (node.isText && node.marks.some((mark) => mark.type.name === 'strike')) {
        struck += node.text
      }
    })
    expect(struck).toBe('gone')
    expect(textOf(editor)).toEqual(['a gone b'])
  })
})
