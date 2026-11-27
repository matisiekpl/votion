import { expect, test, type Page } from '@playwright/test'
import { toLineEnd } from './helpers'

function peer(page: Page, name: 'peer-a' | 'peer-b') {
  return page.getByTestId(name).locator('.votion-content')
}

async function focusFirstLine(page: Page, name: 'peer-a' | 'peer-b') {
  await peer(page, name).locator('p').first().click()
  await toLineEnd(page)
}

test.describe('collaboration', () => {
  test('syncs typing between two editors', async ({ page }) => {
    await page.goto('/')
    await focusFirstLine(page, 'peer-a')
    await page.keyboard.type('Hello from web')
    await expect(peer(page, 'peer-b')).toContainText('Hello from web')
    await focusFirstLine(page, 'peer-b')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Reply from phone')
    await expect(peer(page, 'peer-a')).toContainText('Reply from phone')
  })

  test('shows the remote caret with name and device', async ({ page }) => {
    await page.goto('/')
    await focusFirstLine(page, 'peer-a')
    await page.keyboard.type('caret')
    await expect(page.getByTestId('peer-b').locator('.votion-caret__label')).toHaveText('Anna · WEB')
  })

  test('undo in one editor reverts only its own changes', async ({ page }) => {
    await page.goto('/')
    await focusFirstLine(page, 'peer-a')
    await page.keyboard.type('mine')
    await page.waitForTimeout(600)
    await focusFirstLine(page, 'peer-b')
    await page.keyboard.press('Enter')
    await page.keyboard.type('theirs')
    await expect(peer(page, 'peer-a')).toContainText('theirs')
    await page.getByTestId('peer-a-undo').click()
    await expect(peer(page, 'peer-a')).not.toContainText('mine')
    await expect(peer(page, 'peer-a')).toContainText('theirs')
    await expect(peer(page, 'peer-b')).not.toContainText('mine')
    await expect(page.getByTestId('peer-a-redo')).toBeEnabled()
  })


  test('syncs block moves and attribute changes', async ({ page }) => {
    await page.goto('/')
    await focusFirstLine(page, 'peer-a')
    await page.keyboard.type('first')
    await page.keyboard.press('Enter')
    await page.keyboard.type('second')
    await page.keyboard.press('Alt+Shift+ArrowUp')
    await expect(peer(page, 'peer-b').locator('p').first()).toHaveText(/^second/)
    await page.keyboard.type(' @ada')
    await expect(page.locator('.votion-mention')).toContainText('Ada Lovelace')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('peer-b').locator('.demo-person')).toHaveAttribute('data-status', 'suggested')
    await page.getByTestId('peer-a').getByTestId('person').click()
    await page.getByTestId('person-confirm').click()
    await expect(page.getByTestId('peer-b').locator('.demo-person')).toHaveAttribute('data-status', 'confirmed')
  })
})
