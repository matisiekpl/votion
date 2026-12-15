import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import * as Y from 'yjs'
import { defineBlock, decodeAttribute, encodeAttribute } from '../../src/blocks/defineBlock'
import { createCollaborativePair, createTestEditor, paragraphs, stripIds, tick } from './helpers'

const Chip = defineBlock({
  name: 'chip',
  kind: 'inline',
  attrs: {
    entryId: { default: null, type: 'string' },
    status: { default: 'pending' },
    count: { default: 0 },
    slots: { default: [] },
    verified: { default: false },
  },
  renderText: (attributes) => `[${attributes.entryId}]`,
})

const Card = defineBlock({
  name: 'card',
  attrs: { title: { default: '' }, meta: { default: null, type: 'json' } },
  renderText: (attributes) => attributes.title,
  markdown: { serialize: (node) => `> card: ${node.attrs?.title}` },
})

const Section = defineBlock({ name: 'section', content: 'blocks', attrs: { label: { default: 'A' } } })

const Line = defineBlock({ name: 'line', content: 'inline', attrs: { role: { default: 'doctor' } }, html: { tag: 'p' } })

const blocks = [Chip, Card, Section, Line]

let editors: Editor[] = []

afterEach(() => {
  editors.forEach((editor) => editor.destroy())
  editors = []
})

async function make(content?: JSONContent | string) {
  const editor = await createTestEditor({ blocks, content })
  editors.push(editor)
  return editor
}

const richDocument: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Take ' },
        { type: 'chip', attrs: { entryId: '42', status: 'confirmed', count: 3, slots: [{ time: '08:00', amount: '1' }], verified: true } },
      ],
    },
    { type: 'card', attrs: { title: 'Card', meta: { width: 10, kind: 'NOTE' } } },
    { type: 'section', attrs: { label: 'B' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'inside' }] }] },
    { type: 'line', attrs: { role: 'guest' }, content: [{ type: 'text', text: 'said' }] },
    { type: 'paragraph' },
  ],
}

describe('defineBlock', () => {
  it('rejects invalid names and inline blocks with block content', () => {
    expect(() => defineBlock({ name: 'Bad-name' })).toThrow()
    expect(() => defineBlock({ name: 'broken', kind: 'inline', content: 'blocks' })).toThrow()
  })

  it('resolves defaults for behaviour flags', () => {
    expect(Card.definition).toMatchObject({ kind: 'block', content: 'none', placement: 'flow', sticky: false, locked: false, draggable: true, selectable: true })
    expect(Chip.definition.draggable).toBe(false)
    const locked = defineBlock({ name: 'locked', locked: true, draggable: true })
    expect(locked.definition.draggable).toBe(false)
    const inlinePinned = defineBlock({ name: 'inlinePinned', kind: 'inline', placement: 'pinned-end', sticky: 'bottom' })
    expect(inlinePinned.definition.placement).toBe('flow')
    expect(inlinePinned.definition.sticky).toBe(false)
  })

  it('keeps blocks with editable content out of native dragging', async () => {
    const editor = await make(richDocument)
    expect(editor.schema.nodes.card!.spec.draggable).toBe(true)
    expect(editor.schema.nodes.line!.spec.draggable).toBe(false)
    expect(editor.schema.nodes.section!.spec.draggable).toBe(false)
  })

  it('round-trips attributes through JSON', async () => {
    const editor = await make(richDocument)
    expect(stripIds(editor.getJSON())).toEqual(richDocument)
  })

  it('round-trips typed attributes through HTML', async () => {
    const editor = await make(richDocument)
    const html = editor.getHTML()
    expect(html).toContain('data-entry-id="42"')
    expect(html).toContain('data-slots="[{&quot;time&quot;:&quot;08:00&quot;,&quot;amount&quot;:&quot;1&quot;}]"')
    const copy = await make(html)
    expect(stripIds(copy.getJSON())).toEqual(richDocument)
  })

  it('encodes and decodes attribute types', () => {
    expect(encodeAttribute('x', 'string')).toBe('x')
    expect(encodeAttribute(3, 'number')).toBe('3')
    expect(encodeAttribute({ a: 1 }, 'json')).toBe('{"a":1}')
    expect(encodeAttribute(null, 'json')).toBeNull()
    expect(decodeAttribute('true', { default: false })).toBe(true)
    expect(decodeAttribute('12', { default: 0 })).toBe(12)
    expect(decodeAttribute('abc', { default: 0 })).toBe(0)
    expect(decodeAttribute('123', { default: '' })).toBe('123')
    expect(decodeAttribute(null, { default: 'fallback' })).toBe('fallback')
    expect(decodeAttribute('{broken', { default: null })).toBe('{broken')
  })

  it('uses renderText for plain text and markdown hooks', async () => {
    const editor = await make(richDocument)
    expect(editor.getText()).toContain('Take [42]')
    expect(editor.getText()).toContain('Card')
    expect(editor.getMarkdown()).toContain('> card: Card')
  })

  it('round-trips attributes through Yjs between two editors', async () => {
    const { left, right, disconnect } = await createCollaborativePair({ blocks })
    editors.push(left, right)
    left.commands.setContent(richDocument)
    await tick()
    expect(stripIds(right.getJSON())).toEqual(stripIds(left.getJSON()))
    expect(right.getJSON().content?.[1]?.attrs?.meta).toEqual({ width: 10, kind: 'NOTE' })
    disconnect()
  })

  it('keeps block ids stable across Yjs encoding', async () => {
    const { left, right, first, disconnect } = await createCollaborativePair({ blocks })
    editors.push(left, right)
    left.commands.setContent(paragraphs('a', 'b'))
    await tick()
    const ids = (left.getJSON().content ?? []).map((node) => node.attrs?.id)
    expect(ids.every((id) => typeof id === 'string')).toBe(true)
    expect((right.getJSON().content ?? []).map((node) => node.attrs?.id)).toEqual(ids)
    const restored = new Y.Doc()
    Y.applyUpdate(restored, Y.encodeStateAsUpdate(first.document))
    expect(restored.getXmlFragment('test').length).toBe(2)
    disconnect()
  })
})
