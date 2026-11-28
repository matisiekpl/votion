import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export interface HeaderSlotOptions {
  element: HTMLElement | null
  afterTitle: boolean
}

export const HeaderSlot = Extension.create<HeaderSlotOptions>({
  name: 'votionHeaderSlot',

  addOptions() {
    return { element: null, afterTitle: false }
  },

  addKeyboardShortcuts() {
    const enabled = !!this.options.element && this.options.afterTitle
    const titleSize = () => this.editor.state.doc.firstChild?.nodeSize ?? 0
    return {
      ArrowDown: ({ editor }) => {
        const { $head, empty } = editor.state.selection
        if (!enabled || !empty || $head.index(0) !== 0 || !editor.view.endOfTextblock('down') || titleSize() >= editor.state.doc.content.size) {
          return false
        }
        return editor.commands.setTextSelection(titleSize() + 1)
      },
      ArrowUp: ({ editor }) => {
        const { $head, empty } = editor.state.selection
        if (!enabled || !empty || $head.index(0) !== 1 || $head.depth !== 1 || !editor.view.endOfTextblock('up')) {
          return false
        }
        return editor.commands.setTextSelection(titleSize() - 1)
      },
    }
  },

  addProseMirrorPlugins() {
    const { element, afterTitle } = this.options
    if (!element) {
      return []
    }
    return [
      new Plugin({
        key: new PluginKey('votionHeaderSlot'),
        props: {
          decorations: (state) => {
            const position = afterTitle ? (state.doc.firstChild?.nodeSize ?? 0) : 0
            return DecorationSet.create(state.doc, [
              Decoration.widget(position, () => element, { key: 'votion-header', side: afterTitle ? -1 : 1, stopEvent: () => true, ignoreSelection: true }),
            ])
          },
        },
      }),
    ]
  },
})
