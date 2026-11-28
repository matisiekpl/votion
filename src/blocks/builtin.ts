import type { JSONContent } from '@tiptap/core'
import { defineBlock, type BlockMarkdownHelpers } from './defineBlock'
import CalloutView from './CalloutView.vue'
import FileView from './FileView.vue'
import MediaUploadView from './MediaUploadView.vue'
import UnsupportedView from './UnsupportedView.vue'
import DateView from './DateView.vue'

function quote(markdown: string, firstLinePrefix: string): string {
  const lines = markdown.trimEnd().split('\n')
  return lines.map((line, index) => `> ${index === 0 ? firstLinePrefix : ''}${line}`.trimEnd()).join('\n')
}

export const Callout = defineBlock({
  name: 'callout',
  content: 'blocks',
  attrs: {
    icon: { default: '💡' },
    color: { default: 'gray' },
  },
  component: CalloutView,
  markdown: {
    serialize: (node: JSONContent, helpers: BlockMarkdownHelpers) =>
      quote(helpers.renderChildren(node.content ?? [], '\n\n'), `${node.attrs?.icon ?? ''} `),
  },
})

export const FileBlock = defineBlock({
  name: 'file',
  attrs: {
    src: { default: null, type: 'string' },
    name: { default: '' },
    size: { default: null, type: 'number' },
    mimeType: { default: null, type: 'string' },
  },
  component: FileView,
  renderText: (attributes) => attributes.name ?? '',
  markdown: {
    serialize: (node: JSONContent) => `[${node.attrs?.name ?? ''}](${node.attrs?.src ?? ''})`,
  },
})

export const MediaUpload = defineBlock({
  name: 'mediaUpload',
  attrs: {
    kind: { default: 'file' },
  },
  component: MediaUploadView,
  renderText: () => '',
  markdown: {
    serialize: () => '',
  },
})

export const Unsupported = defineBlock({
  name: 'unsupported',
  attrs: {
    originalType: { default: null, type: 'string' },
    data: { default: null, type: 'json' },
  },
  component: UnsupportedView,
})

export const UnsupportedInline = defineBlock({
  name: 'unsupportedInline',
  kind: 'inline',
  attrs: {
    originalType: { default: null, type: 'string' },
    data: { default: null, type: 'json' },
  },
  component: UnsupportedView,
})

export const DateMention = defineBlock({
  name: 'date',
  kind: 'inline',
  attrs: {
    date: { default: null, type: 'string' },
    time: { default: null, type: 'string' },
  },
  component: DateView,
  renderText: (attributes) => `@${attributes.date ?? ''}${attributes.time ? ` ${attributes.time}` : ''}`,
})

export const builtinBlocks = [Callout, FileBlock, MediaUpload, DateMention, Unsupported, UnsupportedInline]
