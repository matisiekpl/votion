import { Mark, mergeAttributes } from '@tiptap/core'
import Link from '@tiptap/extension-link'
import { isColorToken, type ColorToken } from '../colors'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textColor: {
      setTextColor: (color: ColorToken) => ReturnType
      unsetTextColor: () => ReturnType
    }
    highlight: {
      setHighlight: (color: ColorToken) => ReturnType
      unsetHighlight: () => ReturnType
    }
  }
}

function colorAttribute(dataAttribute: string, missing: ColorToken) {
  return {
    color: {
      default: 'default',
      parseHTML: (element: HTMLElement) => {
        if (!element.hasAttribute(dataAttribute)) {
          return missing
        }
        const value = element.getAttribute(dataAttribute)
        return isColorToken(value) ? value : 'default'
      },
      renderHTML: (attributes: Record<string, unknown>) => ({ [dataAttribute]: attributes.color }),
    },
  }
}

export const TextColor = Mark.create({
  name: 'textColor',

  addAttributes() {
    return colorAttribute('data-text-color', 'default')
  },

  parseHTML() {
    return [{ tag: 'span[data-text-color]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ class: 'votion-text-color' }, HTMLAttributes), 0]
  },

  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ commands }) =>
          color === 'default' ? commands.unsetMark(this.name) : commands.setMark(this.name, { color }),
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    }
  },
})

export const Highlight = Mark.create({
  name: 'highlight',

  addAttributes() {
    return colorAttribute('data-highlight', 'yellow')
  },

  parseHTML() {
    return [{ tag: 'mark' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes({ class: 'votion-highlight' }, HTMLAttributes), 0]
  },

  addCommands() {
    return {
      setHighlight:
        (color) =>
        ({ commands }) =>
          color === 'default' ? commands.unsetMark(this.name) : commands.setMark(this.name, { color }),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-h': () => this.editor.commands.toggleMark(this.name, { color: 'yellow' }),
    }
  },
})

export const VotionLink = Link.extend({
  addAttributes() {
    return {
      href: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('href'),
      },
      title: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('title'),
      },
    }
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: 'https',
  HTMLAttributes: {
    target: '_blank',
    rel: 'noopener noreferrer nofollow',
    class: 'votion-link',
  },
})
