import type { Editor } from '@tiptap/core'

export function exportMarkdown(editor: Editor): string {
  return editor
    .getMarkdown()
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
