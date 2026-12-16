import { Editor, type AnyExtension, type JSONContent } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { vi } from 'vitest'
import { createExtensions, type CreateExtensionsOptions } from '../../src/extensions/defaults'
import { en } from '../../src/i18n/en'
import { connectLocalPeers, createLocalPeer } from '../../src/collaboration/localSync'
import { sanitizeContent } from '../../src/format/sanitize'

export type TestEditorOptions = Partial<CreateExtensionsOptions> & {
  content?: JSONContent | string
  extraExtensions?: AnyExtension[]
  onContentError?: (error: Error) => void
}

export function tick(milliseconds = 0) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export async function createTestEditor(options: TestEditorOptions = {}): Promise<Editor> {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const editor = new Editor({
    element,
    extensions: createExtensions({ labels: en, ...options, extensions: options.extraExtensions }),
    enableContentCheck: true,
    onContentError: ({ error }) => (options.onContentError ? options.onContentError(error) : undefined),
  })
  if (!options.collaboration && options.content !== undefined) {
    const content = typeof options.content === 'string' ? options.content : sanitizeContent(options.content, editor.schema)
    editor
      .chain()
      .command(({ tr }) => {
        tr.setMeta('addToHistory', false)
        return true
      })
      .setContent(content, { emitUpdate: false, errorOnInvalidContent: typeof content !== 'string' })
      .run()
  }
  editor.view.dispatch(editor.state.tr.setMeta('votion:init', true).setMeta('addToHistory', false))
  await tick()
  return editor
}

export async function createCollaborativePair(options: TestEditorOptions = {}) {
  const first = createLocalPeer()
  const second = createLocalPeer()
  const disconnect = connectLocalPeers([first, second])
  const left = await createTestEditor({
    ...options,
    collaboration: { document: first.document, awareness: first.awareness, field: 'test', user: { name: 'Left', color: '#2383e2', kind: 'WEB' } },
  })
  const right = await createTestEditor({
    ...options,
    collaboration: { document: second.document, awareness: second.awareness, field: 'test', user: { name: 'Right', color: '#d9730d', kind: 'PHONE' } },
  })
  return { left, right, first, second, disconnect }
}

export function createDetachedDocument(): { document: Y.Doc; awareness: Awareness } {
  const document = new Y.Doc()
  return { document, awareness: new Awareness(document) }
}

export function stripIds(content: JSONContent): JSONContent {
  const { attrs, content: children, ...rest } = content
  const result: JSONContent = { ...rest }
  if (attrs) {
    const others = Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'id'))
    if (Object.keys(others).length > 0) {
      result.attrs = others
    }
  }
  if (children) {
    result.content = children.map(stripIds)
  }
  return result
}

export function textOf(editor: Editor): string[] {
  const blocks: string[] = []
  editor.state.doc.forEach((node) => blocks.push(node.textContent))
  return blocks
}

export function placeCursor(editor: Editor, text: string, offset = text.length) {
  let target = -1
  editor.state.doc.descendants((node, position) => {
    if (target >= 0) {
      return false
    }
    if (node.isText && node.text?.includes(text)) {
      target = position + node.text.indexOf(text) + offset
      return false
    }
    return true
  })
  if (target < 0) {
    throw new Error(`text "${text}" not found`)
  }
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, target)))
}

export function typeText(editor: Editor, text: string) {
  editor.view.dispatch(editor.state.tr.insertText(text))
}

export function typeWithRules(editor: Editor, text: string) {
  for (const character of text) {
    const { from, to } = editor.state.selection
    const handled = editor.view.someProp('handleTextInput', (handler) => handler(editor.view, from, to, character, () => editor.state.tr.insertText(character, from, to)))
    if (!handled) {
      editor.view.dispatch(editor.state.tr.insertText(character, from, to))
    }
  }
}

export function pressKey(editor: Editor, key: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  return editor.view.someProp('handleKeyDown', (handler) => handler(editor.view, event)) ?? false
}

let now = Date.now()

export function useControlledClock() {
  now = Date.now()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
}

export function advanceClock(milliseconds: number) {
  now += milliseconds
  vi.setSystemTime(now)
}

export function paragraphs(...texts: string[]): JSONContent {
  return {
    type: 'doc',
    content: texts.map((text) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })),
  }
}
