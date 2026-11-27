import { Node, mergeAttributes } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    video: {
      setVideo: (attributes: { src: string; name?: string; mimeType?: string }) => ReturnType
    }
  }
}

export const Video = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('src') ?? element.querySelector('source')?.getAttribute('src') ?? null },
      name: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('title'), renderHTML: (attributes: Record<string, unknown>) => (attributes.name ? { title: attributes.name } : {}) },
      mimeType: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-mime-type') ?? element.querySelector('source')?.getAttribute('type') ?? null,
        renderHTML: (attributes: Record<string, unknown>) => (attributes.mimeType ? { 'data-mime-type': attributes.mimeType } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'video' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['video', mergeAttributes({ controls: 'true', preload: 'metadata' }, HTMLAttributes)]
  },

  renderText({ node }) {
    return node.attrs.name ?? ''
  },

  renderMarkdown(node: { attrs?: Record<string, unknown> }) {
    return `[${node.attrs?.name ?? 'video'}](${node.attrs?.src ?? ''})`
  },

  addCommands() {
    return {
      setVideo:
        (attributes) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: attributes }),
    }
  },

  addNodeView() {
    return ({ node }) => {
      let current = node
      const dom = document.createElement('div')
      dom.className = 'votion-video'
      dom.setAttribute('contenteditable', 'false')
      const video = document.createElement('video')
      video.controls = true
      video.preload = 'metadata'
      video.playsInline = true
      const apply = () => {
        if (current.attrs.src) {
          video.src = current.attrs.src
        } else {
          video.removeAttribute('src')
        }
        video.title = current.attrs.name ?? ''
      }
      apply()
      dom.appendChild(video)
      return {
        dom,
        stopEvent: (event) => event.target === video && event.type !== 'dragstart',
        ignoreMutation: () => true,
        update: (updated) => {
          if (updated.type !== current.type) {
            return false
          }
          const changed = updated.attrs.src !== current.attrs.src || updated.attrs.name !== current.attrs.name
          current = updated
          if (changed) {
            apply()
          }
          return true
        },
      }
    }
  },
})
