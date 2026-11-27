import type { EditorProps } from '@tiptap/pm/view'

type Attributes = Record<string, string>

function mergeAttributes(base: EditorProps['attributes'], extra: EditorProps['attributes']): EditorProps['attributes'] {
  if (!extra) {
    return base
  }
  if (typeof base === 'function' || typeof extra === 'function') {
    return (state) => {
      const left = (typeof base === 'function' ? base(state) : base) ?? {}
      const right = (typeof extra === 'function' ? extra(state) : extra) ?? {}
      return combine(left, right)
    }
  }
  return combine(base ?? {}, extra)
}

function combine(left: Attributes, right: Attributes): Attributes {
  const result = { ...left, ...right }
  if (left.class && right.class) {
    result.class = `${left.class} ${right.class}`
  }
  return result
}

export function mergeEditorProps(base: EditorProps, extra: EditorProps): EditorProps {
  const handleDOMEvents = { ...base.handleDOMEvents }
  for (const [name, handler] of Object.entries(extra.handleDOMEvents ?? {})) {
    const previous = handleDOMEvents[name as keyof typeof handleDOMEvents] as ((...args: unknown[]) => boolean | void) | undefined
    handleDOMEvents[name as keyof typeof handleDOMEvents] = ((...args: unknown[]) =>
      (handler as (...args: unknown[]) => boolean | void)(...args) || previous?.(...args)) as never
  }
  const transforms = [base.transformPastedHTML, extra.transformPastedHTML].filter((transform) => !!transform)
  return {
    ...base,
    ...extra,
    attributes: mergeAttributes(base.attributes, extra.attributes),
    handleDOMEvents,
    transformPastedHTML: transforms.length
      ? (html, view) => transforms.reduce((result, transform) => transform!(result, view), html)
      : undefined,
  }
}
