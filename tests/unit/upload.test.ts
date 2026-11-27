import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Editor } from '@tiptap/core'
import { getPlaceholders, getUploader } from '../../src/extensions/upload'
import { findNodes } from '../../src/api/nodes'
import type { UploadError, UploadHandler, UploadResult } from '../../src/types'
import { createCollaborativePair, createTestEditor, paragraphs, placeCursor, textOf, tick } from './helpers'

let editors: Editor[] = []

afterEach(() => {
  editors.forEach((editor) => editor.destroy())
  editors = []
})

function deferredHandler() {
  const pending: { file: File; resolve: (result: UploadResult) => void; reject: (error: unknown) => void; signal: AbortSignal; progress: (value: number) => void }[] = []
  const handler: UploadHandler = (file, options) =>
    new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted')))
      pending.push({ file, resolve, reject, signal: options.signal, progress: options.onProgress })
    })
  return { handler, pending }
}

async function make(handler: UploadHandler | null, onError: (error: UploadError) => void = () => undefined, content = paragraphs('a', '')) {
  const editor = await createTestEditor({ content, upload: { handler, onError, limits: { maxImageSize: 10, acceptFile: ['application/pdf', 'image/*'] } } })
  editors.push(editor)
  return editor
}

const image = (name = 'photo.png', size = 4) => new File(['x'.repeat(size)], name, { type: 'image/png' })
const pdf = (name = 'doc.pdf') => new File(['%PDF'], name, { type: 'application/pdf' })

describe('upload pipeline', () => {
  it('shows a placeholder and replaces an empty paragraph with the image', async () => {
    const { handler, pending } = deferredHandler()
    const editor = await make(handler)
    getUploader(editor).insertFile(image(), editor.state.doc.child(0).nodeSize + 1)
    expect(getPlaceholders(editor.state)).toHaveLength(1)
    expect(editor.view.dom.querySelector('.votion-upload')).not.toBeNull()
    pending[0]!.progress(0.5)
    pending[0]!.resolve({ src: 'https://cdn/photo.png', width: 10, height: 20 })
    await tick()
    expect(getPlaceholders(editor.state)).toHaveLength(0)
    expect(editor.state.doc.child(1).type.name).toBe('image')
    expect(editor.state.doc.child(1).attrs).toMatchObject({ src: 'https://cdn/photo.png', alt: 'photo.png', width: 10, height: 20 })
  })

  it('inserts non-images as file blocks with metadata', async () => {
    const { handler, pending } = deferredHandler()
    const editor = await make(handler)
    getUploader(editor).insertFile(pdf(), editor.state.doc.child(0).nodeSize + 1)
    pending[0]!.resolve({ src: 'https://cdn/doc.pdf' })
    await tick()
    expect(findNodes(editor, 'file')[0]?.node.attrs).toMatchObject({ src: 'https://cdn/doc.pdf', name: 'doc.pdf', size: 4, mimeType: 'application/pdf' })
  })

  it('inserts videos as video blocks', async () => {
    const { handler, pending } = deferredHandler()
    const editor = await createTestEditor({ content: paragraphs('a', ''), upload: { handler } })
    editors.push(editor)
    getUploader(editor).insertFile(new File(['v'], 'clip.mp4', { type: 'video/mp4' }), editor.state.doc.child(0).nodeSize + 1)
    expect(pending[0]!.file.name).toBe('clip.mp4')
    pending[0]!.resolve({ src: 'https://cdn/clip.mp4' })
    await tick()
    expect(findNodes(editor, 'video')[0]?.node.attrs).toMatchObject({ src: 'https://cdn/clip.mp4', name: 'clip.mp4', mimeType: 'video/mp4' })
    expect(editor.view.dom.querySelector('.votion-video video')).not.toBeNull()
  })

  it('applies the video size limit', async () => {
    const onError = vi.fn()
    const editor = await createTestEditor({ content: paragraphs('a'), upload: { handler: deferredHandler().handler, onError, limits: { maxVideoSize: 1 } } })
    editors.push(editor)
    getUploader(editor).insertFile(new File(['vv'], 'clip.mp4', { type: 'video/mp4' }), 2)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video', reason: 'too-large' }))
  })

  it('follows document changes made while uploading', async () => {
    const { handler, pending } = deferredHandler()
    const editor = await make(handler, undefined, paragraphs('a', 'b'))
    placeCursor(editor, 'b')
    getUploader(editor).insertFile(image(), editor.state.selection.from)
    editor.commands.insertContentAt(0, { type: 'paragraph', content: [{ type: 'text', text: 'new first' }] })
    pending[0]!.resolve({ src: 'https://cdn/photo.png' })
    await tick()
    expect(textOf(editor).slice(0, 3)).toEqual(['new first', 'a', 'b'])
    expect(editor.state.doc.child(3).type.name).toBe('image')
  })

  it('falls back to a mapped position when the anchor block is deleted', async () => {
    const { handler, pending } = deferredHandler()
    const editor = await make(handler, undefined, paragraphs('a', 'b', 'c'))
    placeCursor(editor, 'b')
    getUploader(editor).insertFile(image(), editor.state.selection.from)
    const second = editor.state.doc.child(0).nodeSize
    editor.commands.deleteRange({ from: second, to: second + editor.state.doc.child(1).nodeSize })
    pending[0]!.resolve({ src: 'https://cdn/photo.png' })
    await tick()
    expect(findNodes(editor, 'image')).toHaveLength(1)
    expect(editor.getText()).toContain('a')
    expect(editor.getText()).toContain('c')
  })

  it('removes the placeholder and reports failures', async () => {
    const { handler, pending } = deferredHandler()
    const onError = vi.fn()
    const editor = await make(handler, onError)
    getUploader(editor).insertFile(image(), 3)
    pending[0]!.reject(new Error('boom'))
    await tick()
    expect(getPlaceholders(editor.state)).toHaveLength(0)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ reason: 'failed' }))
    expect(findNodes(editor, 'image')).toHaveLength(0)
  })

  it('aborts an upload from the placeholder', async () => {
    const { handler, pending } = deferredHandler()
    const onError = vi.fn()
    const editor = await make(handler, onError)
    getUploader(editor).insertFile(image(), 3)
    ;(editor.view.dom.querySelector('.votion-upload__cancel') as HTMLButtonElement).click()
    await tick()
    expect(pending[0]!.signal.aborted).toBe(true)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ reason: 'aborted' }))
    expect(getPlaceholders(editor.state)).toHaveLength(0)
  })

  it('rejects files over the size limit and unaccepted types', async () => {
    const { handler, pending } = deferredHandler()
    const onError = vi.fn()
    const editor = await make(handler, onError)
    getUploader(editor).insertFile(image('big.png', 50), 3)
    getUploader(editor).insertFile(new File(['x'], 'a.zip', { type: 'application/zip' }), 3)
    expect(pending).toHaveLength(0)
    expect(onError.mock.calls.map(([error]) => error.reason)).toEqual(['too-large', 'not-accepted'])
  })

  it('does not swallow paste without a handler or when text is present', async () => {
    const editor = await make(null)
    const event = { clipboardData: { files: [image()], getData: () => '' }, preventDefault: vi.fn() } as unknown as ClipboardEvent
    const handled = editor.view.someProp('handlePaste', (handler) => handler(editor.view, event, editor.state.selection.content()))
    expect(handled).toBeFalsy()
    const { handler } = deferredHandler()
    const withHandler = await make(handler)
    const officeEvent = { clipboardData: { files: [image()], getData: (type: string) => (type === 'text/html' ? '<p>text</p>' : type === 'text/plain' ? 'text' : '') }, preventDefault: vi.fn() } as unknown as ClipboardEvent
    expect(withHandler.view.someProp('handlePaste', (handlerFunction) => handlerFunction(withHandler.view, officeEvent, withHandler.state.selection.content()))).toBeFalsy()
  })

  it('handles pasted files when a handler exists', async () => {
    const { handler, pending } = deferredHandler()
    const editor = await make(handler)
    const event = { clipboardData: { files: [image()], getData: () => '' }, preventDefault: vi.fn() } as unknown as ClipboardEvent
    expect(editor.view.someProp('handlePaste', (handlerFunction) => handlerFunction(editor.view, event, editor.state.selection.content()))).toBe(true)
    expect(pending).toHaveLength(1)
  })

  it('exposes progress to custom blocks', async () => {
    const { handler, pending } = deferredHandler()
    const editor = await make(handler)
    const task = getUploader(editor).start(pdf(), 'file')
    pending[0]!.progress(0.4)
    expect(task.progress.value).toBe(0.4)
    pending[0]!.resolve({ src: 'x' })
    await expect(task.promise).resolves.toEqual({ src: 'x' })
    expect(task.progress.value).toBe(1)
  })

  it('syncs the uploaded block to collaborators but not the placeholder', async () => {
    const { handler, pending } = deferredHandler()
    const { left, right, disconnect } = await createCollaborativePair({ upload: { handler } })
    editors.push(left, right)
    left.commands.setContent(paragraphs('a', ''))
    await tick()
    getUploader(left).insertFile(image(), left.state.doc.child(0).nodeSize + 1)
    await tick()
    expect(right.view.dom.querySelector('.votion-upload')).toBeNull()
    pending[0]!.resolve({ src: 'https://cdn/photo.png' })
    await tick()
    expect(findNodes(right, 'image')).toHaveLength(1)
    disconnect()
  })
})
