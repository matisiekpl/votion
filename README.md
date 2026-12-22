<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/header-dark.svg"/>
    <source media="(prefers-color-scheme: light)" srcset="assets/header-light.svg"/>
    <img src="assets/header-light.svg" alt="votion" width="300"/>
  </picture>

<h3>Notion-style block editor for Vue 3</h3>
  <p>votion is a block editor built on Tiptap 3. Documents are plain JSON with a stable id on every block. Yjs handles realtime collaboration, and hosts add their own blocks with one function. Flutter has a twin, <a href="https://github.com/matisiekpl/fotion">fotion</a>, which reads and writes the same format.</p>

[![npm](https://img.shields.io/npm/v/votion?color=2383e2)](https://www.npmjs.com/package/votion)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883?logo=vuedotjs&logoColor=white)](https://vuejs.org)
[![Tiptap 3](https://img.shields.io/badge/Tiptap-3-000000?logo=tiptap&logoColor=white)](https://tiptap.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Yjs](https://img.shields.io/badge/Yjs-CRDT-f5a623)](https://yjs.dev)
[![CI](https://github.com/matisiekpl/votion/actions/workflows/ci.yml/badge.svg)](https://github.com/matisiekpl/votion/actions/workflows/ci.yml)
[![Bundle size](https://img.shields.io/bundlephobia/minzip/votion?label=minzip)](https://bundlephobia.com/package/votion)

  <p>
    <a href="https://matisiekpl.github.io/votion/"><strong>Live demo</strong></a> •
    <a href="#-features">Features</a> •
    <a href="#-installation">Installation</a> •
    <a href="#-usage">Usage</a> •
    <a href="#️-single-line-field">Single-line field</a> •
    <a href="#-custom-blocks">Custom blocks</a> •
    <a href="#-collaboration">Collaboration</a> •
    <a href="#-development">Development</a> •
    <a href="#-license">License</a>
  </p>

<a href="https://matisiekpl.github.io/votion/"><img src="assets/screenshot.png" alt="votion editor" width="800"/></a>

</div>

## ✨ Features

- **Blocks**: text, headings 1–6, bulleted, numbered and to-do lists, toggle, quote, callout, code, divider, image, video, file and YouTube.
- **Custom blocks**: `defineBlock()` adds atom, inline and nested blocks rendered by a Vue component.
- **Slash menu**: search ignores case and diacritics, and hosts add or replace items.
- **Markdown shortcuts**: `#`–`######`, `-`, `1.`, `[]`, `- [ ]`, `- [x]`, `>` (toggle), `"` or `|` (quote), ` ``` ` and `---` create blocks while typing.
- **Block selection**: a drag across blocks, `Mod-A`, the block grip and a click on media select whole blocks. With a title, `Mod-A` selects the title or the content, depending on where the caret is.
- **Bubble menu**: bold, italic, underline, strike, code, links (`Mod-K`), text and background colors.
- **Block handle**: adds, drags, duplicates, moves and deletes blocks and changes their type or color. `Alt+Shift+↑/↓` moves a block.
- **Mentions**: `createMention()` adds an `@` list with groups and chips. `emptyText` replaces the text of an empty list.
- **Dates**: `@today`, `@tomorrow`, weekday names and typed dates insert a date chip, and a click on the chip opens a calendar with an optional time.
- **Single-line field**: `VotionInline` edits one formatted line limited to text, chosen mention groups or both.
- **Document fields**: the `header` slot places host components between the title and the content.
- **Uploads**: an upload box with drag and drop, progress and cancelling.
- **Callout icons**: an emoji picker with search, recent emoji and categories.
- **Collaboration**: realtime editing on Yjs with named carets and undo of local changes.
- **Themes**: light, dark and system.
- **Translations**: English and Polish, with every label replaceable.

---

## 📦 Installation

```bash
yarn add votion @tiptap/core @tiptap/pm @tiptap/vue-3 vue yjs y-protocols
```

```ts
import 'votion/style.css'
```

`@tiptap/*`, `vue`, `yjs` and `y-protocols` are peer dependencies. `yarn add github:matisiekpl/votion` installs the latest `main`; the package builds itself on install.

## 🚀 Usage

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { VotionEditor, type JSONContent, type UploadHandler } from 'votion'

const content = ref<JSONContent | null>(null)

const upload: UploadHandler = async (file, { onProgress, signal }) => {
  const url = await sendToStorage(file, { onProgress, signal })
  return { src: url, name: file.name, size: file.size, mimeType: file.type }
}
</script>

<template>
  <VotionEditor v-model="content" with-title locale="pl" theme="system" :upload="upload" />
</template>
```

`v-model` carries Tiptap JSON. A value set by the parent replaces the content without an undo entry.

## ✏️ Single-line field

```vue
<VotionInline v-model="diagnoses" placeholder="Empty" :extensions="[terms]" :allow="{ mentionGroups: ['disease'] }" @submit="save" />
<VotionInline v-model="drugs" placeholder="Empty" :extensions="[terms]" :allow="{ text: false, mentionGroups: ['drug'] }" @submit="save" />
```

- **One line**: `Enter` emits `submit` with the JSON and leaves the field. Pasted lines are joined with spaces.
- **Formatting**: the bubble menu offers marks, links and colors.
- **`allow.mentionGroups`**: the mention list shows only items whose `group` is listed; `[]` turns mentions off.
- **`allow.text: false`**: typing searches mentions without `@`, and text that did not become a chip is removed on `Enter` and on blur.
- **`allow.dates`**: `false` hides dates; `{ text: false, mentionGroups: [], dates: true }` accepts dates only.
- **Props**: `modelValue`, `editable`, `autofocus`, `placeholder`, `allow`, `dateMentions`, `blocks`, `extensions`, `bubbleMenu`, `textColors`, `highlightColors`, `onLinkClick`, `theme`, `locale`, `labels`, `teleportTo`, `zIndex`.
- **Events**: `update:modelValue`, `submit`, `focus`, `blur`, `ready`.

## 🧩 Custom blocks

```ts
import { defineBlock } from 'votion'
import RecorderView from './RecorderView.vue'

export const Recorder = defineBlock({
  name: 'recorder',
  component: RecorderView,
  placement: 'pinned-end',
  sticky: 'bottom',
  locked: true,
})

export const Person = defineBlock({
  name: 'person',
  kind: 'inline',
  attrs: {
    personId: { default: null, type: 'string' },
    name: { default: '' },
    status: { default: 'suggested' },
  },
  component: PersonChip,
  renderText: (attributes) => `@${attributes.name}`,
  slash: { title: { en: 'Person', pl: 'Osoba' }, keywords: ['mention'], onInsert: ({ insert }) => insert({ status: 'suggested' }) },
})
```

```vue
<script setup lang="ts">
import { useBlock } from 'votion'

const block = useBlock()
</script>

<template>
  <button @click="block.popover.toggle()">{{ block.attrs.value.name }}</button>
</template>
```

The host renders the popover in the `#node-popover` slot. It opens under the node and closes on `Esc`, an outside click or when the node disappears:

```vue
<VotionEditor v-model="content" :blocks="[Person]">
  <template #node-popover="{ type, attrs, update, remove, close }">
    <PersonPopover v-if="type === 'person'" :attrs="attrs" @confirm="update({ status: 'confirmed' }); close()" @remove="remove()" />
  </template>
</VotionEditor>
```

Blocks are passed as `:blocks="[Recorder, Person]"`, and every client of a shared document registers the same blocks.

When a node has no registered block:
- **Without collaboration**: the node is shown as an `unsupported` placeholder and returned unchanged in `v-model`.
- **With collaboration**: that client stays read-only and emits `error`, and the shared document is not modified.

| `defineBlock` option | Description |
|---|---|
| `name` | camelCase node name stored in JSON |
| `kind` | `'block'` (default) or `'inline'` |
| `content` | `'none'` for an atom (default), `'inline'` for editable text, `'blocks'` for nested blocks |
| `attrs` | `{ name: { default, type? } }`, where `type` is `string`, `number`, `boolean` or `json` and controls the HTML encoding |
| `component` | Vue node view that reads its context through `useBlock()` |
| `placement` | `'flow'`, `'pinned-start'` or `'pinned-end'`; a pinned block is single, inserted when missing and kept next to an editable paragraph |
| `pinnedNeighbour` | the block can stand next to a pinned block in place of the editable paragraph |
| `sticky` | `false`, `'top'` or `'bottom'` |
| `locked` | user edits cannot delete or drag the block; the node API can |
| `draggable`, `selectable` | ProseMirror flags |
| `stopEvent` | `(event) => boolean`; events the block handles itself. Atoms stop every event by default |
| `slash` | slash menu entry with `title`, `description`, `icon`, `keywords`, `group` and `onInsert`; `title` and `description` accept a string or `{ en, pl, … }` |
| `menu` | extra block menu actions `{ id, label, icon, run }`; `label` accepts a string or `{ en, pl, … }` |
| `renderText`, `markdown.serialize`, `html.tag` | plain text, markdown and HTML output |

`useBlock()` returns:
- `attrs`, `node`, `selected`, `editable` and `editor`
- `remote`, which is true when the last change came from another device
- `update(attrs, { history })`, `remove()` and `replaceWith(content)`
- `upload(file, kind)`, which returns `{ progress, promise, abort }`
- `popover.open()`, `popover.close()`, `popover.toggle()` and `popover.isOpen`, which drive the `#node-popover` slot

### Node API

| Function | Description |
|---|---|
| `findNodes(editor, type?, predicate?)` | every matching node with its position |
| `findNodeById(editor, id, attribute = 'id')` | first node whose attribute equals `id` |
| `updateNodeAttrsById` / `updateNodesAttrs` | updates attributes of one node, or of many nodes in a single transaction |
| `insertBefore` / `insertAfter` / `insertAtEnd` | inserts next to an anchor, or at the end before a pinned-end block |
| `replaceNodeById` / `deleteNodeById` | replaces or removes a node, locked ones included |
| `commitNodeById` | swaps a live block for its final content: the removal stays out of history and the insertion is one undo step |
| `focusNode` / `getNodeRect` | selects or scrolls to a node, or returns its bounding box |

Every function accepts `{ history: false }` and `{ meta }`, and none of them needs editor focus.

## 🤝 Collaboration

```vue
<VotionEditor
  :collaboration="{
    document: ydoc,
    awareness: provider.awareness,
    field: 'visit',
    user: { name: 'Anna', color: '#2383e2', kind: 'PHONE' },
    synced: isSynced,
  }"
/>
```

- **Transport**: the host moves Yjs updates over its own connection.
- **Initial sync**: `synced` (a boolean or a `Ref<boolean>`) delays block id assignment until the initial state arrives.
- **Carets**: `renderCaretLabel(user)` replaces the default label, which reads `Anna · PHONE`.
- **Document switch**: passing a different `document` recreates the editor and drops the undo history.
- **Without collaboration**: `v-model`, prosemirror-history and the same undo rules apply.

## ↩️ Undo/redo

The same rules apply with and without collaboration:

- **Typing**: keystrokes less than 500 ms apart form one step. `Enter`, any other change to the block structure and typing in another block start a new step, so undo removes one line at a time.
- **Single steps**: each of these is one undo step: a slash command together with its `/query`, turning a block into another type, a color change, a block move, duplicating or deleting a block, a paste, a mention, an uploaded file and a checkbox toggle.
- **Input rules**: `Backspace` right after an input rule reverts it.
- **Kept out of history**: `v-model` updates, `setContent`, pinned block placement, id assignment, upload placeholders and edits made with `{ history: false }`.
- **With collaboration**: undo reverts only local changes. Remote edits to the same text are kept.
- **Selection**: after undo or redo, the selection returns to the changed block.
- **Redo**: a new change clears the redo stack.
- **Uploads**: an upload that finishes after its anchor was undone or deleted is inserted at the mapped position, and its placeholder does not come back on undo.
- **Concurrent moves**: a block move keeps the block `id`. A concurrent edit inside a moved block can land in the neighbouring block.
- **Toggles**: the open or closed state of a toggle is local to the device and is not stored.

## 🎨 Theming and i18n

- **Theme**: `theme` accepts `auto` (follows a `.dark` class on an ancestor), `light`, `dark` or `system`.
- **Colors**: colors are stored as tokens (`default`, `gray`, `brown`, `orange`, `yellow`, `green`, `blue`, `purple`, `pink`, `red`), and `textColors` and `highlightColors` limit the pickers.
- **Labels**: `locale` is `en` or `pl`, and `labels` overrides single strings.
- **Popups**: `teleportTo` and `zIndex` place menus above host dialogs.

## 📚 API

| Prop | Default | Description |
|---|---|---|
| `modelValue` | `null` | Tiptap JSON |
| `editable` | `true` | reactive |
| `withTitle` | `false` | the first block is a heading used as the title (`update:title`) |
| `placeholder` | labels | string, `{ title, heading, paragraph }` or a function |
| `blocks` | `[]` | `defineBlock()` results |
| `extensions` | `[]` | Tiptap extensions; one with the same name replaces the default |
| `slashCommands` | defaults | an array, or a function of the defaults |
| `slashMenu`, `bubbleMenu`, `blockHandle` | `true` | UI switches |
| `dateMentions` | `true` | dates in the `@` list and the `date` chip with a calendar |
| `lockedNodes` | `[]` | node names that cannot be deleted or dragged |
| `upload`, `uploadLimits` | none, 20 MB images / 500 MB videos / 100 MB files | upload handler, size limits and accepted MIME types |
| `collaboration` | none | see above |
| `transformPastedHTML`, `onLinkClick` | none | paste hook, and a link click handler that can call `preventDefault()` |
| `editorProps` | `{}` | merged with the defaults, including `class` and DOM event handlers |

| Event | Payload |
|---|---|
| `update:modelValue` | JSON |
| `update:html`, `update:markdown`, `update:title` | string; HTML and markdown are computed only when a listener exists |
| `ready`, `focus`, `blur`, `selection` | editor, event, `{ from, to, empty }` |
| `transaction` | `{ origin: 'local' \| 'remote', docChanged }` |
| `history-change` | `{ canUndo, canRedo }` |
| `upload-error` | `{ file, kind: 'image' \| 'video' \| 'file', reason: 'too-large' \| 'not-accepted' \| 'failed' \| 'aborted' }` |
| `error` | invalid or unknown content; the content is repaired or kept, never emptied |

Exposed: `editor`, `focus()`, `blur()`, `getJSON()`, `getHTML()`, `getMarkdown()`, `getText()`, `setContent(content, { format })`, `clear()`, `undo()`, `redo()`, `canUndo`, `canRedo`.

Slots: `header` (between the title and the content, or at the top without a title), `toolbar`, `bubble-menu`, `node-popover` (`{ node, type, attrs, editor, update, remove, close }`), `overlay`, `empty`, `loading`.

Commands added to Tiptap: `moveBlockUp`, `moveBlockDown`, `duplicateBlock`, `deleteBlock`, `setTextColor`, `setHighlight`, `setVideo`. `exportMarkdown(editor)` returns markdown without `&nbsp;` placeholders for empty lines.

## 🛠 Development

```bash
yarn            # install
yarn dev        # demo on http://localhost:5199
yarn test       # unit tests (Vitest)
yarn test:e2e   # behaviour tests (Playwright, starts the demo)
yarn typecheck && yarn lint && yarn build
yarn test:types # package types as a consumer sees them, after build
```

## 📄 License

[MIT](LICENSE) © Mateusz Woźniak
