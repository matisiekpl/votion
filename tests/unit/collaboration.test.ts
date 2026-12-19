import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { ref } from 'vue'
import { defineBlock } from '../../src/blocks/defineBlock'
import { connectLocalPeers, createLocalPeer } from '../../src/collaboration/localSync'
import { createProviderShim } from '../../src/collaboration/provider'
import { defaultCaretLabel } from '../../src/extensions/defaults'
import { findNodes } from '../../src/api/nodes'
import { createTestEditor, paragraphs, placeCursor, textOf, tick } from './helpers'

const Chart = defineBlock({ name: 'chart', attrs: { series: { default: [] } } })

let cleanups: (() => void)[] = []

afterEach(() => {
  cleanups.forEach((cleanup) => cleanup())
  cleanups = []
})

async function peerEditor(peer: ReturnType<typeof createLocalPeer>, options: Parameters<typeof createTestEditor>[0] = {}, name = 'User') {
  const editor = await createTestEditor({ collaboration: { document: peer.document, awareness: peer.awareness, field: 'doc', user: { name, color: '#2383e2', kind: 'WEB' } }, ...options })
  cleanups.push(() => editor.destroy())
  return editor
}

describe('collaboration', () => {
  it('syncs concurrent edits in different blocks', async () => {
    const first = createLocalPeer()
    const second = createLocalPeer()
    cleanups.push(connectLocalPeers([first, second]))
    const left = await peerEditor(first)
    const right = await peerEditor(second)
    left.commands.setContent(paragraphs('one', 'two'))
    await tick()
    placeCursor(left, 'one')
    left.commands.insertContent('!')
    placeCursor(right, 'two')
    right.commands.insertContent('?')
    await tick()
    expect(textOf(left)).toEqual(['one!', 'two?'])
    expect(right.getJSON()).toEqual(left.getJSON())
  })

  it('merges offline edits after reconnecting', async () => {
    const first = createLocalPeer()
    const second = createLocalPeer()
    let disconnect = connectLocalPeers([first, second])
    const left = await peerEditor(first)
    const right = await peerEditor(second)
    left.commands.setContent(paragraphs('base'))
    await tick()
    disconnect()
    placeCursor(left, 'base', 0)
    left.commands.insertContent('L-')
    placeCursor(right, 'base')
    right.commands.insertContent('-R')
    disconnect = connectLocalPeers([first, second])
    cleanups.push(disconnect)
    await tick()
    expect(textOf(left)[0]).toBe('L-base-R')
    expect(textOf(right)[0]).toBe('L-base-R')
  })

  it('never deletes shared content that a client cannot render and blocks its local edits', async () => {
    const first = createLocalPeer()
    const second = createLocalPeer()
    cleanups.push(connectLocalPeers([first, second]))
    const errors: Error[] = []
    const modern = await peerEditor(first, { blocks: [Chart] })
    const legacy = await peerEditor(second, { onContentError: (error) => errors.push(error) })
    modern.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'before' }] }, { type: 'chart', attrs: { series: [1, 2] } }, { type: 'paragraph', content: [{ type: 'text', text: 'after' }] }] })
    await tick()
    expect(errors.length).toBeGreaterThan(0)
    expect(legacy.isEditable).toBe(false)
    legacy.commands.insertContentAt(1, '!')
    await tick()
    expect(findNodes(modern, 'chart')).toHaveLength(1)
    expect(findNodes(modern, 'chart')[0]!.node.attrs.series).toEqual([1, 2])
    expect(textOf(modern)[0]).toBe('before')
    const fragment = second.document.getXmlFragment('doc')
    expect(fragment.toArray().some((item) => item instanceof Y.XmlElement && item.nodeName === 'chart')).toBe(true)
  })

  it('shares caret positions through awareness', async () => {
    const first = createLocalPeer()
    const second = createLocalPeer()
    cleanups.push(connectLocalPeers([first, second]))
    const left = await peerEditor(first, {}, 'Anna')
    await peerEditor(second, {}, 'Bob')
    left.commands.setContent(paragraphs('text'))
    await tick()
    left.view.focus()
    placeCursor(left, 'text')
    await tick()
    const states = [...second.awareness.getStates().values()]
    expect(states.some((state) => (state.user as { name?: string } | undefined)?.name === 'Anna' && state.cursor)).toBe(true)
  })

  it('renders caret labels with the device kind', () => {
    const element = defaultCaretLabel({ name: 'Anna', color: '#ff0000', kind: 'PHONE' })
    expect(element.textContent).toBe('Anna · PHONE')
    expect(element.style.getPropertyValue('--votion-caret-color')).toBe('#ff0000')
  })

  it('waits for the synced signal before announcing sync', async () => {
    const synced = ref(false)
    const shim = createProviderShim(undefined, synced)
    const calls: string[] = []
    shim.on('synced', () => calls.push('synced'))
    await tick()
    expect(calls).toEqual([])
    synced.value = true
    await tick()
    expect(calls).toEqual(['synced'])
    shim.destroy()
  })

  it('remounts on a new document without leaking the previous one', async () => {
    const first = createLocalPeer()
    const editor = await peerEditor(first)
    editor.commands.setContent(paragraphs('first doc'))
    await tick()
    editor.destroy()
    const second = createLocalPeer()
    const next = await peerEditor(second)
    expect(next.getText()).not.toContain('first doc')
    next.commands.insertContent('x')
    await tick()
    expect(first.document.getXmlFragment('doc').toString()).not.toContain('x')
  })

  it('keeps encoded documents stable for persistence', async () => {
    const first = createLocalPeer()
    const editor = await peerEditor(first)
    editor.commands.setContent(paragraphs('persist me'))
    await tick()
    const update = Y.encodeStateAsUpdate(first.document)
    const restoredPeer = createLocalPeer()
    Y.applyUpdate(restoredPeer.document, update)
    const restored = await peerEditor(restoredPeer)
    expect(textOf(restored)).toEqual(['persist me'])
    expect(restored.getJSON()).toEqual(editor.getJSON())
  })

  it('opens a shared document that does not end with a paragraph', async () => {
    const peer = createLocalPeer()
    const heading = new Y.XmlElement('heading')
    heading.insert(0, [new Y.XmlText('a heading long enough to exceed an empty document')])
    peer.document.getXmlFragment('doc').insert(0, [heading])
    const editor = await peerEditor(peer)
    expect(editor.getJSON().content?.map((node) => node.type)).toEqual(['heading', 'paragraph'])
    expect(editor.getJSON().content?.every((node) => node.attrs?.id)).toBe(true)
  })
})
