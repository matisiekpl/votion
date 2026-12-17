import { Extension, type Editor, type JSONContent } from '@tiptap/core'
import { Details } from '@tiptap/extension-details'
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { liftTarget } from '@tiptap/pm/transform'
import { isOpenContainer } from './blockMove'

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
        setTimeout(() => {
          if (!props.editor.isDestroyed) (nodeView.dom as HTMLElement).querySelector<HTMLButtonElement>(':scope > button')?.click()
        })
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
    const unwrap = (editor: Editor) => {
      const { state, view } = editor
      const { $anchor } = state.selection
      const position = $anchor.before(-1)
      const toggle = $anchor.node(-1)
      const body = toggle.lastChild!
      const children = body.childCount > 1 || !body.firstChild!.isTextblock || body.firstChild!.content.size > 0 ? body.content : Fragment.empty
      const transaction = state.tr.replaceWith(position, position + toggle.nodeSize, Fragment.from(state.schema.nodes.paragraph!.create(null, $anchor.parent.content)).append(children))
      view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, position + 1)).scrollIntoView())
      return true
    }
    return {
      ...parent,
      Backspace: (props) => {
        const { selection, schema } = props.editor.state
        const { $anchor } = selection
        if (!selection.empty || $anchor.parent.type !== schema.nodes.detailsSummary || $anchor.parentOffset !== 0) {
          return parent.Backspace?.(props) ?? false
        }
        return unwrap(props.editor)
      },
      Enter: (props) => {
        const { state, view } = props.editor
        const { selection, schema } = state
        const { $head } = selection
        if (selection.empty && $head.parent.type === schema.nodes.detailsSummary && $head.parent.content.size === 0) {
          return unwrap(props.editor)
        }
        if (!selection.empty || $head.parent.type !== schema.nodes.detailsSummary || ($head.parentOffset === $head.parent.content.size && isOpenContainer(props.editor, $head.node(-1), $head.before(-1)))) {
          return parent.Enter?.(props) ?? false
        }
        const rest = $head.parent.content.cut($head.parentOffset)
        if (isOpenContainer(props.editor, $head.node(-1), $head.before(-1))) {
          const start = $head.after() + 1
          const transaction = state.tr.insert(start, schema.nodes.paragraph!.create(null, rest)).delete($head.pos, $head.end())
          view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, start - rest.size + 1)).scrollIntoView())
          return true
        }
        const after = $head.after(-1)
        const summary = schema.nodes.detailsSummary!.create(null, rest)
        const transaction = state.tr.insert(after, $head.node(-1).type.create(null, [summary, schema.nodes.detailsContent!.create(null, schema.nodes.paragraph!.create())])).delete($head.pos, $head.end())
        view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, after - ($head.end() - $head.pos) + 2)).scrollIntoView())
        return true
      },
      'Shift-Tab': ({ editor }) => {
        const { state, view } = editor
        const { $from: $caret } = state.selection
        const $from = $caret.parent.type.name === 'detailsSummary' ? state.doc.resolve($caret.before(-1) + 1) : $caret
        const shift = $caret.pos - $from.pos
        const items = new Set(['listItem', 'taskItem'])
        if ($from.depth > 2 && items.has($from.node(-1).type.name) && $from.index(-1) > 0) {
          const range = $from.blockRange(state.doc.resolve($from.end(-1)))
          const target = range && liftTarget(range)
          if (range && target !== null && target !== undefined) {
            view.dispatch(state.tr.lift(range, target).scrollIntoView())
          }
          return true
        }
        if ($from.depth > 2 && items.has($from.node(-1).type.name) && !items.has($from.node(-3).type.name)) {
          if ($from.node(-3).type.name !== 'detailsContent') {
            return true
          }
          const list = $from.node(-2)
          const item = $from.node(-1)
          const index = $from.index(-2)
          const following = list.content.cut($from.after(-1) - $from.start(-2))
          const nested = item.lastChild!.type === list.type
          const moved = following.size === 0 ? item : nested ? item.copy(item.content.replaceChild(item.childCount - 1, item.lastChild!.copy(item.lastChild!.content.append(following)))) : item.copy(item.content.addToEnd(list.type.create(list.attrs, following)))
          const after = $from.after(-4)
          const from = index === 0 ? $from.before(-2) : $from.before(-1)
          const to = index === 0 ? $from.after(-2) : $from.after(-2) - 1
          const filler = index === 0 && $from.node(-3).childCount === 1 ? state.schema.nodes.paragraph!.create() : null
          const transaction = state.tr.insert(after, list.type.create(list.attrs, moved)).replaceWith(from, to, filler ?? Fragment.empty)
          const caret = after - (to - from) + (filler?.nodeSize ?? 0) + 1 + ($from.pos - $from.before(-1)) + shift
          view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, caret)).scrollIntoView())
          return true
        }
        if ($from.depth < 3 || $from.node(-1).type.name !== 'detailsContent') {
          return false
        }
        const index = $from.index(-1)
        const start = $from.posAtIndex(index, $from.depth - 1)
        const end = $from.end(-1)
        const after = $from.after(-2)
        const filler = index === 0 ? state.schema.nodes.paragraph!.create() : null
        const transaction = state.tr.insert(after, $from.node(-1).content.cut(start - $from.start(-1))).replaceWith(start, end, filler ?? Fragment.empty)
        const caret = after - (end - start) + (filler?.nodeSize ?? 0) + ($from.pos - start) + shift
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
        const { from, to } = editor.state.selection
        const items: { node: ProseMirrorNode, position: number }[] = []
        editor.state.doc.nodesBetween(from, to, (node, position) => {
          if (node.type.name === 'taskItem' && position + node.firstChild!.nodeSize >= from) {
            items.push({ node, position })
          }
        })
        if (items.length > 1 || (items.length === 1 && !editor.state.selection.empty)) {
          const checked = !items[0]!.node.attrs.checked
          const transaction = editor.state.tr
          items.forEach(({ node, position }) => transaction.setNodeMarkup(position, undefined, { ...node.attrs, checked }))
          editor.view.dispatch(editor.state.selection instanceof NodeSelection ? transaction.setSelection(NodeSelection.create(transaction.doc, from)) : transaction)
          return true
        }
        for (let depth = $from.depth; depth > 0; depth--) {
          const node = $from.node(depth)
          if (node.type.name === 'taskItem') {
            editor.view.dispatch(editor.state.tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: !node.attrs.checked }))
            return true
          }
        }
        return true
      },
      'Mod-Alt-t': ({ editor }) => {
        const toggles = Array.from(editor.view.dom.querySelectorAll<HTMLElement>('[data-type="details"]'))
        const open = toggles.some((element) => !element.classList.contains('is-open'))
        toggles.filter((element) => element.classList.contains('is-open') !== open).forEach((element) => element.querySelector<HTMLButtonElement>(':scope > button')?.click())
        return toggles.length > 0
      },
    }
  },
})
