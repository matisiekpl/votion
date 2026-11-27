import Youtube from '@tiptap/extension-youtube'

function numberAttribute(value: string | null, fallback: number): number {
  const parsed = value === null ? Number.NaN : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export const VotionYoutube = Youtube.extend({
  parseHTML() {
    return [
      {
        tag: 'div[data-youtube-video]',
        getAttrs: (element: HTMLElement) => {
          const frame = element.querySelector('iframe')
          return {
            src: element.getAttribute('data-src') ?? frame?.getAttribute('src') ?? null,
            start: numberAttribute(element.getAttribute('data-start'), 0),
            width: numberAttribute(frame?.getAttribute('width') ?? null, 640),
            height: numberAttribute(frame?.getAttribute('height') ?? null, 480),
          }
        },
      },
      { tag: 'iframe[src*="youtube"]' },
    ]
  },

  renderMarkdown(node: { attrs?: Record<string, unknown> }) {
    return String(node.attrs?.src ?? '')
  },

  renderHTML(props) {
    const output = this.parent?.(props) as unknown as [string, Record<string, unknown>, ...unknown[]]
    const [tag, attributes, ...children] = output
    return [tag, { ...attributes, 'data-src': props.node.attrs.src, 'data-start': props.node.attrs.start, 'data-id': props.node.attrs.id ?? undefined }, ...children] as never
  },
}).configure({ nocookie: true, controls: true, addPasteHandler: true })
