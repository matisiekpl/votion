import { Extension, type AnyExtension, type JSONContent } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import StarterKit from '@tiptap/starter-kit'
import Paragraph from '@tiptap/extension-paragraph'
import { Focus, Placeholder } from '@tiptap/extensions'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import Image from '@tiptap/extension-image'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import { Markdown } from '@tiptap/markdown'
import type { Labels } from '../i18n'
import type { CollaborationOptions, CollaborationUser, CommandItem, LinkClickEvent, PlaceholderOption, UploadError, UploadHandler, UploadLimits } from '../types'
import type { VotionBlock } from '../blocks/defineBlock'
import { builtinBlocks } from '../blocks/builtin'
import { Highlight, TextColor, VotionLink } from './marks'
import { VotionYoutube } from './youtube'
import { Video } from './video'
import { QuoteShortcut, TaskShortcut } from './taskShortcut'
import { BlockSelection } from './blockSelection'
import { Origin } from './origin'
import { Behavior, LockedDelete } from './behavior'
import { BlockMove } from './blockMove'
import { Upload } from './upload'
import { Ui } from './ui'
import { Slash } from './slash'
import { LinkClick } from './linkClick'
import { UniqueIds } from './ids'
import { HistoryBoundary } from './historyBoundary'
import { AtomPosition } from './atomPosition'
import { HeaderSlot } from './header'
import { dateMentionExtensions } from './mention'
import type { DateMentionsOptions } from './dates'
import { createProviderShim } from '../collaboration/provider'

export const historyGroupDelay = 500

export interface CreateExtensionsOptions {
  labels: Labels
  blocks?: VotionBlock[]
  withTitle?: boolean
  placeholder?: PlaceholderOption
  lockedNodes?: string[]
  collaboration?: CollaborationOptions
  upload?: {
    handler?: UploadHandler | null
    limits?: UploadLimits
    onError?: (error: UploadError) => void
  }
  slash?: {
    items: () => CommandItem[]
    enabled?: () => boolean
    container?: () => string | HTMLElement
    zIndex?: () => number
  }
  onLinkClick?: () => ((event: LinkClickEvent) => void) | undefined
  header?: HTMLElement | null
  dates?: DateMentionsOptions
  extensions?: AnyExtension[]
}

const coreBlockTypes = [
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'taskList',
  'taskItem',
  'codeBlock',
  'horizontalRule',
  'image',
  'youtube',
  'video',
  'details',
]

export function defaultCaretLabel(user: CollaborationUser): HTMLElement {
  const caret = document.createElement('span')
  caret.className = 'votion-caret'
  caret.style.setProperty('--votion-caret-color', user.color)
  const label = document.createElement('span')
  label.className = 'votion-caret__label'
  label.textContent = user.kind ? `${user.name} · ${user.kind}` : user.name
  caret.appendChild(label)
  return caret
}

function placeholderText(option: PlaceholderOption | undefined, labels: Labels, withTitle: boolean) {
  return ({ node, pos }: { node: { type: { name: string }; attrs: Record<string, unknown> }; pos: number }) => {
    const isTitle = withTitle && pos === 0 && node.type.name === 'heading'
    if (typeof option === 'function') {
      return option({ node, isTitle })
    }
    if (typeof option === 'string' && !isTitle && node.type.name === 'paragraph') {
      return option
    }
    const overrides = typeof option === 'object' && option ? option : {}
    if (isTitle) {
      return overrides.title ?? labels.placeholderTitle
    }
    if (node.type.name === 'heading') {
      return overrides.heading ?? labels.placeholderHeading
    }
    if (node.type.name === 'detailsSummary') {
      return labels.placeholderToggle
    }
    return overrides.paragraph ?? labels.placeholderParagraph
  }
}

export function createExtensions(options: CreateExtensionsOptions): AnyExtension[] {
  const labels = options.labels
  const withTitle = options.withTitle ?? false
  const blocks = [...builtinBlocks, ...(options.blocks ?? [])]
  const definitions = blocks.map((block) => block.definition)
  const hasPinnedEnd = definitions.some((definition) => definition.placement === 'pinned-end')
  const collaboration = options.collaboration

  const extensions: AnyExtension[] = [
    StarterKit.configure({
      document: withTitle ? false : undefined,
      link: false,
      paragraph: false,
      undoRedo: collaboration ? false : { newGroupDelay: historyGroupDelay },
      trailingNode: false,
      dropcursor: { class: 'votion-dropcursor', width: 3, color: false },
      heading: { levels: [1, 2, 3, 4, 5, 6] },
    }),
    ...(withTitle ? [Document.extend({ content: 'heading block*' })] : []),
    Paragraph.extend({
      renderMarkdown: (node: JSONContent, helpers: { renderChildren: (nodes: JSONContent[]) => string }) => helpers.renderChildren(node.content ?? []),
    }),
    VotionLink,
    TextColor,
    Highlight,
    TaskList,
    TaskItem.configure({ nested: true }),
    TaskShortcut,
    QuoteShortcut,
    BlockSelection,
    Details.extend({
      renderMarkdown: (node: JSONContent, helpers: { renderChildren: (nodes: JSONContent[], separator?: string) => string }) => {
        const [summary, content] = node.content ?? []
        const title = helpers.renderChildren(summary?.content ?? [])
        const body = helpers.renderChildren(content?.content ?? [], '\n\n').trim()
        return `<details>\n<summary>${title}</summary>\n\n${body}\n\n</details>`
      },
    }).configure({ persist: false, HTMLAttributes: { class: 'votion-toggle' } }),
    DetailsSummary,
    DetailsContent,
    Image.configure({
      inline: false,
      allowBase64: false,
      resize: { enabled: true, directions: ['left', 'right', 'bottom-left', 'bottom-right'], minWidth: 80, minHeight: 40, alwaysPreserveAspectRatio: true },
    }),
    VotionYoutube,
    Video,
    ...blocks.map((block) => block.extension),
    UniqueIds.configure({
      types: [...coreBlockTypes, ...definitions.filter((definition) => definition.kind === 'block').map((definition) => definition.name)],
    }),
    Placeholder.configure({
      includeChildren: true,
      showOnlyCurrent: false,
      placeholder: placeholderText(options.placeholder, labels, withTitle) as never,
    }),
    Focus.configure({ className: 'votion-focused', mode: 'deepest' }),
    Markdown,
    Origin,
    HistoryBoundary,
    AtomPosition,
    HeaderSlot.configure({ element: options.header ?? null, afterTitle: withTitle }),
    Behavior.configure({ blocks: definitions, lockedNodes: options.lockedNodes ?? [], withTitle, trailingParagraph: !hasPinnedEnd }),
    LockedDelete,
    BlockMove,
    Upload.configure({
      handler: options.upload?.handler ?? null,
      limits: options.upload?.limits ?? {},
      labels,
      onError: options.upload?.onError ?? (() => undefined),
    }),
    Ui,
    Slash.configure({
      items: options.slash?.items ?? (() => []),
      enabled: options.slash?.enabled ?? (() => true),
      container: options.slash?.container ?? (() => 'body'),
      zIndex: options.slash?.zIndex ?? (() => 1000),
      withTitle,
      placeholder: labels.slashPlaceholder,
    }),
    LinkClick.configure({ onLinkClick: options.onLinkClick ?? (() => undefined) }),
  ]

  if (collaboration) {
    const provider = createProviderShim(collaboration.awareness, collaboration.synced)
    extensions.push(
      Collaboration.configure({ document: collaboration.document, field: collaboration.field ?? 'default', provider }),
      Extension.create({ name: 'votionProvider', onDestroy: () => provider.destroy() }),
    )
    if (collaboration.awareness) {
      extensions.push(
        CollaborationCaret.configure({
          provider,
          user: collaboration.user ?? { name: 'Anonymous', color: '#2383e2' },
          render: (user) => (collaboration.renderCaretLabel ?? defaultCaretLabel)(user as CollaborationUser),
        }),
      )
    }
  }

  const custom = [...(options.extensions ?? []), ...(options.dates ? dateMentionExtensions(options.extensions ?? [], options.dates) : [])]
  const customNames = new Set(custom.map((extension) => extension.name))
  return [...extensions.filter((extension) => !customNames.has(extension.name)), ...custom]
}
