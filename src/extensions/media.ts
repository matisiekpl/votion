import Image, { type ImageOptions } from '@tiptap/extension-image'
import type { MediaResolver } from '../types'

export interface VotionImageOptions extends ImageOptions {
  resolve: () => MediaResolver | undefined
}

export const VotionImage = Image.extend<VotionImageOptions>({
  addOptions() {
    return { ...this.parent!(), resolve: () => undefined }
  },

  addNodeView() {
    const create = this.parent?.()
    if (!create) return null
    return (properties) => {
      const view = create(properties)
      const resolve = this.options.resolve()
      const image = view.dom instanceof HTMLImageElement ? view.dom : view.dom.querySelector('img')
      if (!resolve || !image) return view
      let source = ''
      let shown = ''
      const show = (src: string) => {
        if (src === source) {
          if (shown && image.getAttribute('src') !== shown) image.src = shown
          return
        }
        source = src
        shown = ''
        image.removeAttribute('src')
        void Promise.resolve(resolve(src)).then((resolved) => {
          if (source !== src) return
          shown = resolved
          image.src = resolved
        }, () => image.dispatchEvent(new Event('error')))
      }
      show(String(properties.node.attrs.src ?? ''))
      const update = view.update?.bind(view)
      view.update = (node, ...rest) => {
        const updated = update ? update(node, ...rest) : false
        if (updated) show(String(node.attrs.src ?? ''))
        return updated
      }
      return view
    }
  },
})
