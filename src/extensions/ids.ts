import { Extension, combineTransactionSteps, getChangedRanges } from '@tiptap/core'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function inheritHistory(target: Transaction, transactions: readonly Transaction[]): Transaction {
  if (transactions[0]?.getMeta('addToHistory') === false) {
    target.setMeta('addToHistory', false)
  }
  return target
}

export interface UniqueIdsOptions {
  types: string[]
}

interface Occurrence {
  node: ProseMirrorNode
  position: number
}

export const UniqueIds = Extension.create<UniqueIdsOptions>({
  name: 'votionUniqueIds',

  addOptions() {
    return { types: [] }
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          id: {
            default: null,
            keepOnSplit: false,
            parseHTML: (element: HTMLElement) => element.getAttribute('data-id'),
            renderHTML: (attributes: Record<string, unknown>) => (attributes.id ? { 'data-id': attributes.id } : {}),
          },
        },
      },
    ]
  },

  addProseMirrorPlugins() {
    const types = new Set(this.options.types)
    return [
      new Plugin({
        key: new PluginKey('votionUniqueIds'),
        appendTransaction: (transactions, _oldState, newState) => {
          const initializing = transactions.some((transaction) => transaction.getMeta('votion:init'))
          const local = transactions.filter((transaction) => transaction.docChanged && !isChangeOrigin(transaction))
          if (!initializing && local.length === 0) {
            return null
          }
          const ranges = initializing
            ? [{ from: 0, to: newState.doc.content.size }]
            : getChangedRanges(combineTransactionSteps(local[0]!.before, local)).map((change) => change.newRange)
          const inRange = (position: number) => ranges.some((range) => position >= range.from && position <= range.to)
          const occurrences = new Map<string, Occurrence[]>()
          const missing: Occurrence[] = []
          newState.doc.descendants((node, position) => {
            if (types.has(node.type.name)) {
              const id = node.attrs.id
              if (typeof id === 'string' && id) {
                const list = occurrences.get(id) ?? []
                list.push({ node, position })
                occurrences.set(id, list)
              } else if (inRange(position)) {
                missing.push({ node, position })
              }
            }
            return !node.isTextblock
          })
          const transaction = newState.tr
          for (const occurrence of missing) {
            transaction.setNodeMarkup(occurrence.position, undefined, { ...occurrence.node.attrs, id: generateId() })
          }
          for (const list of occurrences.values()) {
            if (list.length < 2) {
              continue
            }
            const outside = list.find((occurrence) => !inRange(occurrence.position))
            const nonEmpty = list.find((occurrence) => occurrence.node.content.size > 0 || occurrence.node.isAtom)
            const keeper = outside ?? nonEmpty ?? list[0]!
            for (const occurrence of list) {
              if (occurrence !== keeper) {
                transaction.setNodeMarkup(occurrence.position, undefined, { ...occurrence.node.attrs, id: generateId() })
              }
            }
          }
          if (!transaction.docChanged) {
            return null
          }
          if (newState.selection instanceof NodeSelection) {
            transaction.setSelection(NodeSelection.create(transaction.doc, newState.selection.from))
          }
          return inheritHistory(transaction, transactions)
        },
      }),
    ]
  },
})
