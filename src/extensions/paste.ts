import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'

const markdownPattern = /^(#{1,6} |[-*+] |\d+[.)] |> |```)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)/m

export const Paste = Extension.create<{ withTitle: boolean }>({
  name: 'votionPaste',

  addOptions() {
    return { withTitle: false }
  },

  addProseMirrorPlugins() {
    const editor = this.editor
    const withTitle = this.options.withTitle
    return [
      new Plugin({
        key: new PluginKey('votionPaste'),
        props: {
          transformPastedHTML: (html) => {
            if (!/<table/i.test(html)) {
              return html
            }
            const parsed = new DOMParser().parseFromString(html, 'text/html')
            parsed.querySelectorAll('table').forEach((table) => {
              const rows = Array.from(table.querySelectorAll('tr')).map((row) => {
                const paragraph = parsed.createElement('p')
                paragraph.textContent = Array.from(row.querySelectorAll('th, td')).map((cell) => cell.textContent?.trim() ?? '').join(' | ')
                return paragraph
              })
              table.replaceWith(...rows)
            })
            return parsed.body.innerHTML
          },
          handlePaste: (view, event) => {
            const data = event.clipboardData
            const text = data?.getData('text/plain') ?? ''
            const { $from } = view.state.selection
            if (!text || data?.getData('text/html') || !markdownPattern.test(text) || $from.parent.type.spec.code || (withTitle && $from.index(0) === 0)) {
              return false
            }
            return editor.commands.insertContent(text, { contentType: 'markdown' })
          },
        },
      }),
    ]
  },
})
