import { afterEach, expect, it } from 'vitest'
import { createMention } from '../../src/extensions/mention'
import { createTestEditor, tick } from './helpers'

afterEach(() => {
  document.body.innerHTML = ''
})

async function emptyListText(typed: string, emptyText?: (query: string) => string) {
  const editor = await createTestEditor({ extraExtensions: [createMention({ name: 'people', char: '@', items: () => [], emptyText })] })
  editor.commands.insertContent(typed)
  await tick(50)
  const text = document.querySelector('.votion-mention .votion-menu__empty')?.textContent
  editor.destroy()
  return text
}

it('shows the default text of an empty mention list', async () => {
  expect(await emptyListText('@k')).toBe('No results')
})

it('replaces the text of an empty mention list depending on the query', async () => {
  const emptyText = (query: string) => (query.length < 2 ? 'Too short' : 'Nobody')
  expect(await emptyListText('@k', emptyText)).toBe('Too short')
  expect(await emptyListText('@ka', emptyText)).toBe('Nobody')
})
