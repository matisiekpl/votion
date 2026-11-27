<script setup lang="ts">
import { Editor, EditorContent } from '@tiptap/vue-3'
import { getHTMLFromFragment, type JSONContent, type Range } from '@tiptap/core'
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, onUnmounted, provide, ref, shallowRef, toRef, watch } from 'vue'
import type { HistoryState, SelectionPayload, TransactionPayload, UploadError, UploadKind, VotionProps } from '../types'
import { resolveLabels } from '../i18n'
import { createExtensions } from '../extensions/defaults'
import { createBlockCommands, createDefaultCommands, resolveCommands } from '../commands/registry'
import { restoreContent, sanitizeContent } from '../format/sanitize'
import { transactionOrigin } from '../extensions/origin'
import { getUploader } from '../extensions/upload'
import { getUi, type PopoverTarget } from '../extensions/ui'
import { mergeEditorProps } from '../extensions/editorProps'
import { exportMarkdown } from '../format/markdown'
import { colorTokens } from '../colors'
import { votionContextKey } from './context'
import BubbleMenu from './BubbleMenu.vue'
import BlockHandle from './BlockHandle.vue'
import YoutubePrompt from './YoutubePrompt.vue'
import NodePopover from './NodePopover.vue'

defineOptions({ name: 'VotionEditor' })

const props = withDefaults(defineProps<VotionProps>(), {
  modelValue: null,
  editable: true,
  autofocus: false,
  placeholder: undefined,
  withTitle: false,
  theme: 'auto',
  locale: 'en',
  labels: () => ({}),
  blocks: () => [],
  extensions: () => [],
  editorProps: () => ({}),
  slashMenu: true,
  slashCommands: undefined,
  bubbleMenu: true,
  blockHandle: true,
  lockedNodes: () => [],
  textColors: () => [...colorTokens],
  highlightColors: () => [...colorTokens],
  upload: undefined,
  uploadLimits: () => ({}),
  collaboration: undefined,
  transformPastedHTML: undefined,
  onLinkClick: undefined,
  teleportTo: 'body',
  zIndex: 1000,
})

const emit = defineEmits<{
  'update:modelValue': [value: JSONContent]
  'update:html': [value: string]
  'update:markdown': [value: string]
  'update:title': [value: string]
  ready: [editor: Editor]
  focus: [event: FocusEvent]
  blur: [event: FocusEvent]
  selection: [payload: SelectionPayload]
  transaction: [payload: TransactionPayload]
  'history-change': [state: HistoryState]
  'upload-error': [error: UploadError]
  error: [error: Error]
}>()

const instance = getCurrentInstance()
const editor = shallowRef<Editor | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const youtubeRange = ref<Range | null>(null)
const popoverTarget = shallowRef<PopoverTarget | null>(null)
const canUndo = ref(false)
const canRedo = ref(false)
const prefersDark = ref(false)
const empty = ref(true)
const pendingKind = ref<UploadKind>('image')
const pendingRange = ref<Range | undefined>(undefined)
let lastEmitted: JSONContent | null = null
let mediaQuery: MediaQueryList | null = null

const labels = computed(() => resolveLabels(props.locale, props.labels))
const commands = computed(() =>
  resolveCommands([...createDefaultCommands(labels.value), ...createBlockCommands(props.blocks, labels.value, props.locale)], props.slashCommands),
)
const themeClass = computed(() => {
  if (props.theme === 'auto') {
    return ''
  }
  const dark = props.theme === 'dark' || (props.theme === 'system' && prefersDark.value)
  return dark ? 'votion--dark' : 'votion--light'
})

provide(votionContextKey, {
  labels,
  locale: toRef(props, 'locale'),
  teleportTo: toRef(props, 'teleportTo'),
  zIndex: toRef(props, 'zIndex'),
  themeClass,
})

function hasListener(name: string): boolean {
  return !!instance?.vnode.props?.[name]
}

function readTitle(current: Editor): string {
  return current.state.doc.firstChild?.textContent ?? ''
}

function loadContent(current: Editor, content: JSONContent | string | null | undefined, format: 'json' | 'html' | 'markdown' = 'json') {
  const prepared = format === 'json' && content && typeof content === 'object' ? sanitizeContent(content, current.schema) : content
  const apply = (errorOnInvalidContent: boolean) =>
    current
      .chain()
      .command(({ tr }) => {
        tr.setMeta('addToHistory', false)
        return true
      })
      .setContent(prepared ?? '', {
        emitUpdate: false,
        errorOnInvalidContent,
        contentType: format === 'markdown' ? 'markdown' : undefined,
      } as never)
      .run()
  if (format !== 'json') {
    apply(false)
    lastEmitted = restoreContent(current.getJSON())
    empty.value = current.isEmpty
    return
  }
  try {
    apply(true)
  } catch (error) {
    emit('error', error instanceof Error ? error : new Error(String(error)))
    try {
      const repaired = getHTMLFromFragment(current.schema.nodeFromJSON(prepared).content, current.schema)
      current
        .chain()
        .command(({ tr }) => {
          tr.setMeta('addToHistory', false)
          return true
        })
        .setContent(repaired, { emitUpdate: false })
        .run()
    } catch (repairError) {
      emit('error', repairError instanceof Error ? repairError : new Error(String(repairError)))
    }
  }
  lastEmitted = restoreContent(current.getJSON())
  empty.value = current.isEmpty
}

function updateHistory(current: Editor) {
  const nextUndo = current.can().undo()
  const nextRedo = current.can().redo()
  if (nextUndo !== canUndo.value || nextRedo !== canRedo.value) {
    canUndo.value = nextUndo
    canRedo.value = nextRedo
    emit('history-change', { canUndo: nextUndo, canRedo: nextRedo })
  }
}

function emitContent(current: Editor) {
  empty.value = current.isEmpty
  const json = restoreContent(current.getJSON())
  lastEmitted = json
  emit('update:modelValue', json)
  emitDerived(current)
}

function emitDerived(current: Editor) {
  if (hasListener('onUpdate:html')) {
    emit('update:html', current.getHTML())
  }
  if (hasListener('onUpdate:markdown')) {
    emit('update:markdown', exportMarkdown(current))
  }
  if (props.withTitle) {
    emit('update:title', readTitle(current))
  }
}

function createEditor(previous: JSONContent | null) {
  const current = new Editor({
    extensions: createExtensions({
      labels: labels.value,
      blocks: props.blocks,
      withTitle: props.withTitle,
      placeholder: props.placeholder,
      lockedNodes: props.lockedNodes,
      collaboration: props.collaboration,
      upload: {
        handler: props.upload ?? null,
        limits: props.uploadLimits,
        onError: (error) => emit('upload-error', error),
      },
      slash: {
        items: () => commands.value,
        enabled: () => props.slashMenu,
        container: () => props.teleportTo,
        zIndex: () => props.zIndex,
      },
      onLinkClick: () => props.onLinkClick,
      extensions: props.extensions,
    }),
    editable: props.editable,
    autofocus: props.autofocus,
    enableContentCheck: true,
    editorProps: mergeEditorProps(
      {
        attributes: { class: 'votion-content', spellcheck: 'true' },
        transformPastedHTML: (html) => (props.transformPastedHTML ? props.transformPastedHTML(html) : html),
      },
      props.editorProps,
    ),
    onContentError: ({ error }) => emit('error', error),
    onTransaction: ({ editor: target, transaction }) => {
      emit('transaction', { origin: transactionOrigin(transaction), docChanged: transaction.docChanged })
      updateHistory(target as Editor)
    },
    onUpdate: ({ editor: target, transaction }) => {
      if (transaction.docChanged) {
        emitContent(target as Editor)
      }
    },
    onSelectionUpdate: ({ editor: target }) => {
      const { from, to, empty } = target.state.selection
      emit('selection', { from, to, empty })
    },
    onFocus: ({ event }) => emit('focus', event),
    onBlur: ({ event }) => emit('blur', event),
  })

  const ui = getUi(current)
  ui.uploadEnabled = !!props.upload
  ui.pickFiles = (kind, range) => {
    pendingKind.value = kind
    pendingRange.value = range
    if (fileInput.value) {
      fileInput.value.accept = kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : ''
      fileInput.value.value = ''
      fileInput.value.click()
    }
  }
  ui.togglePopover = (target) => {
    if (!target && !popoverTarget.value) {
      return
    }
    popoverTarget.value = target
    current.view.dispatch(current.state.tr.setMeta('votion:popover', true).setMeta('addToHistory', false))
  }
  ui.popoverPosition = () => popoverTarget.value?.getPos()
  ui.promptYoutube = (range) => {
    if (range) {
      current.chain().deleteRange(range).run()
    }
    const position = range?.from ?? current.state.selection.from
    youtubeRange.value = { from: position, to: position }
  }

  if (!props.collaboration) {
    loadContent(current, previous ?? props.modelValue)
  }
  current.view.dispatch(current.state.tr.setMeta('votion:init', true).setMeta('addToHistory', false))
  editor.value = current
  empty.value = current.isEmpty
  updateHistory(current)
  emitDerived(current)
  emit('ready', current)
}

function closePopover() {
  getUi(editor.value!)?.togglePopover?.(null)
}

async function detachEditor() {
  const current = editor.value
  popoverTarget.value = null
  editor.value = null
  await nextTick()
  current?.destroy()
}

function onFilesChosen(event: Event) {
  const current = editor.value
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files) : []
  if (!current || files.length === 0) {
    return
  }
  const range = pendingRange.value
  let position = current.state.selection.from
  if (range) {
    current.chain().focus().deleteRange(range).run()
    position = range.from
  }
  getUploader(current).insertFiles(files, position)
}

function onYoutubeSubmit(src: string) {
  const current = editor.value
  const range = youtubeRange.value
  youtubeRange.value = null
  if (!current || !range) {
    return
  }
  current.chain().focus().setTextSelection(range.from).setYoutubeVideo({ src }).run()
}

function onYoutubeCancel() {
  youtubeRange.value = null
  editor.value?.commands.focus()
}

const onSystemTheme = (event: MediaQueryListEvent) => {
  prefersDark.value = event.matches
}

onMounted(() => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    prefersDark.value = mediaQuery.matches
    mediaQuery.addEventListener('change', onSystemTheme)
  }
  createEditor(null)
})

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', onSystemTheme)
})

onUnmounted(() => {
  editor.value?.destroy()
  editor.value = null
})

const structureKey = computed(() =>
  [
    props.withTitle,
    props.locale,
    props.blocks.map((block) => block.name).join(','),
    props.extensions.map((extension) => extension.name).join(','),
    props.lockedNodes.join(','),
  ].join('|'),
)

watch(
  () => [structureKey.value, props.collaboration?.document, props.collaboration?.field, props.collaboration?.awareness] as const,
  async () => {
    const previous = editor.value && !props.collaboration ? restoreContent(editor.value.getJSON()) : null
    await detachEditor()
    createEditor(previous)
  },
)

watch(
  () => props.modelValue,
  (value) => {
    const current = editor.value
    if (!current || props.collaboration || value === lastEmitted) {
      return
    }
    if (value && lastEmitted && JSON.stringify(value) === JSON.stringify(lastEmitted)) {
      return
    }
    loadContent(current, value)
  },
)

watch(
  () => props.editable,
  (value) => editor.value?.setEditable(value, false),
)

watch(
  () => [props.upload, props.uploadLimits] as const,
  ([handler, limits]) => {
    if (!editor.value) {
      return
    }
    getUi(editor.value).uploadEnabled = !!handler
    getUploader(editor.value).configure({ handler: handler ?? null, limits })
  },
)

function setContent(content: JSONContent | string, options: { format?: 'json' | 'html' | 'markdown' } = {}) {
  const current = editor.value
  if (!current) {
    return
  }
  const format = options.format ?? (typeof content === 'string' ? 'html' : 'json')
  loadContent(current, content, format)
  emitContent(current)
}

defineExpose({
  get editor() {
    return editor.value
  },
  focus: (position?: import('../types').FocusPosition) => editor.value?.commands.focus(position),
  blur: () => editor.value?.commands.blur(),
  getJSON: () => (editor.value ? restoreContent(editor.value.getJSON()) : { type: 'doc', content: [] }),
  getHTML: () => editor.value?.getHTML() ?? '',
  getMarkdown: () => (editor.value ? exportMarkdown(editor.value) : ''),
  getText: () => editor.value?.getText() ?? '',
  setContent,
  clear: () => setContent({ type: 'doc', content: [{ type: 'paragraph' }] }),
  undo: () => editor.value?.chain().focus().undo().run(),
  redo: () => editor.value?.chain().focus().redo().run(),
  get canUndo() {
    return canUndo.value
  },
  get canRedo() {
    return canRedo.value
  },
})
</script>

<template>
  <div
    class="votion"
    :class="[themeClass, { 'votion--readonly': !editable, 'votion--with-title': withTitle, 'votion--with-handle': blockHandle && editable }]"
    :style="{ '--votion-z-index': zIndex }"
  >
    <slot name="toolbar" :editor="editor" :can-undo="canUndo" :can-redo="canRedo" />
    <template v-if="editor">
      <slot name="bubble-menu" :editor="editor">
        <BubbleMenu v-if="bubbleMenu && editable" :editor="editor" :commands="commands" :text-colors="textColors" :highlight-colors="highlightColors" />
      </slot>
      <BlockHandle v-if="blockHandle && editable" :editor="editor" :commands="commands" />
      <EditorContent :editor="editor" class="votion-editor" />
      <YoutubePrompt v-if="youtubeRange" :editor="editor" :range="youtubeRange" @submit="onYoutubeSubmit" @cancel="onYoutubeCancel" />
      <NodePopover v-if="popoverTarget && $slots['node-popover']" :editor="editor" :target="popoverTarget" @close="closePopover">
        <template #default="scope">
          <slot name="node-popover" v-bind="scope" />
        </template>
      </NodePopover>
      <slot v-if="empty" name="empty" :editor="editor" />
      <slot name="overlay" :editor="editor" />
    </template>
    <slot v-else name="loading" />
    <input ref="fileInput" class="votion-file-input" type="file" multiple tabindex="-1" aria-hidden="true" @change="onFilesChosen" />
  </div>
</template>
