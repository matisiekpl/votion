import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { findNodes } from '../../src/api/nodes'
import { createDefaultCommands } from '../../src/commands/registry'
import { en } from '../../src/i18n/en'
import { createTestEditor, paragraphs, placeCursor, pressKey, tick, typeWithRules } from './helpers'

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

  it.each([
    ['an empty line', paragraphs('one', ''), (target: Editor) => target.commands.setTextSelection(target.state.doc.content.size - 1), 'doc(paragraph("one"), details(detailsSummary, detailsContent(paragraph)), paragraph)'],
    ['a line with text', paragraphs('one', 'text'), (target: Editor) => placeCursor(target, 'text', 0), 'doc(paragraph("one"), details(detailsSummary("text"), detailsContent(paragraph)), paragraph)'],
    ['an empty bullet', { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] }] }, (target: Editor) => target.commands.setTextSelection(3), 'doc(details(detailsSummary, detailsContent(paragraph)), paragraph)'],
  ])('turns %s into an open toggle with the greater-than shortcut', async (_name, content, place, expected) => {
    editor = await createTestEditor({ content })
    vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
    place(editor)
    typeWithRules(editor, '> ')
    await tick()
    expect(editor.state.doc.toString()).toBe(expected)
    expect(editor.state.selection.$from.parent.type.name).toBe('detailsSummary')
    expect(editor.state.selection.$from.parentOffset).toBe(0)
    expect(editor.view.dom.querySelector('.votion-toggle')!.classList.contains('is-open')).toBe(true)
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

  it.each([
    ['a paragraph', { type: 'paragraph', content: [{ type: 'text', text: 'xx' }] }],
    ['a heading', { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'xx' }] }],
    ['a code block', { type: 'codeBlock', content: [{ type: 'text', text: 'xx' }] }],
    ['a bullet', { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'xx' }] }] }] }],
  ])('leaves %s unchanged on Mod-Enter', async (_name, node) => {
    editor = await createTestEditor({ content: { type: 'doc', content: [node as JSONContent, { type: 'paragraph' }] } })
    const before = editor.state.doc.toString()
    placeCursor(editor, 'xx', 1)
    expect(pressKey(editor, 'Enter', { ctrlKey: true })).toBe(true)
    expect(editor.state.doc.toString()).toBe(before)
    expect(editor.state.selection.$from.parentOffset).toBe(1)
  })

  it('checks a to-do selected as a block and keeps it selected', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'task' }] }] }] }] } })
    placeCursor(editor, 'task', 1)
    pressKey(editor, 'Escape')
    expect(pressKey(editor, 'Enter', { ctrlKey: true })).toBe(true)
    expect(editor.state.doc.firstChild!.firstChild!.attrs.checked).toBe(true)
    expect(editor.state.selection).toBeInstanceOf(NodeSelection)
  })

  it('sets every selected to-do to the opposite of the first one', async () => {
    const item = (text: string, checked: boolean): JSONContent => ({ type: 'taskItem', attrs: { checked }, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'taskList', content: [item('one', true), item('two', false), item('three', false), item('four', true)] }] } })
    const states = () => findNodes(editor!, 'taskItem').map(({ node }) => node.attrs.checked)
    placeCursor(editor, 'one', 1)
    const from = editor.state.selection.from
    placeCursor(editor, 'three', 2)
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, editor.state.selection.from)))
    expect(pressKey(editor, 'Enter', { ctrlKey: true })).toBe(true)
    expect(states()).toEqual([false, false, false, true])
    expect(pressKey(editor, 'Enter', { ctrlKey: true })).toBe(true)
    expect(states()).toEqual([true, true, true, true])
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

describe('tab after a toggle', () => {
  const text = (value: string): JSONContent => ({ type: 'paragraph', content: value ? [{ type: 'text', text: value }] : [] })
  const outline = (target: Editor) => {
    const result: string[] = []
    target.state.doc.descendants((node, _position, parent) => {
      if (node.isTextblock) {
        result.push(parent!.type.name === 'doc' ? node.textContent : `${parent!.type.name}>${node.textContent}`)
      }
    })
    return result
  }

  it('moves the block into the toggle above it and opens the toggle', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] }, { type: 'detailsContent', content: [text('tc')] }] }, text('moved'), text('after')] } })
    placeCursor(editor, 'moved', 2)
    expect(pressKey(editor, 'Tab')).toBe(true)
    expect(outline(editor)).toEqual(['details>T', 'detailsContent>tc', 'detailsContent>moved', 'after'])
    expect(editor.state.selection.$from.parent.textContent).toBe('moved')
    expect(editor.state.selection.$from.parentOffset).toBe(2)
    expect((editor.view.nodeDOM(0) as HTMLElement).classList.contains('is-open')).toBe(true)
    expect(pressKey(editor, 'Tab', { shiftKey: true })).toBe(true)
    expect(outline(editor)).toEqual(['details>T', 'detailsContent>tc', 'moved', 'after'])
  })

  it('replaces the empty block of an empty toggle', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] }, { type: 'detailsContent', content: [text('')] }] }, text('moved')] } })
    placeCursor(editor, 'moved')
    expect(pressKey(editor, 'Tab')).toBe(true)
    expect(outline(editor)).toEqual(['details>T', 'detailsContent>moved', ''])
  })

  it('keeps tab for list items after a toggle', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] }, { type: 'detailsContent', content: [text('tc')] }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [text('one')] }, { type: 'listItem', content: [text('two')] }] }] } })
    placeCursor(editor, 'two')
    pressKey(editor, 'Tab')
    expect(outline(editor)).toEqual(['details>T', 'detailsContent>tc', 'listItem>one', 'listItem>two', ''])
    expect(editor.state.selection.$from.node(-3).type.name).toBe('listItem')
  })
})

describe('enter in a toggle title', () => {
  const outline = (target: Editor) => {
    const result: string[] = []
    target.state.doc.descendants((node, _position, parent) => {
      if (node.isTextblock) {
        result.push(`${parent!.type.name}>${node.textContent}`)
      }
    })
    return result
  }
  const caret = (target: Editor) => `${target.state.selection.$from.parent.type.name}:${target.state.selection.$from.parent.textContent}@${target.state.selection.$from.parentOffset}`
  const content: JSONContent = {
    type: 'doc',
    content: [
      { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'cl' }] }, { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'kid' }] }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'after' }] },
    ],
  }

  it.each([
    [false, 2, ['details>cl', 'detailsContent>kid', 'details>', 'detailsContent>', 'doc>after'], 'detailsSummary:@0'],
    [false, 1, ['details>c', 'detailsContent>kid', 'details>l', 'detailsContent>', 'doc>after'], 'detailsSummary:l@0'],
    [true, 2, ['details>cl', 'detailsContent>', 'detailsContent>kid', 'doc>after'], 'paragraph:@0'],
    [true, 1, ['details>c', 'detailsContent>l', 'detailsContent>kid', 'doc>after'], 'paragraph:l@0'],
  ])('open %s, caret at %i', async (open, offset, expected, position) => {
    editor = await createTestEditor({ content })
    if (open) {
      vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
      editor.view.dom.querySelector<HTMLButtonElement>('[data-type="details"] > button')!.click()
      await tick()
    }
    placeCursor(editor, 'cl', offset)
    expect(pressKey(editor, 'Enter')).toBe(true)
    expect(outline(editor)).toEqual(expected)
    expect(caret(editor)).toBe(position)
  })

  it.each([
    [true, 'Enter', ['doc>', 'doc>kid', 'doc>after']],
    [false, 'Enter', ['doc>', 'doc>kid', 'doc>after']],
    [true, 'Backspace', ['doc>', 'doc>kid', 'doc>after']],
  ])('turns a toggle with an empty title into text and lifts its children (open %s, %s)', async (open, key, expected) => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'kid' }] }] }] }, { type: 'paragraph', content: [{ type: 'text', text: 'after' }] }] } })
    if (open) {
      vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
      editor.view.dom.querySelector<HTMLButtonElement>('[data-type="details"] > button')!.click()
      await tick()
    }
    editor.commands.setTextSelection(2)
    expect(pressKey(editor, key)).toBe(true)
    expect(outline(editor)).toEqual(expected)
    expect(caret(editor)).toBe('paragraph:@0')
  })

  it.each(['Enter', 'Backspace'])('turns an empty toggle into a single text block on %s', async (key) => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [{ type: 'paragraph' }] }] }, { type: 'paragraph', content: [{ type: 'text', text: 'after' }] }] } })
    editor.commands.setTextSelection(2)
    expect(pressKey(editor, key)).toBe(true)
    expect(outline(editor)).toEqual(['doc>', 'doc>after'])
  })
})

describe('shift tab on a list item', () => {
  const shape = (node: JSONContent): string => node.content ? `${node.type}(${node.content.map(shape).join(',')})` : node.type === 'text' ? node.text! : node.type!
  const bullets = (...names: string[]): JSONContent => ({ type: 'bulletList', content: names.map((name) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: name }] }] })) })
  const toggle = (...children: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tg' }] }, { type: 'detailsContent', content: children }] })
  const run = async (content: JSONContent[], marker: string) => {
    editor = await createTestEditor({ content: { type: 'doc', content } })
    placeCursor(editor, marker, 1)
    expect(pressKey(editor, 'Tab', { shiftKey: true })).toBe(true)
    expect(editor.state.selection.$from.parent.textContent).toBe(marker)
    expect(editor.state.selection.$from.parentOffset).toBe(1)
    return editor.state.doc.content.content.slice(0, -1).map((node) => shape(node.toJSON())).join(',')
  }

  it('does nothing on a top-level item', async () => {
    expect(await run([bullets('a', 'b')], 'b')).toBe('bulletList(listItem(paragraph(a)),listItem(paragraph(b)))')
  })

  it('does nothing on an item in a callout', async () => {
    expect(await run([{ type: 'callout', content: [bullets('a')] }], 'a')).toBe('callout(bulletList(listItem(paragraph(a))))')
  })

  it('moves an item out of a toggle and nests the items after it', async () => {
    expect(await run([toggle(bullets('b1', 'b2', 'b3'))], 'b2')).toBe('details(detailsSummary(tg),detailsContent(bulletList(listItem(paragraph(b1))))),bulletList(listItem(paragraph(b2),bulletList(listItem(paragraph(b3)))))')
  })

  it('leaves an empty line in the toggle when its only list moves out', async () => {
    expect(await run([toggle(bullets('b1', 'b2'))], 'b1')).toBe('details(detailsSummary(tg),detailsContent(paragraph)),bulletList(listItem(paragraph(b1),bulletList(listItem(paragraph(b2)))))')
  })
})

describe('expand and collapse all toggles', () => {
  const toggle = (summary: string, ...children: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: summary }] }, { type: 'detailsContent', content: children.length ? children : [{ type: 'paragraph' }] }] })
  const states = (target: Editor) => Array.from(target.view.dom.querySelectorAll('[data-type="details"]')).map((element) => element.classList.contains('is-open'))

  it('opens every toggle when one is closed and closes all when every one is open', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [toggle('a', toggle('inner')), toggle('b'), { type: 'paragraph' }] } })
    vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
    editor.view.dom.querySelector<HTMLButtonElement>('[data-type="details"] > button')!.click()
    await tick()
    expect(states(editor)).toEqual([true, false, false])
    expect(pressKey(editor, 't', { ctrlKey: true, altKey: true })).toBe(true)
    await tick()
    expect(states(editor)).toEqual([true, true, true])
    expect(pressKey(editor, 't', { ctrlKey: true, altKey: true })).toBe(true)
    await tick()
    expect(states(editor)).toEqual([false, false, false])
  })
})

describe('delete at the end of a toggle title', () => {
  const shape = (node: JSONContent): string => node.content ? `${node.type}(${node.content.map(shape).join(',')})` : node.type === 'text' ? node.text! : node.type!
  const line = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
  const toggle = (...children: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'ti' }] }, { type: 'detailsContent', content: children }] })

  it.each([
    [true, [toggle(line('k1'), line('k2')), line('after')], 'details(detailsSummary(tik1),detailsContent(paragraph(k2))),paragraph(after)'],
    [true, [toggle(line('k1')), line('after')], 'details(detailsSummary(tik1),detailsContent(paragraph)),paragraph(after)'],
    [false, [toggle(line('k1')), line('after')], 'details(detailsSummary(tiafter),detailsContent(paragraph(k1))),paragraph'],
    [false, [toggle(line('k1')), { type: 'codeBlock', content: [{ type: 'text', text: 'code' }] }], 'details(detailsSummary(ticode),detailsContent(paragraph(k1))),paragraph'],
  ])('pulls the next line into the title (open %s)', async (open, content, expected) => {
    editor = await createTestEditor({ content: { type: 'doc', content } })
    if (open) {
      vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
      editor.view.dom.querySelector<HTMLButtonElement>('[data-type="details"] > button')!.click()
      await tick()
    }
    placeCursor(editor, 'ti')
    expect(pressKey(editor, 'Delete')).toBe(true)
    expect(shape(editor.getJSON())).toBe(`doc(${expected})`)
    expect(editor.state.selection.$from.parent.type.name).toBe('detailsSummary')
    expect(editor.state.selection.$from.parentOffset).toBe(2)
  })
})

describe('tab under the block above', () => {
  const line = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
  const bullets = (...items: JSONContent[][]): JSONContent => ({ type: 'bulletList', content: items.map((content) => ({ type: 'listItem', content })) })
  const details = (...children: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'ti' }] }, { type: 'detailsContent', content: children }] })
  const select = (start: string, end: string) => {
    placeCursor(editor!, start, 1)
    const from = editor!.state.selection.from
    placeCursor(editor!, end, 1)
    editor!.view.dispatch(editor!.state.tr.setSelection(TextSelection.create(editor!.state.doc, from, editor!.state.selection.from)))
  }

  it.each([
    ['nests a paragraph under the last item of the list above', [bullets([line('a1')]), line('pp'), line('qq')], 'pp', 'pp', 'doc(bulletList(listItem(paragraph("a1"), paragraph("pp"))), paragraph("qq"))'],
    ['nests every selected block under the last item of the list above', [bullets([line('a1')]), line('pp'), line('qq')], 'pp', 'qq', 'doc(bulletList(listItem(paragraph("a1"), paragraph("pp"), paragraph("qq"))), paragraph)'],
    ['moves every selected block into the toggle above', [details(line('kid')), line('pp'), bullets([line('b1')])], 'pp', 'b1', 'doc(details(detailsSummary("ti"), detailsContent(paragraph("kid"), paragraph("pp"), bulletList(listItem(paragraph("b1"))))), paragraph)'],
    ['replaces the empty block of the toggle above', [details({ type: 'paragraph' }), line('pp'), line('qq')], 'pp', 'qq', 'doc(details(detailsSummary("ti"), detailsContent(paragraph("pp"), paragraph("qq"))), paragraph)'],
  ])('%s', async (_name, content, start, end, expected) => {
    editor = await createTestEditor({ content: { type: 'doc', content } })
    select(start, end)
    expect(pressKey(editor, 'Tab')).toBe(true)
    expect(editor.state.doc.toString()).toBe(expected)
    expect(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, '/')).toBe(start === end ? '' : `${start.slice(1)}/${end.slice(0, 1)}`)
  })

  it('opens a closed toggle when blocks move into it', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [details(line('kid')), line('pp'), line('qq')] } })
    vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
    select('pp', 'qq')
    pressKey(editor, 'Tab')
    await tick()
    expect((editor.view.nodeDOM(0) as HTMLElement).classList.contains('is-open')).toBe(true)
  })

  it('outdents a paragraph nested under a list item with shift tab', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [bullets([line('a1')]), line('pp'), line('qq')] } })
    placeCursor(editor, 'pp', 1)
    pressKey(editor, 'Tab')
    expect(pressKey(editor, 'Tab', { shiftKey: true })).toBe(true)
    expect(editor.state.doc.toString()).toBe('doc(bulletList(listItem(paragraph("a1"))), paragraph("pp"), paragraph("qq"))')
    expect(editor.state.selection.$from.parent.textContent).toBe('pp')
    expect(editor.state.selection.$from.parentOffset).toBe(1)
  })
  it.each([
    ['under the last item of the list above', [bullets([line('ba')]), { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tb' }] }, { type: 'detailsContent', content: [line('kb')] }] }], 'Tab', 'doc(bulletList(listItem(paragraph("ba"), details(detailsSummary("tb"), detailsContent(paragraph("kb"))))), paragraph)'],
    ['into the toggle above', [details(line('ka')), { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tb' }] }, { type: 'detailsContent', content: [line('kb')] }] }], 'Tab', 'doc(details(detailsSummary("ti"), detailsContent(paragraph("ka"), details(detailsSummary("tb"), detailsContent(paragraph("kb"))))), paragraph)'],
    ['out of a list item', [bullets([line('ba'), { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tb' }] }, { type: 'detailsContent', content: [line('kb')] }] }])], 'Shift-Tab', 'doc(bulletList(listItem(paragraph("ba"))), details(detailsSummary("tb"), detailsContent(paragraph("kb"))), paragraph)'],
    ['out of the toggle around it', [details(line('ka'), { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'tb' }] }, { type: 'detailsContent', content: [line('kb')] }] })], 'Shift-Tab', 'doc(details(detailsSummary("ti"), detailsContent(paragraph("ka"))), details(detailsSummary("tb"), detailsContent(paragraph("kb"))), paragraph)'],
  ])('moves a toggle from its title %s with %s', async (_name, content, key, expected) => {
    editor = await createTestEditor({ content: { type: 'doc', content: content as JSONContent[] } })
    vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true)
    placeCursor(editor, 'tb', 1)
    expect(pressKey(editor, 'Tab', { shiftKey: key === 'Shift-Tab' })).toBe(true)
    expect(editor.state.doc.toString()).toBe(expected)
    expect(editor.state.selection.$from.parent.type.name).toBe('detailsSummary')
    expect(editor.state.selection.$from.parent.textContent).toBe('tb')
    expect(editor.state.selection.$from.parentOffset).toBe(1)
  })
})
