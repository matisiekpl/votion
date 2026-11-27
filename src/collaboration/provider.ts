import { isRef, watch, type Ref, type WatchStopHandle } from 'vue'
import type { Awareness } from 'y-protocols/awareness'

type Listener = () => void

export interface ProviderShim {
  awareness: Awareness | undefined
  on: (event: string, listener: Listener) => void
  off: (event: string, listener: Listener) => void
  destroy: () => void
}

export function createProviderShim(awareness: Awareness | undefined, synced: Ref<boolean> | boolean | undefined): ProviderShim {
  const listeners = new Set<Listener>()
  let stop: WatchStopHandle | null = null

  const isSynced = () => (isRef(synced) ? synced.value : (synced ?? true))

  const flush = () => {
    for (const listener of [...listeners]) {
      listener()
    }
  }

  return {
    awareness,
    on: (event, listener) => {
      if (event !== 'synced') {
        return
      }
      listeners.add(listener)
      if (isSynced()) {
        queueMicrotask(() => listeners.has(listener) && listener())
        return
      }
      if (!stop && isRef(synced)) {
        stop = watch(synced, (value) => value && flush())
      }
    },
    off: (event, listener) => {
      if (event === 'synced') {
        listeners.delete(listener)
      }
    },
    destroy: () => {
      stop?.()
      listeners.clear()
    },
  }
}
