<script setup lang="ts">
import type { Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useFloating } from '../floating/useFloating'
import { allowLockedMeta } from '../extensions/behavior'
import type { PopoverTarget } from '../extensions/ui'
import { useVotionContext } from './context'

const props = defineProps<{ editor: Editor; target: PopoverTarget }>()
const emit = defineEmits<{ close: [] }>()

const context = useVotionContext()
const floating = ref<HTMLElement | null>(null)
const node = shallowRef<ProseMirrorNode | null>(null)
const anchorElement = ref<HTMLElement | null>(null)
const floatingStyle = useFloating(anchorElement, floating, { placement: 'bottom-start', offset: 6 })
let closed = false

const teleportTarget = computed(() => context?.teleportTo.value ?? 'body')

function resolve() {
  if (closed) {
    return
  }
  const at = props.target.getPos()
  const found = at === undefined ? null : props.editor.state.doc.nodeAt(at)
  if (!found) {
    close()
    return
  }
  node.value = found
}

function anchor(): HTMLElement | null {
  const at = props.target.getPos()
  const element = at === undefined ? null : props.editor.view.nodeDOM(at)
  return element instanceof HTMLElement ? element : null
}

function update(attributes: Record<string, unknown>, options: { history?: boolean } = {}) {
  const at = props.target.getPos()
  const current = at === undefined ? null : props.editor.state.doc.nodeAt(at)
  if (at === undefined || !current) {
    return
  }
  const transaction = props.editor.state.tr.setNodeMarkup(at, undefined, { ...current.attrs, ...attributes })
  if (options.history === false) {
    transaction.setMeta('addToHistory', false)
  }
  props.editor.view.dispatch(transaction)
}

function remove() {
  const at = props.target.getPos()
  const current = at === undefined ? null : props.editor.state.doc.nodeAt(at)
  close()
  if (at !== undefined && current) {
    props.editor.view.dispatch(props.editor.state.tr.delete(at, at + current.nodeSize).setMeta(allowLockedMeta, true))
  }
}

function close() {
  if (closed) {
    return
  }
  closed = true
  props.editor.off('transaction', onTransaction)
  emit('close')
}

function onPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (floating.value?.contains(target) || anchor()?.contains(target)) {
    return
  }
  close()
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    close()
  }
}

function track() {
  anchorElement.value = anchor()
}

const onTransaction = () => resolve()

watch(() => props.target, () => {
  resolve()
  requestAnimationFrame(track)
})

onMounted(() => {
  resolve()
  props.editor.on('transaction', onTransaction)
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onKeyDown)
  requestAnimationFrame(track)
})

onBeforeUnmount(() => {
  props.editor.off('transaction', onTransaction)
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <Teleport :to="teleportTarget">
    <div
      v-if="node"
      ref="floating"
      class="votion votion-floating votion-node-popover"
      :class="context?.themeClass.value"
      role="dialog"
      :data-node="node.type.name"
      :style="{ ...floatingStyle, zIndex: context?.zIndex.value }"
    >
      <slot :node="node" :type="node.type.name" :attrs="node.attrs" :editor="editor" :update="update" :remove="remove" :close="close" />
    </div>
  </Teleport>
</template>
