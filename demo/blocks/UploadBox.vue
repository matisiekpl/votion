<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { useBlock, type UploadTask } from '../../src'

const block = useBlock()
const task = shallowRef<UploadTask | null>(null)
const error = ref('')
const dragging = ref(false)

async function handle(file: File | undefined) {
  if (!file) {
    return
  }
  error.value = ''
  const current = block.upload(file, 'file')
  task.value = current
  try {
    const result = await current.promise
    block.replaceWith({ type: 'file', attrs: { src: result.src, name: result.name ?? file.name, size: file.size, mimeType: file.type } })
  } catch {
    error.value = 'Upload failed'
    task.value = null
  }
}

function onDrop(event: DragEvent) {
  dragging.value = false
  handle(event.dataTransfer?.files[0])
}

function onChange(event: Event) {
  handle((event.target as HTMLInputElement).files?.[0])
}
</script>

<template>
  <label class="demo-upload" :class="{ 'demo-upload--dragging': dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent.stop="onDrop">
    <input type="file" class="demo-upload__input" data-testid="upload-box-input" @change="onChange" />
    <span v-if="task">Uploading… {{ Math.round(task.progress.value * 100) }}%</span>
    <span v-else-if="error" class="demo-upload__error">{{ error }}</span>
    <span v-else>Drop a file here or click to choose</span>
  </label>
</template>
