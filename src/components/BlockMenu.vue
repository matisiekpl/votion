<script setup lang="ts">
import type { Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import type { CommandItem } from '../types'
import { getBlockDefinition, localize } from '../blocks/defineBlock'
import { colorTokens, type ColorToken } from '../colors'
import type { Labels } from '../i18n'
import { useLabels, useVotionContext } from './context'
import { useFloating } from '../floating/useFloating'
import { IconArrowDown, IconArrowUp, IconChevronRight, IconCopy, IconPalette, IconTrash, IconTurnInto } from './icons'

interface Action {
  id: string
  label: string
  icon?: Component
  shortcut?: string
  submenu?: 'turnInto' | 'color'
  danger?: boolean
  section: number
  run?: () => void
}

const props = defineProps<{
  editor: Editor
  commands: CommandItem[]
  target: { node: ProseMirrorNode; pos: number }
  anchor: HTMLElement | null
}>()

const emit = defineEmits<{ close: [] }>()
const labels = useLabels()
const root = ref<HTMLElement | null>(null)
const layer = ref<HTMLElement | null>(null)
const submenuElement = ref<HTMLElement | null>(null)
const submenuAnchor = ref<HTMLElement | null>(null)
const context = useVotionContext()
const anchorElement = computed(() => props.anchor)
const menuStyle = useFloating(anchorElement, root, { placement: 'bottom-end' })
const submenuStyle = useFloating(submenuAnchor, submenuElement, { placement: 'right-start', offset: 2 })
const teleportTarget = computed(() => context?.teleportTo.value ?? 'body')
const search = ref<HTMLInputElement | null>(null)
const query = ref('')
const submenu = ref<'turnInto' | 'color' | null>(null)
const activeIndex = ref(0)
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const modifier = mac ? '⌘' : 'Ctrl+'
const alt = mac ? '⌥⇧' : 'Alt+Shift+'

const definition = computed(() => getBlockDefinition(props.editor, props.target.node.type.name))
const wrapperTypes = ['bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'blockquote', 'callout', 'details']
const canTurnInto = computed(() => props.target.node.isTextblock || wrapperTypes.includes(props.target.node.type.name))
const hasText = computed(() => props.target.node.textContent.length > 0)
const turnIntoItems = computed(() => props.commands.filter((item) => item.turnInto))

const blockTitle = computed(() => {
  const node = props.target.node
  const byType: Record<string, keyof Labels> = {
    paragraph: 'blockText',
    bulletList: 'blockBulletList',
    orderedList: 'blockOrderedList',
    taskList: 'blockTaskList',
    taskItem: 'blockTaskList',
    details: 'blockToggle',
    blockquote: 'blockQuote',
    callout: 'blockCallout',
    codeBlock: 'blockCode',
    horizontalRule: 'blockDivider',
    image: 'blockImage',
    video: 'blockVideo',
    file: 'blockFile',
    youtube: 'blockYoutube',
  }
  if (node.type.name === 'heading') {
    return labels[`blockHeading${node.attrs.level}` as keyof Labels]
  }
  if (node.type.name === 'listItem') {
    const parent = props.editor.state.doc.resolve(props.target.pos).parent
    return labels[parent.type.name === 'orderedList' ? 'blockOrderedList' : 'blockBulletList']
  }
  const key = byType[node.type.name]
  return key ? labels[key] : (localize(definition.value?.slash?.title, context?.locale.value ?? 'en') ?? node.type.name)
})

const actions = computed<Action[]>(() => {
  const list: Action[] = []
  if (canTurnInto.value) {
    list.push({ id: 'turnInto', label: labels.turnInto, icon: IconTurnInto, submenu: 'turnInto', section: 0 })
  }
  if (hasText.value || props.target.node.type.name === 'callout') {
    list.push({ id: 'color', label: labels.blockColor, icon: IconPalette, submenu: 'color', section: 0 })
  }
  list.push(
    { id: 'duplicate', label: labels.duplicateBlock, icon: IconCopy, shortcut: `${modifier}D`, section: 1, run: duplicate },
    { id: 'moveUp', label: labels.moveUp, icon: IconArrowUp, shortcut: `${alt}↑`, section: 1, run: () => move('up') },
    { id: 'moveDown', label: labels.moveDown, icon: IconArrowDown, shortcut: `${alt}↓`, section: 1, run: () => move('down') },
    { id: 'delete', label: labels.deleteBlock, icon: IconTrash, shortcut: 'Del', danger: true, section: 1, run: remove },
  )
  for (const action of definition.value?.menu ?? []) {
    list.push({ id: action.id, label: localize(action.label, context?.locale.value ?? 'en') ?? action.id, icon: action.icon, section: 2, run: () => runCustom(action.run) })
  }
  return list
})

const searchResults = computed<Action[]>(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) {
    return actions.value
  }
  const direct = actions.value.filter((action) => !action.submenu && action.label.toLowerCase().includes(needle))
  const conversions = canTurnInto.value
    ? turnIntoItems.value
        .filter((item) => item.title.toLowerCase().includes(needle) || (item.keywords ?? []).some((keyword) => keyword.toLowerCase().includes(needle)))
        .map<Action>((item) => ({ id: `turnInto:${item.id}`, label: `${labels.turnInto}: ${item.title}`, icon: item.icon, section: 0, run: () => turnInto(item) }))
    : []
  return [...direct, ...conversions]
})

const sections = computed(() => {
  const result: { index: number; items: Action[] }[] = []
  for (const action of searchResults.value) {
    const last = result[result.length - 1]
    if (last && last.index === action.section) {
      last.items.push(action)
    } else {
      result.push({ index: action.section, items: [action] })
    }
  }
  return result
})

function current() {
  const node = props.editor.state.doc.nodeAt(props.target.pos)
  return node ? { node, pos: props.target.pos } : null
}

function close() {
  emit('close')
}

function selectBlock() {
  const target = current()
  if (!target) {
    return false
  }
  props.editor.view.dispatch(props.editor.state.tr.setSelection(NodeSelection.create(props.editor.state.doc, target.pos)))
  return true
}

function remove() {
  const target = current()
  if (target) {
    props.editor.chain().focus().deleteRange({ from: target.pos, to: target.pos + target.node.nodeSize }).run()
  }
  close()
}

function duplicate() {
  if (selectBlock()) {
    props.editor.chain().focus().duplicateBlock().run()
  }
  close()
}

function move(direction: 'up' | 'down') {
  if (selectBlock()) {
    if (direction === 'up') {
      props.editor.chain().focus().moveBlockUp().run()
    } else {
      props.editor.chain().focus().moveBlockDown().run()
    }
  }
  close()
}

function placeCursorInside(target: { node: ProseMirrorNode; pos: number }) {
  let inside = target.pos + 1
  let found = false
  props.editor.state.doc.nodesBetween(target.pos, target.pos + target.node.nodeSize, (node, position) => {
    if (!found && node.isTextblock) {
      inside = position + 1
      found = true
    }
    return !found
  })
  props.editor.view.dispatch(props.editor.state.tr.setSelection(TextSelection.create(props.editor.state.doc, inside)))
}

function turnInto(item: CommandItem) {
  const target = current()
  if (target) {
    placeCursorInside(target)
    item.command({ editor: props.editor })
  }
  close()
}

function textRange(target: { node: ProseMirrorNode; pos: number }) {
  const doc = props.editor.state.doc
  const range = TextSelection.between(doc.resolve(target.pos + 1), doc.resolve(target.pos + target.node.nodeSize - 1))
  return { from: range.from, to: range.to }
}

function setTextColor(color: ColorToken) {
  const target = current()
  if (target) {
    props.editor.chain().focus().setTextSelection(textRange(target)).setTextColor(color).run()
  }
  close()
}

function setBackground(color: ColorToken) {
  const target = current()
  if (!target) {
    return close()
  }
  if (target.node.type.name === 'callout') {
    props.editor.chain().focus().command(({ tr }) => {
      tr.setNodeMarkup(target.pos, undefined, { ...target.node.attrs, color })
      return true
    }).run()
  } else {
    props.editor.chain().focus().setTextSelection(textRange(target)).setHighlight(color).run()
  }
  close()
}

function runCustom(run: (context: { editor: Editor; node: ProseMirrorNode; pos: number }) => void) {
  const target = current()
  if (target) {
    run({ editor: props.editor, node: target.node, pos: target.pos })
  }
  close()
}

function colorLabel(token: ColorToken): string {
  return labels[`color${token.charAt(0).toUpperCase()}${token.slice(1)}` as keyof Labels]
}

function entryElement(action: Action): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>(`[data-action="${action.id}"]`) ?? null
}

function openSubmenu(action: Action) {
  submenuAnchor.value = action.submenu ? entryElement(action) : null
  submenu.value = action.submenu ?? null
}

function activate(action: Action) {
  if (action.submenu) {
    openSubmenu(action)
    return
  }
  action.run?.()
}

function focusActive() {
  nextTick(() => root.value?.querySelector('.votion-block-menu__list [data-active="true"]')?.scrollIntoView({ block: 'nearest' }))
}

function onSearchKeyDown(event: KeyboardEvent) {
  const items = searchResults.value
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (items.length) {
      activeIndex.value = (activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      submenu.value = null
      focusActive()
    }
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const action = items[activeIndex.value]
    if (action) {
      activate(action)
    }
  } else if (event.key === 'ArrowRight') {
    const action = items[activeIndex.value]
    if (action?.submenu) {
      event.preventDefault()
      openSubmenu(action)
    }
  } else if (event.key === 'ArrowLeft' && submenu.value) {
    event.preventDefault()
    submenu.value = null
  }
}

function onQuery() {
  activeIndex.value = 0
  submenu.value = null
}

function onPointerDown(event: PointerEvent) {
  if (layer.value && !layer.value.contains(event.target as Node)) {
    close()
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    if (submenu.value) {
      submenu.value = null
    } else {
      close()
      props.editor.commands.focus(null, { scrollIntoView: false })
    }
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onKeyDown)
  requestAnimationFrame(() => search.value?.focus())
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <Teleport :to="teleportTarget">
    <div ref="layer" class="votion-floating-layer" :class="context?.themeClass.value">
      <div
        ref="root"
        class="votion-floating votion-menu votion-block-menu"
        :class="context?.themeClass.value"
        role="menu"
        :aria-label="labels.blockMenu"
        :style="{ ...menuStyle, zIndex: context?.zIndex.value }"
        @mousedown.stop
      >
        <div class="votion-block-menu__search">
          <input ref="search" v-model="query" class="votion-input votion-block-menu__input" type="text" :placeholder="labels.searchActions" :aria-label="labels.searchActions" data-testid="block-menu-search" @input="onQuery" @keydown="onSearchKeyDown" />
        </div>
        <div class="votion-block-menu__list">
          <div v-if="!query" class="votion-menu__group-title">{{ blockTitle }}</div>
          <template v-for="(section, sectionIndex) in sections" :key="section.index">
            <div v-if="sectionIndex > 0" class="votion-menu__separator" />
            <button
              v-for="action in section.items"
              :key="action.id"
              type="button"
              role="menuitem"
              class="votion-menu__item votion-menu__item--compact"
              :class="{ 'votion-menu__item--selected': searchResults.indexOf(action) === activeIndex, 'votion-menu__item--danger': action.danger }"
              :data-active="searchResults.indexOf(action) === activeIndex"
              :data-action="action.id"
              :aria-haspopup="action.submenu ? 'true' : undefined"
              :aria-expanded="action.submenu ? submenu === action.submenu : undefined"
              @mouseenter="activeIndex = searchResults.indexOf(action); openSubmenu(action)"
              @click="activate(action)"
            >
              <span class="votion-menu__icon"><component :is="action.icon" v-if="action.icon" :size="18" /></span>
              <span class="votion-menu__title">{{ action.label }}</span>
              <IconChevronRight v-if="action.submenu" class="votion-menu__trailing" :size="14" />
              <span v-else-if="action.shortcut" class="votion-menu__shortcut">{{ action.shortcut }}</span>
            </button>
          </template>
          <div v-if="searchResults.length === 0" class="votion-menu__empty">{{ labels.noActions }}</div>
        </div>
      </div>
      <div
        v-if="submenu"
        ref="submenuElement"
        class="votion-floating votion-menu votion-block-menu__submenu"
        :class="context?.themeClass.value"
        role="menu"
        :style="{ ...submenuStyle, zIndex: (context?.zIndex.value ?? 1000) + 1 }"
        @mousedown.stop
      >
        <template v-if="submenu === 'turnInto'">
          <button v-for="item in turnIntoItems" :key="item.id" type="button" role="menuitem" class="votion-menu__item votion-menu__item--compact" :data-command="item.id" @click="turnInto(item)">
            <span class="votion-menu__icon"><component :is="item.icon" :size="18" /></span>
            <span class="votion-menu__title">{{ item.title }}</span>
            <span v-if="item.shortcut" class="votion-menu__shortcut">{{ item.shortcut }}</span>
          </button>
        </template>
        <template v-else>
          <template v-if="hasText">
            <div class="votion-menu__group-title">{{ labels.textColor }}</div>
            <button v-for="token in colorTokens" :key="`text-${token}`" type="button" role="menuitem" class="votion-menu__item votion-menu__item--compact" :data-text-color-option="token" @click="setTextColor(token)">
              <span class="votion-color-swatch votion-color-swatch--text" :data-text-color="token">A</span>
              <span class="votion-menu__title">{{ colorLabel(token) }}</span>
            </button>
          </template>
          <div class="votion-menu__group-title">{{ labels.backgroundColor }}</div>
          <button v-for="token in colorTokens" :key="`background-${token}`" type="button" role="menuitem" class="votion-menu__item votion-menu__item--compact" :data-color="token" @click="setBackground(token)">
            <span class="votion-color-swatch votion-color-swatch--background" :data-highlight="token">A</span>
            <span class="votion-menu__title">{{ colorLabel(token) }}</span>
          </button>
        </template>
      </div>
    </div>
  </Teleport>
</template>
