import type { JSONContent } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'

const unsupportedTypes = new Set(['unsupported', 'unsupportedInline'])

function wrapUnknown(node: JSONContent, inline: boolean): JSONContent {
  return {
    type: inline ? 'unsupportedInline' : 'unsupported',
    attrs: { originalType: node.type ?? null, data: node },
  }
}

function hasUnknownMark(node: JSONContent, schema: Schema): boolean {
  return (node.marks ?? []).some((mark) => !schema.marks[mark.type])
}

function sanitizeNode(node: JSONContent, schema: Schema, inline: boolean): JSONContent {
  const type = node.type ? schema.nodes[node.type] : undefined
  if (!type) {
    return wrapUnknown(node, inline)
  }
  if (node.type === 'text') {
    return hasUnknownMark(node, schema) ? wrapUnknown(node, true) : node
  }
  if (!node.content) {
    return node
  }
  const childrenInline = type.inlineContent
  return {
    ...node,
    content: node.content.map((child) => sanitizeNode(child, schema, childrenInline)),
  }
}

export function sanitizeContent(content: JSONContent, schema: Schema): JSONContent {
  return sanitizeNode(content, schema, false)
}

export function restoreContent(content: JSONContent): JSONContent {
  if (content.type && unsupportedTypes.has(content.type)) {
    const data = content.attrs?.data as JSONContent | null | undefined
    return data ?? content
  }
  if (!content.content) {
    return content
  }
  return { ...content, content: content.content.map(restoreContent) }
}

export function containsUnsupported(content: JSONContent): boolean {
  if (content.type && unsupportedTypes.has(content.type)) {
    return true
  }
  return (content.content ?? []).some(containsUnsupported)
}
