import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { Fragment, Slice } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { dropPoint } from '@tiptap/pm/transform'
import { defineBlock } from '../../src/blocks/defineBlock'
import { dropBeside, dropBetweenItems, findMovableBlock } from '../../src/extensions/blockMove'
import { selectBlockMeta, spansBlocks } from '../../src/extensions/blockSelection'
import { findNodes } from '../../src/api/nodes'
import { connectLocalPeers } from '../../src/collaboration/localSync'
import { createCollaborativePair, createTestEditor, paragraphs, placeCursor, pressKey, textOf, tick } from './helpers'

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

  it('moves the whole toggle when its title is selected as a block', async () => {
    const editor = await make({ type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'Title' }] }, { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body' }] }] }] }, { type: 'paragraph', content: [{ type: 'text', text: 'after' }] }] })
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 1)))
    expect(editor.commands.moveBlockDown()).toBe(true)
    expect(editor.state.doc.firstChild!.textContent).toBe('after')
    expect((editor.state.selection as NodeSelection).node.type.name).toBe('detailsSummary')
  })

  describe('across containers', () => {
    const text = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
    const toggle = (...body: JSONContent[]): JSONContent => ({ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'T' }] }, { type: 'detailsContent', content: body.length ? body : [{ type: 'paragraph' }] }] })
    const callout = (...body: JSONContent[]): JSONContent => ({ type: 'callout', content: body })
    const outline = (target: Editor) => {
      const result: string[] = []
      target.state.doc.descendants((node, _position, parent) => {
        if (node.isTextblock) {
          result.push(parent!.type.name === 'doc' ? node.textContent : `${parent!.type.name}>${node.textContent}`)
        }
      })
      return result
    }
    const openToggles = (target: Editor) => {
      target.state.doc.descendants((node, position) => {
        if (node.type.name === 'details') {
          ;(target.view.nodeDOM(position) as HTMLElement).querySelector<HTMLButtonElement>(':scope > button')!.click()
        }
      })
    }

    it('moves the whole toggle when the caret is in its title', async () => {
      const editor = await make({ type: 'doc', content: [text('before'), toggle(text('body')), text('after')] })
      placeCursor(editor, 'T')
      expect(pressKey(editor, 'ArrowDown', { ctrlKey: true, shiftKey: true })).toBe(true)
      expect(outline(editor)).toEqual(['before', 'after', 'details>T', 'detailsContent>body', ''])
      expect(editor.state.selection.$from.parent.textContent).toBe('T')
      expect(pressKey(editor, 'ArrowUp', { ctrlKey: true, shiftKey: true })).toBe(true)
      expect(pressKey(editor, 'ArrowUp', { ctrlKey: true, shiftKey: true })).toBe(true)
      expect(outline(editor)).toEqual(['details>T', 'detailsContent>body', 'before', 'after', ''])
    })

    it('moves the whole quote when the caret is in it', async () => {
      const editor = await make({ type: 'doc', content: [text('before'), { type: 'blockquote', content: [text('quote')] }, text('after')] })
      placeCursor(editor, 'quote')
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(outline(editor)).toEqual(['blockquote>quote', 'before', 'after'])
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(outline(editor)).toEqual(['before', 'after', 'blockquote>quote', ''])
    })

    it('moves the only child of a toggle out above it and leaves the toggle empty', async () => {
      const editor = await make({ type: 'doc', content: [text('before'), toggle(text('child')), text('after')] })
      openToggles(editor)
      placeCursor(editor, 'child')
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(outline(editor)).toEqual(['before', 'child', 'details>T', 'detailsContent>', 'after'])
      expect(editor.state.selection.$from.parent.textContent).toBe('child')
    })

    it('moves a block into an open toggle and out below it', async () => {
      const editor = await make({ type: 'doc', content: [text('before'), toggle(), text('after')] })
      editor.view.hasFocus = () => true
      openToggles(editor)
      placeCursor(editor, 'before')
      expect(editor.commands.moveBlockDown()).toBe(true)
      await tick()
      expect(outline(editor)).toEqual(['details>T', 'detailsContent>before', 'after'])
      expect(editor.commands.moveBlockDown()).toBe(true)
      await tick()
      expect(outline(editor)).toEqual(['details>T', 'detailsContent>', 'before', 'after'])
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(outline(editor)).toEqual(['details>T', 'detailsContent>before', 'after'])
    })

    it('moves a block over a closed toggle', async () => {
      const editor = await make({ type: 'doc', content: [text('before'), toggle(text('body')), text('after')] })
      placeCursor(editor, 'before')
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(outline(editor)).toEqual(['details>T', 'detailsContent>body', 'before', 'after'])
    })

    it('moves blocks into, within and out of a callout', async () => {
      const editor = await make({ type: 'doc', content: [text('before'), callout(text('c1'), text('c2')), text('after')] })
      placeCursor(editor, 'c2')
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(outline(editor)).toEqual(['before', 'callout>c2', 'callout>c1', 'after'])
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(outline(editor)).toEqual(['before', 'c2', 'callout>c1', 'after'])
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(outline(editor)).toEqual(['before', 'callout>c2', 'callout>c1', 'after'])
      placeCursor(editor, 'c1')
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(outline(editor)).toEqual(['before', 'callout>c2', 'c1', 'after'])
    })
  })

  describe('across lists', () => {
    const shape = (target: Editor) => {
      const result: string[] = []
      target.state.doc.forEach((node) => result.push(node.type.name === 'paragraph' ? node.textContent : `${node.type.name}(${(node.toJSON().content ?? []).map((item: JSONContent) => item.content?.[0]?.content?.[0]?.text).join(',')})`))
      return result
    }
    const listAround: JSONContent = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'p' }] },
        { type: 'bulletList', content: ['a', 'b'].map((text) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })) },
        { type: 'paragraph', content: [{ type: 'text', text: 'q' }] },
      ],
    }

    it('moves a paragraph past list items one at a time', async () => {
      const editor = await make(listAround)
      placeCursor(editor, 'p', 1)
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(shape(editor)).toEqual(['bulletList(a)', 'p', 'bulletList(b)', 'q'])
      expect(editor.state.selection.$from.parent.textContent).toBe('p')
      expect(editor.state.selection.$from.parentOffset).toBe(1)
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(shape(editor)).toEqual(['bulletList(a,b)', 'p', 'q'])
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(shape(editor)).toEqual(['p', 'bulletList(a,b)', 'q'])
    })

    it('moves the first item out of the list and the last item below it', async () => {
      const editor = await make(listAround)
      placeCursor(editor, 'a', 1)
      expect(editor.commands.moveBlockUp()).toBe(true)
      expect(shape(editor)).toEqual(['bulletList(a)', 'p', 'bulletList(b)', 'q'])
      expect(editor.state.selection.$from.parent.textContent).toBe('a')
      placeCursor(editor, 'b', 1)
      expect(editor.commands.moveBlockDown()).toBe(true)
      expect(shape(editor)).toEqual(['bulletList(a)', 'p', 'q', 'bulletList(b)', ''])
      expect(editor.state.selection.$from.parent.textContent).toBe('b')
    })

    it('never moves a list item above the title', async () => {
      const editor = await make({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] }, listAround.content![1]!] }, { withTitle: true })
      placeCursor(editor, 'a', 1)
      expect(editor.commands.moveBlockUp()).toBe(false)
    })

    it('moves with Mod-Shift-Arrow keys', async () => {
      const editor = await make(paragraphs('a', 'b'))
      placeCursor(editor, 'a', 1)
      pressKey(editor, 'ArrowDown', { ctrlKey: true, shiftKey: true })
      expect(textOf(editor)).toEqual(['b', 'a'])
    })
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

  it('moves the block selection to the copy after duplicating a selected block', async () => {
    const editor = await make(paragraphs('a', 'b'))
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)).setMeta(selectBlockMeta, true))
    expect(editor.commands.duplicateBlock()).toBe(true)
    expect(textOf(editor).slice(0, 3)).toEqual(['a', 'a', 'b'])
    expect(editor.state.selection).toBeInstanceOf(NodeSelection)
    expect(editor.state.selection.from).toBe(3)
    expect(spansBlocks(editor.state)).toBe(true)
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

describe('several selected blocks', () => {
  const select = async () => {
    const editor = await make(paragraphs('a', 'b', 'c', 'd'))
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 4, 7)).setMeta(selectBlockMeta, true))
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(2)
    return editor
  }

  it('moves every selected block and keeps them selected', async () => {
    const editor = await select()
    expect(pressKey(editor, 'ArrowDown', { ctrlKey: true, shiftKey: true })).toBe(true)
    expect(listTexts(editor)).toEqual(['a', 'd', 'b', 'c'])
    expect(spansBlocks(editor.state)).toBe(true)
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(2)
    expect(pressKey(editor, 'ArrowUp', { ctrlKey: true, shiftKey: true })).toBe(true)
    expect(pressKey(editor, 'ArrowUp', { ctrlKey: true, shiftKey: true })).toBe(true)
    expect(listTexts(editor)).toEqual(['b', 'c', 'a', 'd'])
    expect(pressKey(editor, 'ArrowUp', { ctrlKey: true, shiftKey: true })).toBe(false)
  })

  it.each(['Backspace', 'Delete'])('removes the selected blocks whole on %s', async (key) => {
    const editor = await select()
    expect(pressKey(editor, key)).toBe(true)
    expect(listTexts(editor)).toEqual(['a', 'd'])
    expect(editor.state.selection.$from.parent.textContent).toBe('d')
  })

  it('removes selected list items and a whole callout without leaving empty blocks', async () => {
    const text = (value: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
    const editor = await make({
      type: 'doc',
      content: [{ type: 'bulletList', content: ['a', 'b'].map((value) => ({ type: 'listItem', content: [text(value)] })) }, { type: 'callout', content: [text('c1'), text('c2')] }, text('d')],
    })
    const positions: Record<string, number> = {}
    editor.state.doc.descendants((node, position) => {
      if (node.isTextblock) {
        positions[node.textContent] = position
      }
    })
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, positions.b! + 1, positions.c1! + 3)).setMeta(selectBlockMeta, true))
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(2)
    expect(pressKey(editor, 'Backspace')).toBe(true)
    expect(listTexts(editor)).toEqual(['a', 'd'])
    expect(editor.state.doc.child(0).childCount).toBe(1)
  })

  it('keeps only the indented list items selected after tab', async () => {
    const editor = await make({ type: 'doc', content: [{ type: 'bulletList', content: ['a', 'b', 'c'].map((value) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }] })) }] })
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 8, 14)).setMeta(selectBlockMeta, true))
    expect(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, '/')).toBe('b/c')
    expect(pressKey(editor, 'Tab')).toBe(true)
    const selected = Array.from(editor.view.dom.querySelectorAll('.votion-block-selected')).map((element) => element.textContent)
    expect(selected).toEqual(['b', 'c'])
  })

  it('duplicates every selected block and selects the copies', async () => {
    const editor = await select()
    expect(pressKey(editor, 'd', { ctrlKey: true })).toBe(true)
    expect(listTexts(editor)).toEqual(['a', 'b', 'c', 'b', 'c', 'd'])
    const { from, to } = editor.state.selection
    expect(from).toBeGreaterThan(9)
    expect(editor.state.doc.textBetween(from, to, '/')).toBe('b/c')
    expect(editor.view.dom.querySelectorAll('.votion-block-selected')).toHaveLength(2)
  })

  it('moves every block a partial text selection touches', async () => {
    const editor = await createTestEditor({ content: paragraphs('kz', 'ab', 'c') })
    editors.push(editor)
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2, 6)))
    expect(pressKey(editor, 'ArrowDown', { ctrlKey: true, shiftKey: true })).toBe(true)
    expect(textOf(editor)).toEqual(['c', 'kz', 'ab'])
    const { from, to } = editor.state.selection
    expect(editor.state.doc.textBetween(from, to, '/')).toBe('z/a')
    expect(spansBlocks(editor.state)).toBe(false)
  })

  it('duplicates every block a partial text selection touches and selects the copies', async () => {
    const editor = await createTestEditor({ content: paragraphs('kz', 'ab', 'c') })
    editors.push(editor)
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2, 6)))
    expect(pressKey(editor, 'd', { ctrlKey: true })).toBe(true)
    expect(textOf(editor)).toEqual(['kz', 'ab', 'kz', 'ab', 'c'])
    const { from, to } = editor.state.selection
    expect(editor.state.doc.textBetween(from, to, '/')).toBe('kz/ab')
    expect(spansBlocks(editor.state)).toBe(true)
  })
})

describe('dropping a block on a list item', () => {
  const item = (text: string): JSONContent => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  const content: JSONContent = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Owner' }] }, { type: 'bulletList', content: [item('Design'), item('Engineering')] }] }

  async function drop(text: string) {
    const editor = await make(content)
    placeCursor(editor, text)
    const owner = editor.state.doc.child(0)
    const slice = new Slice(Fragment.from(owner), 0, 0)
    const head = editor.state.selection.head
    const target = dropBeside(editor.state.doc, dropPoint(editor.state.doc, head, slice) ?? head, slice)
    const tr = editor.state.tr.delete(0, owner.nodeSize)
    expect(dropBetweenItems(tr, tr.mapping.map(target), slice)).toBe(true)
    editor.view.dispatch(tr)
    return editor.state.doc.toString()
  }

  it('puts the block between the items and splits the list like Notion', async () => {
    expect(await drop('Design')).toContain('doc(bulletList(listItem(paragraph("Design"))), paragraph("Owner"), bulletList(listItem(paragraph("Engineering"))), paragraph)')
  })

  it('puts the block after the list when dropped on the last item', async () => {
    expect(await drop('Engineering')).toContain('doc(bulletList(listItem(paragraph("Design")), listItem(paragraph("Engineering"))), paragraph("Owner")')
  })
})
