import { Node, mergeAttributes, type Editor, type JSONContent, type Range } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import type { Component } from 'vue'
import { createBlockView } from './BlockView'

export type BlockKind = 'block' | 'inline'

export type BlockContent = 'none' | 'inline' | 'blocks'

export type BlockPlacement = 'flow' | 'pinned-end' | 'pinned-start'

export type BlockSticky = false | 'top' | 'bottom'

export type BlockAttributeType = 'string' | 'number' | 'boolean' | 'json'

export interface BlockAttribute {
  default: unknown
  type?: BlockAttributeType
}

export interface BlockInsertContext {
  editor: Editor
  range: Range
  insert: (attributes?: Record<string, unknown>) => void
}

export type LocalizedText = string | Partial<Record<string, string>>

export function localize(text: LocalizedText | undefined, locale: string): string | undefined {
  if (text === undefined || typeof text === 'string') {
    return text
  }
  return text[locale] ?? text.en ?? Object.values(text)[0]
}

export interface BlockSlashOptions {
  title: LocalizedText
  description?: LocalizedText
  icon?: Component
  keywords?: string[]
  group?: string
  onInsert?: (context: BlockInsertContext) => void
}

export interface BlockMenuContext {
  editor: Editor
  node: import('@tiptap/pm/model').Node
  pos: number
}

export interface BlockMenuAction {
  id: string
  label: LocalizedText
  icon?: Component
  run: (context: BlockMenuContext) => void
}

export interface BlockMarkdownHelpers {
  renderChildren: (nodes: JSONContent | JSONContent[], separator?: string) => string
}

export interface BlockDefinition {
  name: string
  kind?: BlockKind
  content?: BlockContent
  attrs?: Record<string, BlockAttribute>
  component?: Component
  placement?: BlockPlacement
  pinnedNeighbour?: boolean
  sticky?: BlockSticky
  locked?: boolean
  draggable?: boolean
  selectable?: boolean
  stopEvent?: (event: Event) => boolean
  slash?: BlockSlashOptions
  menu?: BlockMenuAction[]
  renderText?: (attributes: Record<string, any>) => string
  markdown?: {
    serialize?: (node: JSONContent, helpers: BlockMarkdownHelpers) => string
  }
  html?: {
    tag?: string
  }
}

export interface ResolvedBlockDefinition extends BlockDefinition {
  kind: BlockKind
  content: BlockContent
  attrs: Record<string, BlockAttribute>
  placement: BlockPlacement
  pinnedNeighbour: boolean
  sticky: BlockSticky
  locked: boolean
  draggable: boolean
  selectable: boolean
}

export interface VotionBlock {
  name: string
  definition: ResolvedBlockDefinition
  extension: Node
}

const blockNamePattern = /^[a-z][a-zA-Z0-9]*$/

function attributeType(attribute: BlockAttribute): BlockAttributeType {
  if (attribute.type) {
    return attribute.type
  }
  const kind = typeof attribute.default
  return kind === 'string' || kind === 'number' || kind === 'boolean' ? kind : 'json'
}

export function encodeAttribute(value: unknown, type: BlockAttributeType): string | null {
  if (value === null || value === undefined) {
    return null
  }
  return type === 'json' ? JSON.stringify(value) : String(value)
}

export function decodeAttribute(raw: string | null, attribute: BlockAttribute): unknown {
  if (raw === null) {
    return attribute.default
  }
  const type = attributeType(attribute)
  if (type === 'string') {
    return raw
  }
  if (type === 'number') {
    const value = Number(raw)
    return Number.isNaN(value) ? attribute.default : value
  }
  if (type === 'boolean') {
    return raw === 'true'
  }
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

function toDataAttribute(name: string): string {
  return `data-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
}

function resolveDefinition(definition: BlockDefinition): ResolvedBlockDefinition {
  const kind = definition.kind ?? 'block'
  const content = definition.content ?? 'none'
  const locked = definition.locked ?? false
  if (kind === 'inline' && content === 'blocks') {
    throw new Error(`votion: inline block "${definition.name}" cannot contain blocks`)
  }
  return {
    ...definition,
    kind,
    content,
    attrs: definition.attrs ?? {},
    placement: kind === 'inline' ? 'flow' : (definition.placement ?? 'flow'),
    pinnedNeighbour: definition.pinnedNeighbour ?? false,
    sticky: kind === 'inline' ? false : (definition.sticky ?? false),
    locked,
    draggable: !locked && (definition.draggable ?? kind === 'block'),
    selectable: definition.selectable ?? true,
  }
}

function contentExpression(content: BlockContent): string | undefined {
  if (content === 'inline') {
    return 'inline*'
  }
  if (content === 'blocks') {
    return 'block+'
  }
  return undefined
}

export function defineBlock(input: BlockDefinition): VotionBlock {
  if (!blockNamePattern.test(input.name)) {
    throw new Error(`votion: block name "${input.name}" must be camelCase and start with a letter`)
  }
  const definition = resolveDefinition(input)
  const tag = definition.html?.tag ?? (definition.kind === 'inline' ? 'span' : 'div')
  const isAtom = definition.content === 'none'

  const extension = Node.create({
    name: definition.name,
    group: definition.kind === 'inline' ? 'inline' : 'block',
    inline: definition.kind === 'inline',
    content: contentExpression(definition.content),
    atom: isAtom,
    selectable: definition.selectable,
    draggable: isAtom && definition.draggable,
    isolating: definition.content === 'blocks',
    defining: definition.content !== 'none',

    addStorage() {
      return { definition }
    },

    addAttributes() {
      return Object.fromEntries(
        Object.entries(definition.attrs).map(([name, attribute]) => [
          name,
          {
            default: attribute.default,
            parseHTML: (element: HTMLElement) =>
              decodeAttribute(element.getAttribute(toDataAttribute(name)), attribute),
            renderHTML: (attributes: Record<string, unknown>) => {
              const encoded = encodeAttribute(attributes[name], attributeType(attribute))
              return encoded === null ? {} : { [toDataAttribute(name)]: encoded }
            },
          },
        ]),
      )
    },

    parseHTML() {
      return [{ tag: `${tag}[data-block="${definition.name}"]`, priority: 100 }]
    },

    renderHTML({ HTMLAttributes }) {
      const attributes = mergeAttributes({ 'data-block': definition.name }, HTMLAttributes)
      return isAtom ? [tag, attributes] : [tag, attributes, 0]
    },

    renderText: definition.renderText ? ({ node }) => definition.renderText!(node.attrs) : isAtom ? () => '' : undefined,

    renderMarkdown(node: JSONContent, helpers: BlockMarkdownHelpers) {
      if (definition.markdown?.serialize) {
        return definition.markdown.serialize(node, helpers)
      }
      if (!isAtom) {
        return helpers.renderChildren(node.content ?? [])
      }
      return definition.renderText ? definition.renderText(node.attrs ?? {}) : ''
    },

    addNodeView() {
      if (!definition.component) {
        return null
      }
      return VueNodeViewRenderer(createBlockView(definition), {
        stopEvent: definition.stopEvent ? ({ event }) => definition.stopEvent!(event) : isAtom ? () => true : undefined,
      })
    },
  })

  return { name: definition.name, definition, extension }
}

export function getBlockDefinition(editor: Editor, name: string): ResolvedBlockDefinition | undefined {
  const storage = (editor.storage as unknown as Record<string, { definition?: ResolvedBlockDefinition }>)[name]
  return storage?.definition
}
