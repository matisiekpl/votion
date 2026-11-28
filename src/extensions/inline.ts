import { Extension, type Editor } from '@tiptap/core'
import { Fragment, Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import type { InlineAllow } from '../types'

export interface InlineFieldOptions {
  allow: () => InlineAllow
  onSubmit: () => void
}

export function getInlineAllow(editor: Editor): InlineAllow | null {
  const extension = editor.extensionManager.extensions.find((item) => item.name === 'votionInline')
  return extension ? (extension.options as InlineFieldOptions).allow() : null
}

export function allowsMentionGroup(editor: Editor, group: string | undefined): boolean {
  const groups = getInlineAllow(editor)?.mentionGroups
  return !groups || (group !== undefined && groups.includes(group))
}

function removeLooseText(editor: Editor) {
  if (getInlineAllow(editor)?.text !== false) {
    return
  }
  const ranges: { from: number; to: number }[] = []
  editor.state.doc.descendants((node, position) => {
    if (node.isText && node.text?.trim()) {
      ranges.push({ from: position, to: position + node.nodeSize })
    }
  })
  if (ranges.length === 0) {
    return
  }
  const transaction = editor.state.tr
  for (const range of ranges.reverse()) {
    transaction.delete(range.from, range.to)
  }
  editor.view.dispatch(transaction)
}

export const InlineField = Extension.create<InlineFieldOptions>({
  name: 'votionInline',
  priority: 50,

  addOptions() {
    return {
      allow: () => ({}),
      onSubmit: () => undefined,
    }
  },

  onBlur() {
    removeLooseText(this.editor)
  },

  addKeyboardShortcuts() {
    const submit = () => {
      removeLooseText(this.editor)
      this.options.onSubmit()
      this.editor.commands.blur()
      return true
    }
    return {
      Enter: submit,
      'Shift-Enter': submit,
      'Mod-Enter': submit,
    }
  },

  addProseMirrorPlugins() {
    const schema = this.editor.schema
    return [
      new Plugin({
        props: {
          transformPastedText: (text) => text.replace(/\s*[\r\n]+\s*/g, ' '),
          transformPasted: (slice) => {
            const nodes: ProseMirrorNode[] = []
            slice.content.descendants((node) => {
              if (!node.isTextblock) {
                return true
              }
              if (nodes.length > 0 && node.content.size > 0) {
                nodes.push(schema.text(' '))
              }
              node.content.forEach((child) => nodes.push(child))
              return false
            })
            return nodes.length > 0 ? new Slice(Fragment.from(nodes), 0, 0) : slice
          },
        },
      }),
    ]
  },
})
