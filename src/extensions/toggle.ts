import { Extension, type JSONContent } from '@tiptap/core'
import { Details } from '@tiptap/extension-details'
import { Fragment } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'

export const Toggle = Details.extend({
  renderMarkdown: (node: JSONContent, helpers: { renderChildren: (nodes: JSONContent[], separator?: string) => string }) => {
    const [summary, content] = node.content ?? []
    const title = helpers.renderChildren(summary?.content ?? [])
    const body = helpers.renderChildren(content?.content ?? [], '\n\n').trim()
    return `<details>\n<summary>${title}</summary>\n\n${body}\n\n</details>`
  },

  addNodeView() {
    const create = this.parent?.()
    return (props) => {
      const nodeView = create!(props)
      const position = typeof props.getPos === 'function' ? props.getPos() : undefined
      const { from } = props.editor.state.selection
      if (props.editor.view.hasFocus() && position !== undefined && from > position && from < position + props.node.nodeSize) {
        setTimeout(() => (nodeView.dom as HTMLElement).querySelector<HTMLButtonElement>(':scope > button')?.click())
      }
      return nodeView
    }
  },

  addCommands() {
    const parent = this.parent!()
    return {
      ...parent,
      setDetails: () => (props) => {
        const { state, chain } = props
        const { $from, $to } = state.selection
        const range = $from.blockRange($to)
        const block = range && range.endIndex - range.startIndex === 1 ? range.parent.child(range.startIndex) : null
        if (!range || !block?.isTextblock || block.content.size === 0 || !state.schema.nodes.detailsSummary!.validContent(block.content)) {
          return parent.setDetails!()(props)
        }
        return chain()
          .insertContentAt({ from: range.start, to: range.end }, { type: this.name, content: [{ type: 'detailsSummary', content: block.content.toJSON() }, { type: 'detailsContent', content: [{ type: 'paragraph' }] }] })
          .setTextSelection(range.start + 2 + block.content.size)
          .run()
      },
    }
  },

  addKeyboardShortcuts() {
    const parent = this.parent?.() ?? {}
    return {
      ...parent,
      Backspace: (props) => {
        const { state, view } = props.editor
        const { selection, schema } = state
        const { $anchor } = selection
        if (!selection.empty || $anchor.parent.type !== schema.nodes.detailsSummary || $anchor.parentOffset !== 0) {
          return parent.Backspace?.(props) ?? false
        }
        const position = $anchor.before(-1)
        const toggle = $anchor.node(-1)
        const blocks = Fragment.from(schema.nodes.paragraph!.create(null, $anchor.parent.content)).append(toggle.lastChild!.content)
        const transaction = state.tr.replaceWith(position, position + toggle.nodeSize, blocks)
        view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, position + 1)).scrollIntoView())
        return true
      },
      'Shift-Tab': ({ editor }) => {
        const { state, view } = editor
        const { $from } = state.selection
        if ($from.depth < 3 || $from.node(-1).type.name !== 'detailsContent') {
          return false
        }
        const index = $from.index(-1)
        const start = $from.posAtIndex(index, $from.depth - 1)
        const end = $from.end(-1)
        const after = $from.after(-2)
        const filler = index === 0 ? state.schema.nodes.paragraph!.create() : null
        const transaction = state.tr.insert(after, $from.node(-1).content.cut(start - $from.start(-1))).replaceWith(start, end, filler ?? Fragment.empty)
        const caret = after - (end - start) + (filler?.nodeSize ?? 0) + ($from.pos - start)
        view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, caret)).scrollIntoView())
        return true
      },
    }
  },
})

export const ToggleShortcut = Extension.create({
  name: 'votionToggleShortcut',
  priority: 200,

  addKeyboardShortcuts() {
    return {
      'Mod-Enter': ({ editor }) => {
        const { $from } = editor.state.selection
        if ($from.parent.type.name === 'detailsSummary') {
          const button = (editor.view.nodeDOM($from.before(-1)) as HTMLElement | null)?.querySelector<HTMLButtonElement>(':scope > button')
          button?.click()
          return !!button
        }
        for (let depth = $from.depth; depth > 0; depth--) {
          const node = $from.node(depth)
          if (node.type.name === 'taskItem') {
            editor.view.dispatch(editor.state.tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: !node.attrs.checked }))
            return true
          }
        }
        return false
      },
    }
  },
})
