<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useBlock } from './BlockView'
import { useLabels, useVotionContext } from '../components/context'
import { IconFileUpload, IconImage, IconVideo, IconYoutube } from '../components/icons'
import { getUi } from '../extensions/ui'
import { getUploader, type UploadTask } from '../extensions/upload'
import { useFloating } from '../floating/useFloating'
import type { UploadKind } from '../types'

const youtubePattern = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com\/(watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)[\w-]+/i

const block = useBlock()
const labels = useLabels()
const context = useVotionContext()

const box = ref<HTMLElement | null>(null)
const popover = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const linkInput = ref<HTMLInputElement | null>(null)
const link = ref('')
const invalid = ref(false)
const open = ref(false)
const dragging = ref(false)
const task = shallowRef<{ name: string; upload: UploadTask } | null>(null)

const kind = computed<UploadKind | 'youtube'>(() => block.attrs.value.kind ?? 'file')
const youtube = computed(() => kind.value === 'youtube')
const uploadEnabled = computed(() => getUi(block.editor).uploadEnabled)
const icon = computed(() => (youtube.value ? IconYoutube : kind.value === 'image' ? IconImage : kind.value === 'video' ? IconVideo : IconFileUpload))
const title = computed(() => (youtube.value ? labels.embedYoutubeTitle : kind.value === 'image' ? labels.uploadImageTitle : kind.value === 'video' ? labels.uploadVideoTitle : labels.uploadFileTitle))
const accept = computed(() => (kind.value === 'image' ? 'image/*' : kind.value === 'video' ? 'video/*' : ''))
const progress = computed(() => Math.round((task.value?.upload.progress.value ?? 0) * 100))
const floatingStyle = useFloating(box, popover, { placement: 'bottom', offset: 6 })

watch(
  () => floatingStyle.value.visibility,
  (visibility) => {
    if (visibility === 'visible' && youtube.value) {
      linkInput.value?.focus()
    }
  },
  { flush: 'post' },
)

function show() {
  if (!block.editable.value || (!youtube.value && !uploadEnabled.value) || task.value) {
    return
  }
  open.value = true
}

function hide() {
  open.value = false
}

function chooseFile() {
  if (fileInput.value) {
    fileInput.value.value = ''
    fileInput.value.click()
  }
}

function startUpload(file: File) {
  const uploadKind = kind.value
  if (uploadKind === 'youtube') {
    return
  }
  hide()
  block.editor.view.focus()
  const upload = block.upload(file, uploadKind)
  task.value = { name: file.name, upload }
  upload.promise
    .then((result) => block.replaceWith(getUploader(block.editor).createContent(uploadKind, result, file)))
    .catch(() => {
      task.value = null
    })
}

function embed() {
  const value = link.value.trim()
  if (!youtubePattern.test(value)) {
    invalid.value = true
    return
  }
  hide()
  block.editor.view.focus()
  block.replaceWith({ type: 'youtube', attrs: { src: /^https?:\/\//i.test(value) ? value : `https://${value}` } })
}

function onFileChosen(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) {
    startUpload(file)
  }
}

function onDrop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file && uploadEnabled.value && block.editable.value && !task.value) {
    startUpload(file)
  }
}

function onOutsidePointer(event: PointerEvent) {
  const target = event.target as Node
  if (open.value && !box.value?.contains(target) && !popover.value?.contains(target)) {
    hide()
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (open.value && event.key === 'Escape') {
    event.preventDefault()
    hide()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutsidePointer, true)
  document.addEventListener('keydown', onKeyDown, true)
  const ui = getUi(block.editor)
  if (ui.pendingUpload && ui.pendingUpload === block.attrs.value.id) {
    ui.pendingUpload = null
    show()
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  document.removeEventListener('keydown', onKeyDown, true)
})
</script>

<template>
  <div
    ref="box"
    class="votion-media-upload"
    :class="{ 'votion-media-upload--dragging': dragging, 'votion-media-upload--busy': task }"
    :data-kind="kind"
    role="button"
    tabindex="-1"
    @mousedown.prevent
    @click="open ? hide() : show()"
    @dragover.prevent="dragging = uploadEnabled && !youtube"
    @dragleave="dragging = false"
    @drop.prevent="onDrop"
  >
    <component :is="icon" :size="24" :stroke-width="1.5" class="votion-media-upload__icon" />
    <template v-if="task">
      <span class="votion-media-upload__title">{{ labels.uploading }} {{ task.name }}</span>
      <span class="votion-upload__bar"><span class="votion-upload__fill" :style="{ width: `${progress}%` }" /></span>
      <button type="button" class="votion-upload__cancel" @click.stop="task.upload.abort()">{{ labels.cancel }}</button>
    </template>
    <span v-else class="votion-media-upload__title">{{ dragging ? labels.dropFile : title }}</span>
    <input v-if="!youtube" ref="fileInput" class="votion-file-input" type="file" :accept="accept" tabindex="-1" aria-hidden="true" @change="onFileChosen" />
  </div>
  <Teleport v-if="open" :to="context?.teleportTo.value ?? 'body'">
    <div
      ref="popover"
      class="votion votion-floating votion-media-popover"
      :class="context?.themeClass.value"
      :style="{ left: floatingStyle.left, top: floatingStyle.top, visibility: floatingStyle.visibility, zIndex: context?.zIndex.value }"
      data-testid="media-upload-popover"
    >
      <form v-if="youtube" class="votion-media-popover__form" novalidate @submit.prevent="embed">
        <input ref="linkInput" v-model="link" class="votion-input" type="url" :placeholder="labels.youtubePlaceholder" :aria-invalid="invalid" @input="invalid = false" />
        <p v-if="invalid" class="votion-media-popover__error" role="alert">{{ labels.youtubeInvalid }}</p>
        <button type="submit" class="votion-button votion-media-popover__action">{{ labels.youtubeEmbed }}</button>
      </form>
      <button v-else type="button" class="votion-button votion-media-popover__action" @click="chooseFile">{{ labels.chooseFile }}</button>
    </div>
  </Teleport>
</template>
