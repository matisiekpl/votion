<script setup lang="ts">
import { computed, ref } from 'vue'
import { people } from './people'

const props = defineProps<{
  attrs: Record<string, any>
  update: (attributes: Record<string, unknown>) => void
  remove: () => void
  close: () => void
}>()

const query = ref('')
const roles = ['Owner', 'Reviewer', 'Contributor', 'Observer']
const matches = computed(() =>
  people.filter((person) => person.group === 'People' && person.id !== props.attrs.personId && person.label.toLowerCase().includes(query.value.toLowerCase())),
)

function swap(id: string, name: string) {
  props.update({ personId: id, name, status: 'suggested' })
  query.value = ''
}
</script>

<template>
  <div class="demo-popover" data-testid="person-popover">
    <div class="demo-popover__header">
      <span class="demo-person__avatar demo-person__avatar--large">{{ String(attrs.name).charAt(0) }}</span>
      <div>
        <strong>{{ attrs.name }}</strong>
        <span class="demo-popover__status" :data-status="attrs.status">{{ attrs.status === 'suggested' ? 'Suggested' : 'Confirmed' }}</span>
      </div>
    </div>
    <label class="demo-popover__field">
      <span>Role</span>
      <select class="demo-select" :value="attrs.role ?? 'Owner'" data-testid="person-role" @change="update({ role: ($event.target as HTMLSelectElement).value })">
        <option v-for="role in roles" :key="role">{{ role }}</option>
      </select>
    </label>
    <label class="demo-popover__field">
      <span>Due</span>
      <input class="demo-input" type="date" :value="attrs.due ?? ''" data-testid="person-due" @change="update({ due: ($event.target as HTMLInputElement).value || null })" />
    </label>
    <div class="demo-popover__section">
      <input v-model="query" class="demo-input" placeholder="Reassign to…" data-testid="person-search" />
      <button v-for="person in matches" :key="person.id" type="button" class="demo-popover__item" @click="swap(person.id, person.label)">
        <span class="demo-person__avatar">{{ person.label.charAt(0) }}</span>{{ person.label }}
        <span class="demo-popover__hint">{{ person.detail }}</span>
      </button>
    </div>
    <div class="demo-popover__actions">
      <button v-if="attrs.status === 'suggested'" type="button" class="demo-button demo-button--primary" data-testid="person-confirm" @click="update({ status: 'confirmed' }); close()">Confirm</button>
      <button v-else type="button" class="demo-button" @click="update({ status: 'suggested' })">Mark as suggested</button>
      <button type="button" class="demo-button demo-button--danger" data-testid="person-remove" @click="remove()">Remove</button>
    </div>
  </div>
</template>
