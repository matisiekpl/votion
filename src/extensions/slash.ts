import { Extension } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import { slashPluginKey } from '../floating/keys'
import type { CommandItem } from '../types'
import { filterCommands } from '../commands/registry'
import { createSuggestionRenderer } from '../floating/suggestion'
import SlashMenu from '../components/SlashMenu.vue'

export interface SlashOptions {
  items: () => CommandItem[]
  container: () => string | HTMLElement
  zIndex: () => number
  enabled: () => boolean
  withTitle: boolean
  placeholder: string
}

export { slashPluginKey }

export const Slash = Extension.create<SlashOptions>({
  name: 'votionSlash',

  addOptions() {
    return {
      items: () => [],
      container: () => 'body',
      zIndex: () => 1000,
      enabled: () => true,
      withTitle: false,
      placeholder: '',
    }
  },

  addProseMirrorPlugins() {
    const options = this.options
    return [
      Suggestion<CommandItem, CommandItem>({
        editor: this.editor,
        pluginKey: slashPluginKey,
        char: '/',
        allowedPrefixes: [' '],
        allowSpaces: true,
        decorationClass: 'votion-slash-query',
        decorationContent: options.placeholder,
        container: options.container(),
        placement: 'bottom-start',
        offset: { mainAxis: 6 },
        dismissOnOutsideClick: true,
        items: ({ query, editor }) => filterCommands(options.items(), query, editor),
        allow: ({ editor, state, range }) => {
          if (!options.enabled() || !editor.isEditable) {
            return false
          }
          const resolved = state.doc.resolve(range.from)
          if (resolved.parent.type.spec.code) {
            return false
          }
          if (options.withTitle && resolved.depth === 1 && resolved.index(0) === 0) {
            return false
          }
          const query = state.doc.textBetween(range.from + 1, range.to)
          if (/^\s/.test(query)) {
            return false
          }
          return !/\s/.test(query) || filterCommands(options.items(), query, editor).length > 0
        },
        command: ({ editor, range, props }) => {
          if (props.disabled?.(editor)) {
            return
          }
          props.command({ editor, range })
        },
        render: createSuggestionRenderer<CommandItem>(SlashMenu, slashPluginKey, {
          zIndex: () => options.zIndex(),
          className: 'votion-slash-floating',
        }),
      }),
    ]
  },
})
