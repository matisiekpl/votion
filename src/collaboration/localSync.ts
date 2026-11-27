import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness'

export interface LocalPeer {
  document: Y.Doc
  awareness: Awareness
}

const remoteOrigin = Symbol('votion-local-sync')

export function connectLocalPeers(peers: LocalPeer[]): () => void {
  const cleanups: (() => void)[] = []
  for (const source of peers) {
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === remoteOrigin) {
        return
      }
      for (const target of peers) {
        if (target !== source) {
          Y.applyUpdate(target.document, update, remoteOrigin)
        }
      }
    }
    const onAwareness = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin === remoteOrigin) {
        return
      }
      const changed = [...added, ...updated, ...removed]
      const update = encodeAwarenessUpdate(source.awareness, changed)
      for (const target of peers) {
        if (target !== source) {
          applyAwarenessUpdate(target.awareness, update, remoteOrigin)
        }
      }
    }
    source.document.on('update', onUpdate)
    source.awareness.on('update', onAwareness)
    cleanups.push(() => {
      source.document.off('update', onUpdate)
      source.awareness.off('update', onAwareness)
    })
  }
  for (const source of peers) {
    for (const target of peers) {
      if (target !== source) {
        Y.applyUpdate(target.document, Y.encodeStateAsUpdate(source.document), remoteOrigin)
      }
    }
  }
  return () => cleanups.forEach((cleanup) => cleanup())
}

export function createLocalPeer(): LocalPeer {
  const document = new Y.Doc()
  return { document, awareness: new Awareness(document) }
}
