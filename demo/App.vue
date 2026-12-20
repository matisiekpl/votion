<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue'
import { VotionEditor, VotionInline, connectLocalPeers, createLocalPeer, createMention, type JSONContent, type Theme, type UploadError } from '../src'
import { demoBlocks } from './blocks'
import { initialContent } from './content'
import { demoResolveMedia, demoUpload } from './upload'
import { people } from './people'
import PersonPopover from './PersonPopover.vue'

type EditorHandle = InstanceType<typeof VotionEditor> & { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void; getMarkdown: () => string }

const peopleMention = createMention({
  name: 'person',
  char: '@',
  allowSpaces: true,
  items: async (query) => {
    await new Promise((resolve) => setTimeout(resolve, 80))
    const normalized = query.toLowerCase()
    return people.filter((item) => item.label.toLowerCase().includes(normalized)).slice(0, 8)
  },
  node: 'person',
  attributes: (item) => ({ personId: item.id, name: item.label, status: 'suggested' }),
  placeholder: 'Person or team',
})

const extensions = [peopleMention]
const themeKey = 'votion-demo-theme'
const localeKey = 'votion-demo-locale'
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
const prefersDark = ref(colorScheme.matches)
const theme = ref<Theme>((localStorage.getItem(themeKey) as Theme | null) ?? 'system')
const locale = ref<'en' | 'pl'>(localStorage.getItem(localeKey) === 'pl' ? 'pl' : 'en')
const editable = ref(true)
const content = ref<JSONContent>(initialContent)
const markdown = ref('')
const errors = ref<string[]>([])
const main = shallowRef<EditorHandle | null>(null)
const left = shallowRef<EditorHandle | null>(null)
const right = shallowRef<EditorHandle | null>(null)

const peerA = createLocalPeer()
const peerB = createLocalPeer()
const disconnect = connectLocalPeers([peerA, peerB])
onBeforeUnmount(disconnect)

const collaborationA = { document: peerA.document, awareness: peerA.awareness, field: 'demo', user: { name: 'Anna', color: '#2383e2', kind: 'WEB' } }
const collaborationB = { document: peerB.document, awareness: peerB.awareness, field: 'demo', user: { name: 'Anna', color: '#d9730d', kind: 'PHONE' } }

const json = computed(() => JSON.stringify(content.value, null, 2))
const fields = [
  { id: 'note', label: 'Note', allow: { mentionGroups: [], dates: false } },
  { id: 'owner', label: 'Owner', allow: { text: false, mentionGroups: ['People'], dates: false } },
  { id: 'due', label: 'Due', allow: { text: false, mentionGroups: [], dates: true } },
  { id: 'reviewers', label: 'Reviewers', allow: {} },
]
const fieldValues = ref<Record<string, JSONContent | null>>({ note: null, owner: null, due: null, reviewers: null })
const submitted = ref('')
const visit = ref<JSONContent>({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Visit' }] }, { type: 'paragraph' }] })
const dark = computed(() => theme.value === 'dark' || (theme.value !== 'light' && prefersDark.value))

const onColorSchemeChange = (event: MediaQueryListEvent) => {
  prefersDark.value = event.matches
}
colorScheme.addEventListener('change', onColorSchemeChange)
onBeforeUnmount(() => colorScheme.removeEventListener('change', onColorSchemeChange))
watch(theme, (value) => localStorage.setItem(themeKey, value))
watch(locale, (value) => localStorage.setItem(localeKey, value))
watchEffect(() => document.documentElement.classList.toggle('dark', dark.value))

function onUploadError(error: UploadError) {
  errors.value = [`${error.file.name}: ${error.reason}`, ...errors.value].slice(0, 3)
}
</script>

<template>
  <div class="demo" :class="{ 'demo--dark': dark }">
    <header class="demo__header">
      <strong class="demo__logo">votion</strong>
      <label class="demo-control">Theme <select v-model="theme" class="demo-select" data-testid="theme"><option>auto</option><option>light</option><option>dark</option><option>system</option></select></label>
      <label class="demo-control">Locale <select v-model="locale" class="demo-select" data-testid="locale"><option>en</option><option>pl</option></select></label>
      <label class="demo-control demo-switch"><input v-model="editable" type="checkbox" data-testid="editable" /><span class="demo-switch__track" />Editable</label>
    </header>

    <section class="demo__section" data-testid="main-section">
      <div class="demo__toolbar">
        <h2>Editor</h2>
        <button type="button" class="demo-button" data-testid="main-undo" :disabled="!main?.canUndo" @click="main?.undo()">Undo</button>
        <button type="button" class="demo-button" data-testid="main-redo" :disabled="!main?.canRedo" @click="main?.redo()">Redo</button>
      </div>
      <div class="demo__grid">
        <div class="demo__editor" data-testid="main-editor">
          <VotionEditor
            ref="main"
            v-model="content"
            with-title
            :theme="theme"
            :locale="locale"
            :editable="editable"
            :blocks="demoBlocks"
            :extensions="extensions"
            :upload="demoUpload"
            :resolve-media="demoResolveMedia"
            @update:markdown="markdown = $event"
            @upload-error="onUploadError"
          >
            <template #node-popover="{ type, attrs, update, remove, close }">
              <PersonPopover v-if="type === 'person'" :attrs="attrs" :update="update" :remove="remove" :close="close" />
            </template>
          </VotionEditor>
        </div>
        <aside class="demo__aside">
          <p v-for="error in errors" :key="error" class="demo__error" data-testid="upload-error">{{ error }}</p>
          <details open>
            <summary>Markdown</summary>
            <pre data-testid="markdown">{{ markdown }}</pre>
          </details>
          <details>
            <summary>JSON</summary>
            <pre data-testid="json">{{ json }}</pre>
          </details>
        </aside>
      </div>
    </section>

    <section class="demo__section" data-testid="inline-section">
      <div class="demo__toolbar">
        <h2>Document fields</h2>
        <span class="demo__hint" data-testid="inline-submitted">{{ submitted }}</span>
      </div>
      <div class="demo__editor" data-testid="visit-editor">
        <VotionEditor v-model="visit" with-title :theme="theme" :locale="locale" :editable="editable" :blocks="demoBlocks" :extensions="extensions">
          <template #header>
            <div class="demo__fields">
              <div v-for="field in fields" :key="field.id" class="demo__field" :data-testid="`field-${field.id}`">
                <span class="demo__field-label">{{ field.label }}</span>
                <VotionInline
                  v-model="fieldValues[field.id]"
                  placeholder="Empty"
                  :allow="field.allow"
                  :theme="theme"
                  :locale="locale"
                  :editable="editable"
                  :blocks="demoBlocks"
                  :extensions="extensions"
                  @submit="submitted = `${field.label}: ${$event.content?.[0]?.content?.length ?? 0} nodes`"
                />
              </div>
            </div>
          </template>
        </VotionEditor>
      </div>
    </section>

    <section class="demo__section" data-testid="collaboration-section">
      <div class="demo__toolbar">
        <h2>Collaboration</h2>
        <span class="demo__hint">Two editors bound to two Y.Doc instances synced in memory.</span>
      </div>
      <div class="demo__pair">
        <div class="demo__editor" data-testid="peer-a">
          <div class="demo__peer-bar">
            <span>WEB</span>
            <button type="button" class="demo-button demo-button--small" data-testid="peer-a-undo" :disabled="!left?.canUndo" @click="left?.undo()">Undo</button>
            <button type="button" class="demo-button demo-button--small" data-testid="peer-a-redo" :disabled="!left?.canRedo" @click="left?.redo()">Redo</button>
          </div>
          <VotionEditor ref="left" :theme="theme" :locale="locale" :blocks="demoBlocks" :extensions="extensions" :upload="demoUpload" :collaboration="collaborationA">
            <template #node-popover="{ type, attrs, update, remove, close }">
              <PersonPopover v-if="type === 'person'" :attrs="attrs" :update="update" :remove="remove" :close="close" />
            </template>
          </VotionEditor>
        </div>
        <div class="demo__editor" data-testid="peer-b">
          <div class="demo__peer-bar">
            <span>PHONE</span>
            <button type="button" class="demo-button demo-button--small" data-testid="peer-b-undo" :disabled="!right?.canUndo" @click="right?.undo()">Undo</button>
            <button type="button" class="demo-button demo-button--small" data-testid="peer-b-redo" :disabled="!right?.canRedo" @click="right?.redo()">Redo</button>
          </div>
          <VotionEditor ref="right" :theme="theme" :locale="locale" :blocks="demoBlocks" :extensions="extensions" :upload="demoUpload" :collaboration="collaborationB">
            <template #node-popover="{ type, attrs, update, remove, close }">
              <PersonPopover v-if="type === 'person'" :attrs="attrs" :update="update" :remove="remove" :close="close" />
            </template>
          </VotionEditor>
        </div>
      </div>
    </section>
  </div>
</template>
