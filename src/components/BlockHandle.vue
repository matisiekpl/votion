<script setup lang="ts">
import type { Editor } from '@tiptap/core'
import { DragHandle } from '@tiptap/extension-drag-handle-vue-3'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { CommandItem } from '../types'
import type { BehaviorStorage } from '../extensions/behavior'
import { getBlockDefinition } from '../blocks/defineBlock'
import { useLabels } from './context'
import { IconGrip, IconPlus } from './icons'
import BlockMenu from './BlockMenu.vue'
import { selectBlockMeta } from '../extensions/blockSelection'
import { findMovableBlock } from '../extensions/blockMove'

const nested = {
  rules: [
    {
      id: 'votionWrappedContent',
      evaluate: ({ node, parent }: { node: ProseMirrorNode; parent: ProseMirrorNode | null }) =>
        ['detailsSummary', 'detailsContent'].includes(node.type.name) || parent?.type.name === 'callout' || parent?.type.name === 'detailsSummary' ? 1000 : 0,
    },
  ],
}

const props = defineProps<{
  editor: Editor
  commands: CommandItem[]
}>()

const labels = useLabels()
const current = shallowRef<{ node: ProseMirrorNode; pos: number } | null>(null)
const menuOpen = ref(false)
const grip = ref<HTMLElement | null>(null)
const menuAnchor = ref<HTMLElement | null>(null)
const lineCenter = ref(15)

const visible = computed(() => {
  const target = current.value
  if (!target || target.pos < 0) {
    return false
  }
  const name = target.node.type.name
  const behavior = (props.editor.storage as unknown as { votionBehavior?: BehaviorStorage }).votionBehavior
  if (behavior?.lockedNodes.has(name)) {
    return false
  }
  const definition = getBlockDefinition(props.editor, name)
  return !definition || (definition.placement === 'flow' && definition.draggable)
})

const handleClass = computed(() => {
  const classes = ['votion-handle']
  if (!visible.value) {
    classes.push('votion-handle--hidden')
  }
  if (current.value?.node.type.name === 'listItem') {
    classes.push('votion-handle--list-item')
  }
  return classes.join(' ')
})

function onNodeChange({ node, pos }: { node: ProseMirrorNode | null; pos: number }) {
  if (menuOpen.value) {
    return
  }
  current.value = node && pos >= 0 ? { node, pos } : null
  if (node && pos >= 0) {
    lineCenter.value = measureLineCenter(node, pos)
  }
}

function measureLineCenter(node: ProseMirrorNode, pos: number): number {
  const element = props.editor.view.nodeDOM(pos)
  let textPosition = node.isTextblock ? pos + 1 : -1
  node.descendants((child, offset) => {
    if (textPosition < 0 && child.isTextblock) {
      textPosition = pos + offset + 2
    }
    return textPosition < 0
  })
  if (!(element instanceof HTMLElement)) {
    return 15
  }
  if (textPosition < 0) {
    const height = element.getBoundingClientRect().height
    return height <= 48 ? height / 2 : 15
  }
  const coordinates = props.editor.view.coordsAtPos(textPosition)
  return Math.round((coordinates.top + coordinates.bottom) / 2 - element.getBoundingClientRect().top)
}

function setLocked(locked: boolean) {
  props.editor.view.dispatch(props.editor.state.tr.setMeta('lockDragHandle', locked).setMeta('addToHistory', false))
}

function resolveTarget(): { node: ProseMirrorNode; pos: number } | null {
  const target = current.value
  if (!target) {
    return null
  }
  const node = props.editor.state.doc.nodeAt(target.pos)
  return node ? { node, pos: target.pos } : null
}

function addBlock(event: MouseEvent) {
  const target = resolveTarget()
  if (!target) {
    return
  }
  const above = event.altKey
  const position = above ? target.pos : target.pos + target.node.nodeSize
  const empty = target.node.isTextblock && target.node.content.size === 0
  props.editor
    .chain()
    .command(({ tr, dispatch }) => {
      if (empty && !above) {
        tr.insertText('/', target.pos + 1)
        if (dispatch) {
          tr.setSelection(TextSelection.create(tr.doc, target.pos + 2))
        }
        return true
      }
      const paragraph = props.editor.schema.nodes.paragraph!.create(null, props.editor.schema.text('/'))
      tr.insert(position, paragraph)
      if (dispatch) {
        tr.setSelection(TextSelection.create(tr.doc, position + 2))
      }
      return true
    })
    .scrollIntoView()
    .focus()
    .run()
}

function openMenu(anchor: HTMLElement | null) {
  const target = resolveTarget()
  if (!target) {
    return
  }
  menuAnchor.value = anchor
  menuOpen.value = true
  props.editor.view.dispatch(props.editor.state.tr.setSelection(NodeSelection.create(props.editor.state.doc, target.pos)).setMeta('lockDragHandle', true).setMeta(selectBlockMeta, true))
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== '/' || !(event.metaKey || event.ctrlKey) || menuOpen.value) {
    return
  }
  const block = findMovableBlock(props.editor.state.selection)
  const element = block ? props.editor.view.nodeDOM(block.position) : null
  if (!block || !(element instanceof HTMLElement)) {
    return
  }
  event.preventDefault()
  current.value = { node: block.node, pos: block.position }
  if (visible.value) {
    openMenu(element)
  }
}

onMounted(() => props.editor.view.dom.addEventListener('keydown', onKeyDown))
onBeforeUnmount(() => props.editor.view.dom.removeEventListener('keydown', onKeyDown))

function closeMenu() {
  menuOpen.value = false
  setLocked(false)
}
</script>

<template>
  <DragHandle :editor="editor" :nested="nested" :on-node-change="onNodeChange" :class="handleClass">
    <div class="votion-handle__buttons" :style="{ height: `${lineCenter * 2}px` }">
      <button type="button" class="votion-handle__button" :aria-label="labels.addBlock" :title="labels.addBlock" data-handle="add" @mousedown.prevent @click="addBlock">
        <IconPlus :size="16" />
      </button>
      <button
        ref="grip"
        type="button"
        class="votion-handle__button votion-handle__grip"
        :aria-label="labels.dragBlock"
        :title="labels.dragBlock"
        :aria-expanded="menuOpen"
        data-handle="grip"
        @click="openMenu(grip)"
      >
        <IconGrip :size="16" />
      </button>
    </div>
    <BlockMenu v-if="menuOpen && current" :editor="editor" :commands="commands" :target="current" :anchor="menuAnchor" @close="closeMenu" />
  </DragHandle>
</template>
