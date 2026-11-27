import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, JSONContent } from '@tiptap/core'
import { createTestEditor, stripIds, tick } from './helpers'
import { restoreContent, sanitizeContent, containsUnsupported } from '../../src/format/sanitize'
import { exportMarkdown } from '../../src/format/markdown'

const fixture = (name: string) => resolve(process.cwd(), 'tests/fixtures', name)
const document = JSON.parse(readFileSync(fixture('document.json'), 'utf8')) as JSONContent

function golden(name: string, actual: string) {
  const path = fixture(name)
  if (process.env.UPDATE_GOLDEN || !existsSync(path)) {
    writeFileSync(path, actual)
  }
  expect(actual).toBe(readFileSync(path, 'utf8'))
}

let editor: Editor | null = null

afterEach(() => {
  editor?.destroy()
  editor = null
})

describe('document format', () => {
  it('loads the fixture without changes', async () => {
    editor = await createTestEditor({ content: document })
    expect(editor.getJSON()).toEqual(document)
  })

  it('round-trips the fixture through HTML', async () => {
    editor = await createTestEditor({ content: document })
    const html = editor.getHTML()
    const second = await createTestEditor({ content: html })
    expect(second.getJSON()).toEqual(document)
    second.destroy()
  })

  it('matches the golden markdown export', async () => {
    editor = await createTestEditor({ content: document })
    golden('document.md', editor.getMarkdown())
  })

  it('matches the golden HTML export', async () => {
    editor = await createTestEditor({ content: document })
    golden('document.html', editor.getHTML())
  })

  it('keeps styling out of link marks', async () => {
    editor = await createTestEditor({ content: '<p><a href="https://a.pl" class="x" target="_self" rel="nofollow">a</a></p>' })
    const link = editor.getJSON().content?.[0]?.content?.[0]?.marks?.[0]
    expect(link).toEqual({ type: 'link', attrs: { href: 'https://a.pl', title: null } })
    expect(editor.getHTML()).toContain('target="_blank"')
  })

  it('stores colors as tokens and ignores pasted inline colors', async () => {
    editor = await createTestEditor({ content: '<p><span style="color: #ff0000">a</span><span data-text-color="blue">b</span><mark>c</mark></p>' })
    const nodes = editor.getJSON().content?.[0]?.content ?? []
    expect(nodes[0]?.marks).toBeUndefined()
    expect(nodes[1]?.marks).toEqual([{ type: 'textColor', attrs: { color: 'blue' } }])
    expect(nodes[2]?.marks).toEqual([{ type: 'highlight', attrs: { color: 'yellow' } }])
  })

  it('rejects unknown color tokens', async () => {
    editor = await createTestEditor({ content: '<p><span data-text-color="#123456">a</span></p>' })
    expect(editor.getJSON().content?.[0]?.content?.[0]?.marks).toEqual([{ type: 'textColor', attrs: { color: 'default' } }])
  })

  it('assigns unique ids to every block', async () => {
    editor = await createTestEditor({ content: '<p>a</p><ul><li><p>b</p></li></ul><blockquote><p>c</p></blockquote>' })
    const ids: unknown[] = []
    editor.state.doc.descendants((node) => {
      if (node.isBlock) {
        ids.push(node.attrs.id)
      }
    })
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('regenerates duplicated ids on paste', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'paragraph', attrs: { id: 'same' }, content: [{ type: 'text', text: 'a' }] }] } })
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'paragraph', attrs: { id: 'same' }, content: [{ type: 'text', text: 'b' }] })
    await tick()
    const ids: unknown[] = []
    editor.state.doc.forEach((node) => ids.push(node.attrs.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('exports empty paragraphs without html entities and collapses blank runs', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'paragraph' }, { type: 'paragraph' }, { type: 'paragraph', content: [{ type: 'text', text: 'b' }] }, { type: 'paragraph' }] } })
    const markdown = exportMarkdown(editor)
    expect(markdown).not.toContain('&nbsp;')
    expect(markdown).toBe('a\n\nb')
  })

  it('renders resize handles for images', async () => {
    editor = await createTestEditor({ content: { type: 'doc', content: [{ type: 'image', attrs: { src: 'a.png', width: 300, height: 200 } }] } })
    expect(editor.view.dom.querySelectorAll('[data-resize-handle]').length).toBe(4)
    expect(editor.getJSON().content?.[0]?.attrs).toMatchObject({ width: 300, height: 200 })
  })

  it('parses markdown content', async () => {
    editor = await createTestEditor()
    editor.commands.setContent('# Title\n\n- [x] done\n\n**bold**', { contentType: 'markdown' })
    expect(stripIds(editor.getJSON())).toEqual({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
        { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'done' }] }] }] },
        { type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'bold' }] },
      ],
    })
  })
})

describe('unknown content', () => {
  const unknownDocument: JSONContent = {
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { id: 'p-1' }, content: [{ type: 'text', text: 'a' }, { type: 'sparkle', attrs: { size: 3 } }] },
      { type: 'chart', attrs: { id: 'c-1', series: [1, 2, 3] } },
      { type: 'paragraph', attrs: { id: 'p-2' }, content: [{ type: 'text', marks: [{ type: 'glow' }], text: 'g' }] },
    ],
  }

  it('wraps unknown nodes and marks instead of dropping the document', async () => {
    editor = await createTestEditor()
    const sanitized = sanitizeContent(unknownDocument, editor.schema)
    expect(containsUnsupported(sanitized)).toBe(true)
    expect(sanitized.content?.[1]?.type).toBe('unsupported')
    expect(sanitized.content?.[0]?.content?.[1]?.type).toBe('unsupportedInline')
    expect(sanitized.content?.[2]?.content?.[0]?.type).toBe('unsupportedInline')
  })

  it('restores original data on export', async () => {
    editor = await createTestEditor({ content: unknownDocument })
    expect(editor.getText()).toContain('a')
    expect(restoreContent(editor.getJSON())).toEqual(unknownDocument)
  })

  it('keeps unknown data intact while the user edits around it', async () => {
    editor = await createTestEditor({ content: unknownDocument })
    editor.commands.insertContentAt(1, 'x')
    const restored = restoreContent(editor.getJSON())
    expect(restored.content?.[1]).toEqual(unknownDocument.content?.[1])
    expect(restored.content?.[2]).toEqual(unknownDocument.content?.[2])
  })
})
