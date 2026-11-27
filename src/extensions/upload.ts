import { Extension, type Editor, type JSONContent } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { ref, type Ref } from 'vue'
import type { UploadError, UploadHandler, UploadKind, UploadLimits, UploadResult } from '../types'
import type { Labels } from '../i18n'

export interface UploadTask {
  progress: Ref<number>
  promise: Promise<UploadResult>
  abort: () => void
}

interface Placeholder {
  id: string
  position: number
  file: File
  kind: UploadKind
  element: HTMLElement
}

type PlaceholderAction = { add: Placeholder } | { remove: string }

export interface UploadOptions {
  handler: UploadHandler | null
  limits: UploadLimits
  labels: Labels
  onError: (error: UploadError) => void
}

const uploadKey = new PluginKey<Placeholder[]>('votionUpload')

const defaultLimits: Required<UploadLimits> = {
  maxImageSize: 20 * 1024 * 1024,
  maxVideoSize: 500 * 1024 * 1024,
  maxFileSize: 100 * 1024 * 1024,
  acceptImage: ['image/*'],
  acceptVideo: ['video/*'],
  acceptFile: ['*/*'],
}

function matchesMimeType(mimeType: string, patterns: string[]): boolean {
  return patterns.some((pattern) => {
    if (pattern === '*/*' || pattern === '*') {
      return true
    }
    if (pattern.endsWith('/*')) {
      return mimeType.startsWith(pattern.slice(0, -1))
    }
    return mimeType === pattern
  })
}

let placeholderCounter = 0

export class Uploader {
  constructor(
    private editor: Editor,
    private options: UploadOptions,
  ) {}

  get enabled(): boolean {
    return this.options.handler !== null
  }

  configure(options: Partial<UploadOptions>) {
    Object.assign(this.options, options)
  }

  resolveKind(file: File): UploadKind {
    const limits = { ...defaultLimits, ...this.options.limits }
    if (file.type.startsWith('image/') && matchesMimeType(file.type, limits.acceptImage)) {
      return 'image'
    }
    if (file.type.startsWith('video/') && matchesMimeType(file.type, limits.acceptVideo)) {
      return 'video'
    }
    return 'file'
  }

  validate(file: File, kind: UploadKind): UploadError | null {
    const limits = { ...defaultLimits, ...this.options.limits }
    const accepted = { image: limits.acceptImage, video: limits.acceptVideo, file: limits.acceptFile }[kind]
    if (!matchesMimeType(file.type || 'application/octet-stream', accepted)) {
      return { file, kind, reason: 'not-accepted' }
    }
    const maximum = { image: limits.maxImageSize, video: limits.maxVideoSize, file: limits.maxFileSize }[kind]
    if (file.size > maximum) {
      return { file, kind, reason: 'too-large' }
    }
    return null
  }

  start(file: File, kind: UploadKind): UploadTask {
    const progress = ref(0)
    const controller = new AbortController()
    const handler = this.options.handler
    const invalid = this.validate(file, kind)
    const promise = (async () => {
      if (!handler) {
        throw new Error('votion: no upload handler configured')
      }
      if (invalid) {
        this.options.onError(invalid)
        throw new Error(`votion: upload rejected (${invalid.reason})`)
      }
      try {
        const result = await handler(file, {
          kind,
          signal: controller.signal,
          onProgress: (fraction) => {
            progress.value = Math.min(1, Math.max(0, fraction))
          },
        })
        progress.value = 1
        return result
      } catch (error) {
        this.options.onError({ file, kind, reason: controller.signal.aborted ? 'aborted' : 'failed', error })
        throw error
      }
    })()
    promise.catch(() => undefined)
    return { progress, promise, abort: () => controller.abort() }
  }

  insertFiles(files: File[], position: number) {
    for (const file of files) {
      this.insertFile(file, position)
    }
  }

  insertFile(file: File, position: number) {
    const kind = this.resolveKind(file)
    const invalid = this.validate(file, kind)
    if (invalid) {
      this.options.onError(invalid)
      return
    }
    const id = `upload-${++placeholderCounter}`
    const task = this.start(file, kind)
    const element = this.createPlaceholderElement(file, kind, task)
    this.dispatchPlaceholder({ add: { id, position, file, kind, element } })
    task.promise
      .then((result) => this.finish(id, kind, file, result))
      .catch(() => this.dispatchPlaceholder({ remove: id }))
      .finally(() => {
        const preview = element.querySelector('img')
        if (preview) {
          URL.revokeObjectURL(preview.src)
        }
      })
  }

  createContent(kind: UploadKind, result: UploadResult, file?: File): JSONContent {
    const name = result.name ?? file?.name ?? result.src.split(/[?#]/)[0]!.split('/').pop() ?? ''
    const mimeType = result.mimeType ?? (file ? file.type || 'application/octet-stream' : null)
    if (kind === 'image') {
      return { type: 'image', attrs: { src: result.src, alt: name, width: result.width ?? null, height: result.height ?? null } }
    }
    if (kind === 'video') {
      return { type: 'video', attrs: { src: result.src, name, mimeType } }
    }
    return { type: 'file', attrs: { src: result.src, name, size: result.size ?? file?.size ?? null, mimeType } }
  }

  private dispatchPlaceholder(action: PlaceholderAction) {
    if (this.editor.isDestroyed) {
      return
    }
    const transaction = this.editor.state.tr.setMeta(uploadKey, action).setMeta('addToHistory', false)
    this.editor.view.dispatch(transaction)
  }

  private finish(id: string, kind: UploadKind, file: File, result: UploadResult) {
    if (this.editor.isDestroyed) {
      return
    }
    const placeholder = findPlaceholder(this.editor.state, id)
    const position = Math.min(placeholder?.position ?? this.editor.state.doc.content.size, this.editor.state.doc.content.size)
    const content = this.createContent(kind, result, file)
    const { state } = this.editor
    const resolved = state.doc.resolve(position)
    const parent = resolved.parent
    let range: { from: number; to: number } | number = position
    if (resolved.depth > 0 && parent.isTextblock) {
      if (parent.content.size === 0) {
        range = { from: resolved.before(), to: resolved.after() }
      } else if (resolved.parentOffset === parent.content.size) {
        range = resolved.after()
      } else if (resolved.parentOffset === 0) {
        range = resolved.before()
      }
    }
    this.editor
      .chain()
      .command(({ tr }) => {
        tr.setMeta(uploadKey, { remove: id })
        return true
      })
      .insertContentAt(range, content, { updateSelection: false })
      .run()
  }

  private createPlaceholderElement(file: File, kind: UploadKind, task: UploadTask): HTMLElement {
    const element = document.createElement('div')
    element.className = `votion-upload votion-upload--${kind}`
    element.setAttribute('contenteditable', 'false')
    if (kind === 'image' && typeof URL.createObjectURL === 'function') {
      const preview = document.createElement('img')
      preview.src = URL.createObjectURL(file)
      preview.alt = ''
      element.appendChild(preview)
    }
    const label = document.createElement('span')
    label.className = 'votion-upload__label'
    label.textContent = `${this.options.labels.uploading} ${file.name}`
    element.appendChild(label)
    const bar = document.createElement('span')
    bar.className = 'votion-upload__bar'
    const fill = document.createElement('span')
    fill.className = 'votion-upload__fill'
    bar.appendChild(fill)
    element.appendChild(bar)
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.className = 'votion-upload__cancel'
    cancel.textContent = this.options.labels.cancel
    cancel.addEventListener('mousedown', (event) => event.preventDefault())
    cancel.addEventListener('click', () => task.abort())
    element.appendChild(cancel)
    const update = () => {
      fill.style.width = `${Math.round(task.progress.value * 100)}%`
    }
    const interval = setInterval(update, 100)
    task.promise.finally(() => clearInterval(interval)).catch(() => undefined)
    return element
  }
}

export function findPlaceholder(state: EditorState, id: string): Placeholder | undefined {
  return uploadKey.getState(state)?.find((placeholder) => placeholder.id === id)
}

export function getPlaceholders(state: EditorState): Placeholder[] {
  return uploadKey.getState(state) ?? []
}

export function getUploader(editor: Editor): Uploader {
  const storage = (editor.storage as unknown as { votionUpload?: { uploader: Uploader | null } }).votionUpload
  if (!storage?.uploader) {
    throw new Error('votion: upload extension is not registered')
  }
  return storage.uploader
}

function collectFiles(list: FileList | null | undefined): File[] {
  return list ? Array.from(list) : []
}

function hasText(data: DataTransfer | null): boolean {
  if (!data) {
    return false
  }
  return data.getData('text/html').trim().length > 0 || data.getData('text/plain').trim().length > 0
}

export const Upload = Extension.create<UploadOptions, { uploader: Uploader | null }>({
  name: 'votionUpload',

  addOptions() {
    return {
      handler: null,
      limits: {},
      labels: {} as Labels,
      onError: () => undefined,
    }
  },

  addStorage() {
    return { uploader: null }
  },

  onCreate() {
    this.storage.uploader = new Uploader(this.editor, { ...this.options })
  },

  addProseMirrorPlugins() {
    const storage = this.storage
    const uploader = () => storage.uploader
    return [
      new Plugin<Placeholder[]>({
        key: uploadKey,
        state: {
          init: () => [],
          apply: (transaction, placeholders) => {
            let next = placeholders.map((placeholder) => ({
              ...placeholder,
              position: transaction.mapping.map(placeholder.position),
            }))
            const action = transaction.getMeta(uploadKey) as PlaceholderAction | undefined
            if (action && 'add' in action) {
              next = [...next, action.add]
            }
            if (action && 'remove' in action) {
              next = next.filter((placeholder) => placeholder.id !== action.remove)
            }
            return next
          },
        },
        props: {
          decorations(state) {
            const placeholders = uploadKey.getState(state) ?? []
            if (placeholders.length === 0) {
              return DecorationSet.empty
            }
            return DecorationSet.create(
              state.doc,
              placeholders.map((placeholder) =>
                Decoration.widget(Math.min(placeholder.position, state.doc.content.size), placeholder.element, {
                  key: placeholder.id,
                  side: -1,
                }),
              ),
            )
          },
          handlePaste(view: EditorView, event: ClipboardEvent) {
            const instance = uploader()
            const files = collectFiles(event.clipboardData?.files)
            if (!instance?.enabled || files.length === 0 || hasText(event.clipboardData)) {
              return false
            }
            event.preventDefault()
            instance.insertFiles(files, view.state.selection.from)
            return true
          },
          handleDrop(view: EditorView, event: DragEvent, _slice, moved) {
            const instance = uploader()
            const files = collectFiles(event.dataTransfer?.files)
            if (moved || !instance?.enabled || files.length === 0) {
              return false
            }
            const coordinates = view.posAtCoords({ left: event.clientX, top: event.clientY })
            event.preventDefault()
            instance.insertFiles(files, coordinates?.pos ?? view.state.selection.from)
            return true
          },
        },
      }),
    ]
  },
})
