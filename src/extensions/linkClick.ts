import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { LinkClickEvent } from '../types'

export interface LinkClickOptions {
  onLinkClick: () => ((event: LinkClickEvent) => void) | undefined
}

export const LinkClick = Extension.create<LinkClickOptions>({
  name: 'votionLinkClick',

  addOptions() {
    return { onLinkClick: () => undefined }
  },

  addProseMirrorPlugins() {
    const options = this.options
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('votionLinkClick'),
        props: {
          handleClick: (_view, _position, event) => {
            if (event.button !== 0) {
              return false
            }
            const anchor = (event.target as HTMLElement | null)?.closest('a.votion-link')
            const href = anchor?.getAttribute('href')
            if (!anchor || !href) {
              return false
            }
            let prevented = false
            options.onLinkClick()?.({ href, event, preventDefault: () => (prevented = true) })
            if (prevented) {
              event.preventDefault()
              return true
            }
            if (!editor.isEditable || event.metaKey || event.ctrlKey) {
              event.preventDefault()
              window.open(href, '_blank', 'noopener,noreferrer')
              return true
            }
            return false
          },
        },
      }),
    ]
  },
})
