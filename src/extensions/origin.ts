import { Extension } from '@tiptap/core'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { ChangeOrigin } from '../types'

const originKey = new PluginKey<ChangeOrigin>('votionOrigin')

export function transactionOrigin(transaction: Transaction): ChangeOrigin {
  return isChangeOrigin(transaction) ? 'remote' : 'local'
}

export function getLastOrigin(state: EditorState): ChangeOrigin {
  return originKey.getState(state) ?? 'local'
}

export const Origin = Extension.create({
  name: 'votionOrigin',

  addProseMirrorPlugins() {
    return [
      new Plugin<ChangeOrigin>({
        key: originKey,
        state: {
          init: () => 'local',
          apply: (transaction, previous) => (transaction.docChanged ? transactionOrigin(transaction) : previous),
        },
      }),
    ]
  },
})
