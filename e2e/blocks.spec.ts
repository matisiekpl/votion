import { expect, test, type Page } from '@playwright/test'
import { blockTexts, clickEndOf, mainEditor, openDemo, selectText, topLevelTypes } from './helpers'

async function hoverBlock(page: Page, text: string) {
  const block = mainEditor(page).locator('p, h1, h2, h3, li > p', { hasText: text }).first()
  await block.hover()
  const handle = page.getByTestId('main-editor').locator('.votion-handle:not(.votion-handle--hidden)')
  await expect(handle).toBeVisible()
  return { block, handle }
}

test.describe('block handle', () => {
  test('adds a block below with the plus button and opens the slash menu', async ({ page }) => {
    await openDemo(page)
    const { handle } = await hoverBlock(page, 'Owner')
    await handle.locator('[data-handle=add]').click()
    await expect(page.locator('.votion-slash')).toBeVisible()
    await page.keyboard.type('quote')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Quoted text')
    const texts = await blockTexts(mainEditor(page))
    expect(texts.indexOf('Quoted text')).toBe(texts.findIndex((text) => text.startsWith('Owner')) + 1)
  })

  test('highlights the block when the grip is clicked', async ({ page }) => {
    await openDemo(page)
    const { block, handle } = await hoverBlock(page, 'Owner')
    await handle.locator('[data-handle=grip]').click()
    await expect(page.locator('.votion-block-menu')).toBeVisible()
    await expect(block).toHaveClass(/votion-block-selected/)
    await expect(mainEditor(page).locator('.votion-block-selected')).toHaveCount(1)
  })

  test('opens the block menu and duplicates, moves and deletes', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    const { handle } = await hoverBlock(page, 'Can we move')
    await handle.locator('[data-handle=grip]').click()
    const menu = page.locator('.votion-block-menu')
    await expect(menu).toBeVisible()
    await menu.locator('[data-action=duplicate]').click()
    await expect(editor.locator('p', { hasText: 'Can we move' })).toHaveCount(2)
    await hoverBlock(page, 'Can we move')
    await page.getByTestId('main-editor').locator('[data-handle=grip]').click()
    await page.locator('.votion-block-menu [data-action=delete]').click()
    await expect(editor.locator('p', { hasText: 'Can we move' })).toHaveCount(1)
    await hoverBlock(page, 'Owner')
    await page.getByTestId('main-editor').locator('[data-handle=grip]').click()
    await page.locator('.votion-block-menu [data-action=moveUp]').click()
    await expect(editor.locator('.votion-callout').first().locator('p', { hasText: 'Owner' })).toHaveCount(1)
    expect((await topLevelTypes(page)).slice(1, 4)).toEqual(['paragraph', 'callout', 'taskList'])
  })

  test('closes the block menu on escape and outside click', async ({ page }) => {
    await openDemo(page)
    const { handle } = await hoverBlock(page, 'Owner')
    await handle.locator('[data-handle=grip]').click()
    await expect(page.locator('.votion-block-menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.votion-block-menu')).toBeHidden()
    await expect(mainEditor(page)).toBeFocused()
    await expect(mainEditor(page).locator('.votion-block-selected')).toHaveCount(1)
    await hoverBlock(page, 'Owner')
    await page.getByTestId('main-editor').locator('[data-handle=grip]').click()
    await page.getByTestId('main-section').locator('h2').click()
    await expect(page.locator('.votion-block-menu')).toBeHidden()
  })

  test('opens the block menu of the current block with Cmd+/', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('ControlOrMeta+/')
    await expect(page.locator('.votion-block-menu')).toBeVisible()
    await expect(editor.locator('.votion-block-selected')).toHaveText(/Can we move/)
    await page.keyboard.press('Escape')
    await expect(page.locator('.votion-block-menu')).toBeHidden()
    await expect(editor).toBeFocused()
  })

  test('turns a block into a to-do list from the block menu', async ({ page }) => {
    await openDemo(page)
    await hoverBlock(page, 'Type')
    await page.getByTestId('main-editor').locator('[data-handle=grip]').click()
    await page.locator('.votion-block-menu [data-action=turnInto]').hover()
    await page.locator('.votion-block-menu__submenu [data-command=taskList]').click()
    await expect(mainEditor(page).locator('ul[data-type=taskList] p', { hasText: 'Type' })).toBeVisible()
  })

  test('drops a text block on the lower half of a list item after it and splits the list', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    const { handle } = await hoverBlock(page, 'Owner')
    const grip = handle.locator('[data-handle=grip]')
    const gripBox = (await grip.boundingBox())!
    const targetBox = (await editor.locator('li p', { hasText: 'Design' }).boundingBox())!
    await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(targetBox.x + 10, targetBox.y + targetBox.height - 3, { steps: 12 })
    await page.mouse.up()
    await expect.poll(async () => {
      const types = await topLevelTypes(page)
      const start = types.indexOf('taskList')
      return types.slice(start, start + 4)
    }).toEqual(['taskList', 'bulletList', 'paragraph', 'bulletList'])
  })

  test('drags a block to a new position with the mouse', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    const { handle } = await hoverBlock(page, 'Owner')
    const target = editor.locator('h1', { hasText: 'Weekly sync' })
    const grip = handle.locator('[data-handle=grip]')
    const gripBox = (await grip.boundingBox())!
    const targetBox = (await target.boundingBox())!
    await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(targetBox.x + 40, targetBox.y + targetBox.height - 2, { steps: 12 })
    await page.mouse.up()
    await expect.poll(async () => (await blockTexts(editor)).findIndex((text) => text.startsWith('Owner'))).toBe(1)
  })

})

test.describe('keyboard block moves', () => {
  test('moves blocks with alt+shift+arrows, animates and keeps the caret', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    const before = await blockTexts(editor)
    const index = before.findIndex((text) => text.includes('Can we move'))
    await page.keyboard.press('Alt+Shift+ArrowUp')
    await expect(editor.locator('.votion-flip')).toHaveCount(1)
    let after = await blockTexts(editor)
    expect(after.findIndex((text) => text.includes('Can we move'))).toBe(index - 1)
    await page.keyboard.type('!')
    await expect(editor.locator('p', { hasText: 'Tuesday?!' })).toBeVisible()
    await page.keyboard.press('Alt+Shift+ArrowDown')
    after = await blockTexts(editor)
    expect(after.findIndex((text) => text.includes('Can we move'))).toBe(index)
  })

  test('stops at the title and at the end of the document', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Type')
    await page.keyboard.press('Alt+Shift+ArrowUp')
    expect((await blockTexts(editor))[0]).toBe('Weekly sync')
    await editor.locator('> p').last().click()
    await page.keyboard.type('last')
    await page.keyboard.press('Alt+Shift+ArrowDown')
    expect((await blockTexts(editor)).at(-1)).toBe('last')
  })

  test('moves nested list items inside their list', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Design')
    await page.keyboard.press('Alt+Shift+ArrowDown')
    const items = editor.locator('ul:not([data-type])').first().locator('> li')
    await expect(items.first()).toContainText('Engineering')
    await expect(items.nth(1)).toHaveText('Design')
  })
})

test.describe('toggle and callout', () => {
  test('expands a toggle and keeps the state out of the document', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    const toggle = editor.locator('[data-type=details]').first()
    await expect(toggle.locator('[data-type=detailsContent]')).toBeHidden()
    await toggle.locator('> button').click()
    await expect(toggle.locator('[data-type=detailsContent]')).toBeVisible()
    await expect(page.getByTestId('json')).not.toContainText('"open"')
  })

  test('changes the callout icon', async ({ page }) => {
    await openDemo(page)
    const callout = mainEditor(page).locator('.votion-callout').first()
    await callout.locator('.votion-callout__icon').click()
    await page.getByTestId('emoji-picker').getByRole('option', { name: 'warning', exact: true }).click()
    await expect(callout.locator('.votion-callout__icon')).toHaveText('⚠️')
    await expect(page.getByTestId('json')).toContainText('"icon": "⚠️"')
  })
})

test.describe('read-only', () => {
  test('disables editing, handles and menus', async ({ page }) => {
    await openDemo(page)
    await page.locator('.demo-switch').click()
    await expect(page.getByTestId('editable')).not.toBeChecked()
    const editor = mainEditor(page)
    await expect(editor).toHaveAttribute('contenteditable', 'false')
    await editor.locator('p', { hasText: 'Owner' }).hover()
    await expect(page.getByTestId('main-editor').locator('.votion-handle')).toHaveCount(0)
    await expect(page.getByTestId('main-editor').locator('.votion--readonly')).toHaveCount(1)
  })
})

test.describe('block menu search and layout', () => {
  test('filters actions and turns the block into another type from search', async ({ page }) => {
    await openDemo(page)
    await hoverBlock(page, 'Type')
    await page.getByTestId('main-editor').locator('[data-handle=grip]').click()
    const search = page.getByTestId('block-menu-search')
    await expect(search).toBeFocused()
    await search.fill('quote')
    await expect(page.locator('.votion-block-menu [data-action="turnInto:quote"]')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(mainEditor(page).locator('blockquote', { hasText: 'Type' })).toBeVisible()
  })

  test('keeps the turn-into submenu inside the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 })
    await openDemo(page)
    const { block } = await hoverBlock(page, 'Can we move')
    await block.scrollIntoViewIfNeeded()
    await hoverBlock(page, 'Can we move')
    await page.getByTestId('main-editor').locator('[data-handle=grip]').click()
    await page.locator('.votion-block-menu [data-action=turnInto]').hover()
    const submenu = page.locator('.votion-block-menu__submenu')
    await expect(submenu).toBeVisible()
    const box = (await submenu.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(600)
  })

  test('aligns task checkboxes with the first text line', async ({ page }) => {
    await openDemo(page)
    const item = mainEditor(page).locator('ul[data-type=taskList] > li').nth(1)
    const checkbox = (await item.locator('input').boundingBox())!
    const text = (await item.locator('p').boundingBox())!
    const textCenter = text.y + 3 + 12
    expect(Math.abs(checkbox.y + checkbox.height / 2 - textCenter)).toBeLessThanOrEqual(1.5)
  })

  test('keeps menus working after switching the locale', async ({ page }) => {
    await openDemo(page)
    await page.getByTestId('locale').selectOption('pl')
    await selectText(mainEditor(page), 'formatting')
    await expect(page.locator('.votion-bubble')).toBeVisible()
    await expect(page.locator('.votion-bubble')).toContainText('Link')
  })
})

test('aligns the speaker role chip with the block edge and text line', async ({ page }) => {
  await openDemo(page)
  const line = page.getByTestId('main-editor').locator('.demo-speaker').first()
  const role = (await line.locator('.demo-role').boundingBox())!
  const text = (await line.locator('.demo-speaker__text').boundingBox())!
  const paragraph = (await mainEditor(page).locator('> p').first().boundingBox())!
  expect(Math.abs(role.x - paragraph.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(role.y + role.height / 2 - (text.y + 3 + 12))).toBeLessThanOrEqual(1)
})

test.describe('callout icon', () => {
  test('picks an emoji by search, remembers it as recent and closes on escape', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    const icon = editor.locator('.votion-callout__icon').first()
    await icon.click()
    const picker = page.getByTestId('emoji-picker')
    await expect(picker.locator('.votion-emoji-picker__emoji').first()).toBeVisible()
    await picker.getByRole('textbox').fill('rocket')
    await expect(picker.locator('.votion-emoji-picker__emoji').first()).toHaveText('🚀')
    await page.keyboard.press('Enter')
    await expect(icon).toHaveText('🚀')
    await expect(picker).toHaveCount(0)
    await icon.click()
    await expect(picker.locator('[data-section=recent] .votion-emoji-picker__emoji').first()).toHaveText('🚀')
    await picker.getByRole('option', { name: 'grapes' }).click()
    await expect(icon).toHaveText('🍇')
    await icon.click()
    await page.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
  })

  test('searches emoji names in the editor locale', async ({ page }) => {
    await openDemo(page)
    await page.getByTestId('locale').selectOption('pl')
    await mainEditor(page).locator('.votion-callout__icon').first().click()
    const picker = page.getByTestId('emoji-picker')
    await expect(picker.getByRole('textbox')).toHaveAttribute('placeholder', 'Szukaj emoji…')
    await picker.getByRole('textbox').fill('rakieta')
    await expect(picker.locator('.votion-emoji-picker__emoji').first()).toHaveText('🚀')
  })
})

