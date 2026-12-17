import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import type { JSONContent } from '@tiptap/core'
import VotionEditor from '../../src/components/Editor.vue'
import { createLocalPeer, connectLocalPeers } from '../../src/collaboration/localSync'
import { paragraphs, tick } from './helpers'
import { defineBlock } from '../../src/blocks/defineBlock'
import { findNodes } from '../../src/api/nodes'
import { getUi } from '../../src/extensions/ui'

type Exposed = {
  editor: import('@tiptap/vue-3').Editor
  getJSON: () => JSONContent
  getMarkdown: () => string
  setContent: (content: JSONContent | string, options?: { format?: 'json' | 'html' | 'markdown' }) => void
  clear: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

let wrappers: VueWrapper[] = []

afterEach(() => {
  wrappers.forEach((wrapper) => wrapper.unmount())
  wrappers = []
})

async function render(props: Record<string, unknown> = {}) {
  const wrapper = mount(VotionEditor, { props, attachTo: document.body })
  wrappers.push(wrapper)
  await nextTick()
  await tick()
  return { wrapper, exposed: wrapper.vm as unknown as Exposed }
}

function typeInto(exposed: Exposed, text: string) {
  const editor = exposed.editor
  editor.view.dispatch(editor.state.tr.insertText(text, editor.state.doc.child(0).nodeSize - 1))
}

describe('VotionEditor component', () => {
  it('mounts, emits ready and does not emit a model update on mount', async () => {
    const { wrapper } = await render({ modelValue: paragraphs('hello') })
    expect(wrapper.find('.votion-content').exists()).toBe(true)
    expect(wrapper.emitted('ready')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.text()).toContain('hello')
  })

  it('emits the document on change without block ids lost', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('hello') })
    typeInto(exposed, '!')
    const emitted = wrapper.emitted('update:modelValue')!
    expect(emitted).toHaveLength(1)
    const value = emitted[0]![0] as JSONContent
    expect(value.content?.[0]?.content?.[0]?.text).toBe('hello!')
    expect(typeof value.content?.[0]?.attrs?.id).toBe('string')
  })

  it('does not reload content when the parent echoes the emitted value', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('hello') })
    typeInto(exposed, '!')
    const value = wrapper.emitted('update:modelValue')![0]![0]
    const selection = exposed.editor.state.selection.toJSON()
    await wrapper.setProps({ modelValue: value })
    await wrapper.setProps({ modelValue: JSON.parse(JSON.stringify(value)) })
    expect(exposed.editor.state.selection.toJSON()).toEqual(selection)
    expect(exposed.canUndo).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toHaveLength(1)
  })

  it('replaces content on external model changes without emitting or touching history', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('hello') })
    await wrapper.setProps({ modelValue: paragraphs('from server') })
    expect(exposed.editor.getText()).toContain('from server')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(exposed.editor.can().undo()).toBe(false)
  })

  it('preserves unknown nodes through the model round trip', async () => {
    const content: JSONContent = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }, { type: 'future', attrs: { x: 1 } }] }
    const { wrapper, exposed } = await render({ modelValue: content })
    typeInto(exposed, 'b')
    const value = wrapper.emitted('update:modelValue')![0]![0] as JSONContent
    expect(value.content?.[1]).toEqual({ type: 'future', attrs: { x: 1 } })
  })

  it('reports structurally invalid content and keeps it instead of an empty document', async () => {
    const invalid: JSONContent = { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'loose' }] }] }] }
    const { wrapper, exposed } = await render({ modelValue: invalid })
    expect(wrapper.emitted('error')).toBeTruthy()
    expect(exposed.editor.getText()).toContain('loose')
  })

  it('toggles editable and readonly class', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('a') })
    await wrapper.setProps({ editable: false })
    expect(exposed.editor.isEditable).toBe(false)
    expect(wrapper.find('.votion').classes()).toContain('votion--readonly')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('exposes content helpers and history state', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('a') })
    exposed.setContent('# Title\n\nText', { format: 'markdown' })
    expect(exposed.getJSON().content?.[0]?.type).toBe('heading')
    expect(exposed.getMarkdown()).toContain('# Title')
    expect(wrapper.emitted('update:modelValue')).toHaveLength(1)
    typeInto(exposed, 'x')
    expect(exposed.canUndo).toBe(true)
    expect(wrapper.emitted('history-change')).toBeTruthy()
    exposed.undo()
    expect(exposed.canRedo).toBe(true)
    exposed.clear()
    expect(exposed.editor.isEmpty).toBe(true)
  })

  it('emits markdown and html only when listened to', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('a'), 'onUpdate:markdown': () => undefined })
    typeInto(exposed, 'b')
    expect(wrapper.emitted('update:markdown')!.at(-1)).toEqual(['ab'])
    expect(wrapper.emitted('update:html')).toBeUndefined()
  })

  it('emits the title in title mode', async () => {
    const { wrapper, exposed } = await render({ withTitle: true, modelValue: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Visit' }] }] } })
    typeInto(exposed, ' 1')
    expect(wrapper.emitted('update:title')!.at(-1)).toEqual(['Visit 1'])
  })

  it('applies the theme and locale', async () => {
    const { wrapper } = await render({ theme: 'dark', locale: 'pl', modelValue: { type: 'doc', content: [{ type: 'paragraph' }] } })
    expect(wrapper.find('.votion').classes()).toContain('votion--dark')
    expect(wrapper.find('p[data-placeholder]').attributes('data-placeholder')).toContain('Naciśnij')
  })

  it('shows the empty toggle hint in an open toggle until the caret enters it', async () => {
    const { wrapper } = await render({ modelValue: { type: 'doc', content: [{ type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'child' }] }, { type: 'detailsContent', content: [{ type: 'paragraph' }] }] }] } })
    const line = () => wrapper.find('[data-type="detailsContent"] p')
    expect(line().attributes('data-empty-toggle')).toBe('Empty toggle. Click or drop blocks inside.')
    const editor = (wrapper.vm as unknown as Exposed).editor
    editor.chain().focus().insertContentAt(9, 'x').run()
    await tick()
    expect(line().attributes('data-empty-toggle')).toBeUndefined()
  })

  it('names empty list, to-do and quote lines and numbers headings like Notion', async () => {
    const { wrapper } = await render({
      modelValue: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'x' }] },
          { type: 'heading', attrs: { level: 2 } },
          { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item' }] }, { type: 'paragraph' }] }] },
          { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] }] },
          { type: 'blockquote', content: [{ type: 'paragraph' }] },
        ],
      },
    })
    expect(wrapper.find('h2').attributes('data-placeholder')).toBe('Heading 2')
    expect(wrapper.findAll('p[data-block-placeholder]').map((line) => line.attributes('data-block-placeholder'))).toEqual(['List', 'Type @ to assign or add a due date', 'Empty quote'])
  })

  it('rebuilds when locale changes and keeps the content', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('keep') })
    await wrapper.setProps({ locale: 'pl' })
    await tick()
    expect((wrapper.vm as unknown as Exposed).editor.getText()).toContain('keep')
    void exposed
  })

  it('emits transaction origins and selection updates', async () => {
    const { wrapper, exposed } = await render({ modelValue: paragraphs('abc') })
    exposed.editor.commands.setTextSelection(2)
    typeInto(exposed, 'x')
    expect(wrapper.emitted('selection')).toBeTruthy()
    expect((wrapper.emitted('transaction')!.at(-1)![0] as { origin: string }).origin).toBe('local')
  })

  it('renders the node-popover slot for the requested node and passes actions', async () => {
    const Chip = defineBlock({ name: 'chip', kind: 'inline', attrs: { label: { default: 'x' }, status: { default: 'new' } } })
    const errors: Error[] = []
    const wrapper = mount(VotionEditor, {
      attachTo: document.body,
      global: { config: { errorHandler: (error) => { errors.push(error as Error) } } },
      props: { blocks: [Chip], modelValue: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a ' }, { type: 'chip', attrs: { label: 'Ada' } }] }] } },
      slots: {
        'node-popover': (scope: { type: string; attrs: Record<string, unknown>; update: (attributes: Record<string, unknown>) => void; remove: () => void; close: () => void }) =>
          h('div', { class: 'test-popover' }, [
            `${scope.type}:${scope.attrs.label}:${scope.attrs.status}`,
            h('button', { class: 'test-confirm', onClick: () => scope.update({ status: 'done' }) }, 'ok'),
            h('button', { class: 'test-remove', onClick: () => scope.remove() }, 'rm'),
          ]),
      },
    })
    wrappers.push(wrapper)
    await nextTick()
    await tick()
    const editor = (wrapper.vm as unknown as Exposed).editor
    const position = findNodes(editor, 'chip')[0]!.pos
    getUi(editor).togglePopover?.({ getPos: () => findNodes(editor, 'chip')[0]?.pos ?? position })
    await nextTick()
    await tick()
    const popover = document.querySelector('.votion-node-popover')!
    expect(popover.textContent).toContain('chip:Ada:new')
    ;(popover.querySelector('.test-confirm') as HTMLButtonElement).click()
    await nextTick()
    expect(findNodes(editor, 'chip')[0]!.node.attrs.status).toBe('done')
    expect(document.querySelector('.votion-node-popover')?.textContent).toContain('chip:Ada:done')
    ;(document.querySelector('.test-remove') as HTMLButtonElement).click()
    await nextTick()
    expect(findNodes(editor, 'chip')).toHaveLength(0)
    expect(document.querySelector('.votion-node-popover')).toBeNull()
    expect(errors.map((error) => `${error.message} ${String(error.stack).split('\n').slice(1, 4).join(' ')}`)).toEqual([])
  })

  it('uses the shared document in collaboration mode and ignores the model', async () => {
    const first = createLocalPeer()
    const second = createLocalPeer()
    const disconnect = connectLocalPeers([first, second])
    const left = await render({ modelValue: paragraphs('ignored'), collaboration: { document: first.document, awareness: first.awareness, user: { name: 'A', color: '#000' } } })
    const right = await render({ collaboration: { document: second.document, awareness: second.awareness, user: { name: 'B', color: '#fff' } } })
    expect(left.exposed.editor.getText()).not.toContain('ignored')
    left.exposed.editor.commands.insertContent('shared')
    await tick()
    expect(right.exposed.editor.getText()).toContain('shared')
    expect(right.wrapper.emitted('update:modelValue')).toBeTruthy()
    expect((right.wrapper.emitted('transaction')!.at(-1)![0] as { origin: string }).origin).toBe('remote')
    disconnect()
  })
})

describe('block stopEvent', () => {
  const view = { render: () => h('span', 'badge') }
  const Plain = defineBlock({ name: 'plainBadge', kind: 'inline', component: view })
  const Clickable = defineBlock({ name: 'clickBadge', kind: 'inline', component: view, stopEvent: (event) => event.type === 'click' })

  it('stops every event on an atom by default and follows the definition when given', async () => {
    const { exposed } = await render({
      blocks: [Plain, Clickable],
      modelValue: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'plainBadge' }, { type: 'clickBadge' }] }] },
    })
    const stops = (position: number, type: string) => {
      const element = exposed.editor.view.nodeDOM(position) as { pmViewDesc?: { stopEvent: (event: Event) => boolean } }
      return element.pmViewDesc!.stopEvent(new MouseEvent(type))
    }
    expect([stops(1, 'mousedown'), stops(1, 'click')]).toEqual([true, true])
    expect([stops(2, 'mousedown'), stops(2, 'click')]).toEqual([false, true])
  })
})

