<script setup lang="ts">
import { NodeViewContent } from '@tiptap/vue-3'
import { useBlock } from '../../src'

const block = useBlock()
const roles = ['host', 'guest', 'note']

function cycle() {
  const index = roles.indexOf(block.attrs.value.role as string)
  block.update({ role: roles[(index + 1) % roles.length] })
}
</script>

<template>
  <div class="demo-speaker">
    <span class="demo-speaker__gutter" contenteditable="false">
      <button type="button" class="demo-role" :data-role="block.attrs.value.role" :title="`Role: ${block.attrs.value.role}`" @mousedown.prevent @click="cycle">
        <span class="demo-role__dot" />{{ block.attrs.value.role }}
      </button>
    </span>
    <NodeViewContent as="p" class="demo-speaker__text" />
  </div>
</template>
