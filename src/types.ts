import type { AnyExtension, Editor, JSONContent, Range } from '@tiptap/core'
import type { EditorProps } from '@tiptap/pm/view'
import type { Component, Ref } from 'vue'
import type * as Y from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import type { ColorToken } from './colors'
import type { Labels } from './i18n'

export type { JSONContent, Editor, Range }

export type Theme = 'auto' | 'light' | 'dark' | 'system'

export type FocusPosition = 'start' | 'end' | 'all' | number | boolean | null

export type ChangeOrigin = 'local' | 'remote'

export interface CommandContext {
  editor: Editor
  range?: Range
}

export interface CommandItem {
  id: string
  title: string
  description?: string
  icon?: Component
  keywords?: string[]
  group?: string
  shortcut?: string
  badge?: string
  tag?: string
  turnInto?: boolean
  isActive?: (editor: Editor) => boolean
  visible?: (editor: Editor) => boolean
  disabled?: (editor: Editor) => boolean
  command: (context: CommandContext) => void
}

export type CommandItems = CommandItem[] | ((defaults: CommandItem[]) => CommandItem[])

export type PlaceholderOption =
  | string
  | Partial<Record<'heading' | 'paragraph' | 'title', string>>
  | ((context: { node: { type: { name: string }; attrs: Record<string, unknown> }; isTitle: boolean }) => string)

export type UploadKind = 'image' | 'video' | 'file'

export interface UploadOptions {
  kind: UploadKind
  onProgress: (fraction: number) => void
  signal: AbortSignal
}

export interface UploadResult {
  src: string
  name?: string
  size?: number
  mimeType?: string
  width?: number
  height?: number
}

export type UploadHandler = (file: File, options: UploadOptions) => Promise<UploadResult>

export type MediaResolver = (src: string) => string | Promise<string>

export interface UploadLimits {
  maxImageSize?: number
  maxVideoSize?: number
  maxFileSize?: number
  acceptImage?: string[]
  acceptVideo?: string[]
  acceptFile?: string[]
}

export type UploadErrorReason = 'too-large' | 'not-accepted' | 'failed' | 'aborted'

export interface UploadError {
  file: File
  kind: UploadKind
  reason: UploadErrorReason
  error?: unknown
}

export interface CollaborationUser {
  name: string
  color: string
  kind?: string
  [key: string]: unknown
}

export interface CollaborationOptions {
  document: Y.Doc
  field?: string
  awareness?: Awareness
  user?: CollaborationUser
  synced?: Ref<boolean> | boolean
  renderCaretLabel?: (user: CollaborationUser) => HTMLElement
}

export interface LinkClickEvent {
  href: string
  event: MouseEvent
  preventDefault: () => void
}

export interface SelectionPayload {
  from: number
  to: number
  empty: boolean
}

export interface TransactionPayload {
  origin: ChangeOrigin
  docChanged: boolean
}

export interface HistoryState {
  canUndo: boolean
  canRedo: boolean
}

export interface VotionProps {
  modelValue?: JSONContent | null
  editable?: boolean
  autofocus?: FocusPosition
  placeholder?: PlaceholderOption
  withTitle?: boolean
  theme?: Theme
  locale?: 'en' | 'pl'
  labels?: Partial<Labels>
  blocks?: import('./blocks/defineBlock').VotionBlock[]
  extensions?: AnyExtension[]
  editorProps?: EditorProps
  slashMenu?: boolean
  slashCommands?: CommandItems
  dateMentions?: boolean
  bubbleMenu?: boolean
  blockHandle?: boolean
  lockedNodes?: string[]
  textColors?: ColorToken[]
  highlightColors?: ColorToken[]
  upload?: UploadHandler
  uploadLimits?: UploadLimits
  resolveMedia?: MediaResolver
  collaboration?: CollaborationOptions
  transformPastedHTML?: (html: string) => string
  onLinkClick?: (event: LinkClickEvent) => void
  teleportTo?: string | HTMLElement
  zIndex?: number
}

export interface InlineAllow {
  text?: boolean
  mentionGroups?: string[]
  dates?: boolean
}

export interface VotionInlineProps {
  modelValue?: JSONContent | null
  editable?: boolean
  autofocus?: FocusPosition
  placeholder?: string
  allow?: InlineAllow
  dateMentions?: boolean
  blocks?: import('./blocks/defineBlock').VotionBlock[]
  theme?: Theme
  locale?: 'en' | 'pl'
  labels?: Partial<Labels>
  extensions?: AnyExtension[]
  bubbleMenu?: boolean
  textColors?: ColorToken[]
  highlightColors?: ColorToken[]
  onLinkClick?: (event: LinkClickEvent) => void
  teleportTo?: string | HTMLElement
  zIndex?: number
}

export interface VotionExpose {
  editor: Editor | null
  focus: (position?: FocusPosition) => void
  blur: () => void
  getJSON: () => JSONContent
  getHTML: () => string
  getMarkdown: () => string
  getText: () => string
  setContent: (content: JSONContent | string, options?: { format?: 'json' | 'html' | 'markdown' }) => void
  clear: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}
