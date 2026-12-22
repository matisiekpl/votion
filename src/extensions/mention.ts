import { Extension, type AnyExtension, type Editor, type Range } from '@tiptap/core'
import Suggestion, { findSuggestionMatch } from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import type { ResolvedPos } from '@tiptap/pm/model'
import type { Component } from 'vue'
import { createSuggestionRenderer } from '../floating/suggestion'
import MentionList from '../components/MentionList.vue'
import { allowsMentionGroup, getInlineAllow } from './inline'
import { DateMentions, dateMentionItems, getDateMentions, type DateMentionsOptions } from './dates'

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
  emptyText?: (query: string) => string
}

function matchTypedText($position: ResolvedPos) {
  const query = ($position.nodeBefore?.isText ? ($position.nodeBefore.text ?? '') : '').trimStart()
  if (!query) {
    return null
  }
  return { range: { from: $position.pos - query.length, to: $position.pos }, query, text: query }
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

  const dateItems = (editor: Editor, query: string) => {
    const dates = options.char === '@' ? getDateMentions(editor) : null
    return dates ? dateMentionItems(query, dates.locale(), dates.labels(), new Date()) : []
  }

  const hostItems = async (editor: Editor, query: string, signal: AbortSignal) =>
    getInlineAllow(editor)?.mentionGroups?.length === 0 ? [] : (await options.items(query, signal)).filter((item) => allowsMentionGroup(editor, item.group))

  return Extension.create({
    name: `votionMention_${options.name}`,

    addOptions() {
      return { char: options.char }
    },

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
          items: async ({ editor, query, signal }) => [...(await hostItems(editor, query, signal)), ...(dateItems(editor, query) as Item[])],
          allow: ({ editor, state, range }) =>
            editor.isEditable && !state.doc.resolve(range.from).parent.type.spec.code && (getInlineAllow(editor)?.mentionGroups?.length !== 0 || dateItems(editor, '').length > 0),
          findSuggestionMatch: (trigger) => (getInlineAllow(this.editor)?.text === false ? matchTypedText(trigger.$position) : findSuggestionMatch(trigger)),
          command: ({ editor, range, props }) => {
            if (typeof props.dateValue === 'string') {
              editor.chain().focus().insertContentAt(range, [{ type: 'date', attrs: { date: props.dateValue, time: null } }, { type: 'text', text: ' ' }]).run()
              return
            }
            ;(options.insert ?? defaultInsert)({ editor, range, item: props })
            options.onSelect?.(props)
          },
          render: createSuggestionRenderer<Item>(options.component ?? MentionList, pluginKey, {
            zIndex: () => options.zIndex ?? 1000,
            className: 'votion-mention-floating',
          }, () => ({ emptyText: options.emptyText })),
        }),
      ]
    },
  })
}

export function dateMentionExtensions(extensions: AnyExtension[], options: DateMentionsOptions): AnyExtension[] {
  const hasAtMention = extensions.some((extension) => extension.name.startsWith('votionMention_') && (extension.options as { char?: string }).char === '@')
  return [DateMentions.configure(options), ...(hasAtMention ? [] : [createMention({ name: 'dates', char: '@', items: () => [] })])]
}
