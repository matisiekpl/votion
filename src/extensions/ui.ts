import { Extension, type Editor, type Range } from '@tiptap/core'
import type { UploadKind } from '../types'

export interface PopoverTarget {
  getPos: () => number | undefined
}

export interface UiStorage {
  uploadEnabled: boolean
  pickFiles: ((kind: UploadKind, range?: Range) => void) | null
  promptYoutube: ((range?: Range) => void) | null
  openLink: (() => void) | null
  togglePopover: ((target: PopoverTarget | null) => void) | null
  popoverPosition: (() => number | undefined) | null
  pendingUpload: string | null
}

export function getUi(editor: Editor): UiStorage {
  const storage = (editor.storage as unknown as { votionUi?: UiStorage }).votionUi
  return storage ?? { uploadEnabled: false, pickFiles: null, promptYoutube: null, openLink: null, togglePopover: null, popoverPosition: null, pendingUpload: null }
}

export const Ui = Extension.create<Record<string, never>, UiStorage>({
  name: 'votionUi',

  addStorage() {
    return { uploadEnabled: false, pickFiles: null, promptYoutube: null, openLink: null, togglePopover: null, popoverPosition: null, pendingUpload: null }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-k': () => {
        if (!this.storage.openLink || this.editor.state.selection.empty) {
          return false
        }
        this.storage.openLink()
        return true
      },
    }
  },
})
