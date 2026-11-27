import { Extension, type Editor, type Range } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import type { Component } from 'vue'
import { createSuggestionRenderer } from '../floating/suggestion'
import MentionList from '../components/MentionList.vue'

export interface MentionItem {
  id: string
  label: string
  description?: string
  detail?: string
  avatar?: string
  group?: string
  icon?: Component
  [key: string]: unknown
}

export interface MentionInsertContext<Item> {
  editor: Editor
  range: Range
  item: Item
}

export interface MentionOptions<Item extends MentionItem = MentionItem> {
  name: string
  char: string
  allowSpaces?: boolean
  debounce?: number
  items: (query: string, signal: AbortSignal) => Item[] | Promise<Item[]>
  component?: Component
  node?: string
  attributes?: (item: Item) => Record<string, unknown>
  insert?: (context: MentionInsertContext<Item>) => void
  onSelect?: (item: Item) => void
  container?: string | HTMLElement
  zIndex?: number
  placeholder?: string
}

export function createMention<Item extends MentionItem = MentionItem>(options: MentionOptions<Item>) {
  const pluginKey = new PluginKey(`votionMention_${options.name}`)

  const defaultInsert = ({ editor, range, item }: MentionInsertContext<Item>) => {
    if (!options.node) {
      editor.chain().focus().insertContentAt(range, `${item.label} `).run()
      return
    }
    editor
      .chain()
      .focus()
      .insertContentAt(range, [
        { type: options.node, attrs: options.attributes ? options.attributes(item) : { id: item.id, label: item.label } },
        { type: 'text', text: ' ' },
      ])
      .run()
  }

  return Extension.create({
    name: `votionMention_${options.name}`,

    addProseMirrorPlugins() {
      return [
        Suggestion<Item, Item>({
          editor: this.editor,
          pluginKey,
          char: options.char,
          allowSpaces: options.allowSpaces ?? false,
          decorationClass: 'votion-mention-query',
          decorationContent: options.placeholder ?? '',
          debounce: options.debounce,
          container: options.container ?? 'body',
          placement: 'bottom-start',
          offset: { mainAxis: 6 },
          dismissOnOutsideClick: true,
          items: ({ query, signal }) => options.items(query, signal),
          allow: ({ editor, state, range }) => editor.isEditable && !state.doc.resolve(range.from).parent.type.spec.code,
          command: ({ editor, range, props }) => {
            ;(options.insert ?? defaultInsert)({ editor, range, item: props })
            options.onSelect?.(props)
          },
          render: createSuggestionRenderer<Item>(options.component ?? MentionList, pluginKey, {
            zIndex: () => options.zIndex ?? 1000,
            className: 'votion-mention-floating',
          }),
        }),
      ]
    },
  })
}
