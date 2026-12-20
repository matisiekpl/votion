<script setup lang="ts">
import { Editor, EditorContent } from '@tiptap/vue-3'
import type { JSONContent } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { computed, onMounted, onUnmounted, provide, ref, shallowRef, toRef, watch } from 'vue'
import type { FocusPosition, VotionInlineProps } from '../types'
import { Highlight, TextColor, VotionLink } from '../extensions/marks'
import { LinkClick } from '../extensions/linkClick'
import { InlineField } from '../extensions/inline'
import { dateMentionExtensions } from '../extensions/mention'
import { DateMention } from '../blocks/builtin'
import { sanitizeContent } from '../format/sanitize'
import { resolveLabels } from '../i18n'
import { colorTokens } from '../colors'
import { votionContextKey } from './context'
import { useThemeClass } from './theme'
import BubbleMenu from './BubbleMenu.vue'
import DatePicker from './DatePicker.vue'
import { useFloating } from '../floating/useFloating'
import { useDismiss } from '../floating/useDismiss'

const props = withDefaults(defineProps<VotionInlineProps>(), {
  modelValue: null,
  editable: true,
  autofocus: false,
  placeholder: '',
  allow: () => ({}),
  dateMentions: true,
  blocks: () => [],
  theme: 'auto',
  locale: 'en',
  labels: () => ({}),
  extensions: () => [],
  bubbleMenu: true,
  textColors: () => [...colorTokens],
  highlightColors: () => [...colorTokens],
  onLinkClick: undefined,
  teleportTo: 'body',
  zIndex: 1000,
})

const emit = defineEmits<{
  'update:modelValue': [value: JSONContent]
  submit: [value: JSONContent]
  focus: [event: FocusEvent]
  blur: [event: FocusEvent]
  ready: [editor: Editor]
}>()

const editor = shallowRef<Editor | null>(null)
const labels = computed(() => resolveLabels(props.locale, props.labels))
const root = ref<HTMLElement | null>(null)
const picker = ref<HTMLElement | null>(null)
const pickerOpen = ref(false)
const datesOnly = computed(() => props.dateMentions && props.allow.text === false && props.allow.mentionGroups?.length === 0 && props.allow.dates !== false)
const floatingStyle = useFloating(root, picker, { placement: 'bottom-start', offset: 6 })
useDismiss(pickerOpen, () => [root.value, picker.value])

function openPicker() {
  if (datesOnly.value && props.editable && editor.value?.isEmpty) {
    pickerOpen.value = true
  }
}

function onPick(value: { date: string; time: string | null }) {
  pickerOpen.value = false
  editor.value?.chain().setContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'date', attrs: value }] }] }).blur().run()
}
const themeClass = useThemeClass(() => props.theme)

provide(votionContextKey, {
  labels,
  locale: toRef(props, 'locale'),
  teleportTo: toRef(props, 'teleportTo'),
  zIndex: toRef(props, 'zIndex'),
  themeClass,
})

let lastEmitted: JSONContent | null = null

function loadContent(current: Editor, value: JSONContent | null) {
  current.commands.setContent(value ? sanitizeContent(value, current.schema) : '', { emitUpdate: false })
  lastEmitted = current.getJSON()
}

function createEditor() {
  const current = new Editor({
    extensions: [
      Document.extend({ content: 'paragraph' }),
      StarterKit.configure({
        document: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        codeBlock: false,
        heading: false,
        horizontalRule: false,
        hardBreak: false,
        dropcursor: false,
        gapcursor: false,
        trailingNode: false,
        link: false,
      }),
      VotionLink,
      TextColor,
      Highlight,
      LinkClick.configure({ onLinkClick: () => props.onLinkClick }),
      Placeholder.configure({ placeholder: () => props.placeholder }),
      InlineField.configure({
        allow: () => props.allow,
        onSubmit: () => emit('submit', current.getJSON()),
      }),
      DateMention.extension,
      ...props.blocks.filter((block) => block.definition.kind === 'inline').map((block) => block.extension),
      ...props.extensions,
      ...dateMentionExtensions(props.extensions, { enabled: () => props.dateMentions, locale: () => props.locale, labels: () => labels.value }),
    ],
    editable: props.editable,
    injectCSS: false,
    autofocus: props.autofocus,
    editorProps: { attributes: { class: 'votion-content votion-inline__content', spellcheck: 'true' } },
    onUpdate: ({ transaction }) => {
      if (transaction.docChanged) {
        pickerOpen.value = pickerOpen.value && current.isEmpty
        lastEmitted = current.getJSON()
        emit('update:modelValue', lastEmitted)
      }
    },
    onFocus: ({ event }) => {
      openPicker()
      emit('focus', event)
    },
    onBlur: ({ event }) => emit('blur', event),
  })
  loadContent(current, props.modelValue)
  editor.value = current
  emit('ready', current)
}

onMounted(createEditor)

watch(
  () => props.modelValue,
  (value) => {
    const current = editor.value
    if (current && value !== lastEmitted && JSON.stringify(value) !== JSON.stringify(lastEmitted)) {
      loadContent(current, value)
    }
  },
)

watch(
  () => props.editable,
  (value) => editor.value?.setEditable(value, false),
)

defineExpose({
  get editor() {
    return editor.value
  },
  focus: (position?: FocusPosition) => editor.value?.commands.focus(position),
  blur: () => editor.value?.commands.blur(),
  getJSON: () => editor.value?.getJSON() ?? { type: 'doc', content: [] },
  getText: () => editor.value?.getText() ?? '',
})

onUnmounted(() => {
  editor.value?.destroy()
  editor.value = null
})
</script>

<template>
  <div ref="root" class="votion votion-inline" :class="[themeClass, { 'votion--readonly': !editable }]" :style="{ '--votion-z-index': zIndex }" @mousedown="openPicker">
    <template v-if="editor">
      <BubbleMenu v-if="bubbleMenu && editable" :editor="editor" :commands="[]" :text-colors="textColors" :highlight-colors="highlightColors" />
      <EditorContent :editor="editor" class="votion-editor" />
      <Teleport v-if="pickerOpen" :to="teleportTo">
        <div
          ref="picker"
          class="votion votion-floating votion-date-popover"
          :class="themeClass"
          :style="{ left: floatingStyle.left, top: floatingStyle.top, visibility: floatingStyle.visibility, zIndex }"
        >
          <DatePicker :date="null" :time="null" @change="onPick" @clear="pickerOpen = false" />
        </div>
      </Teleport>
    </template>
  </div>
</template>
