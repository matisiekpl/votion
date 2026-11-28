import { expect, test, type Page } from '@playwright/test'
import { toLineEnd } from './helpers'

function field(page: Page, id: string) {
  return page.getByTestId(`field-${id}`).locator('.votion-content')
}

test.describe('single line field', () => {
  test('keeps one line and submits on Enter', async ({ page }) => {
    await page.goto('/')
    const note = field(page, 'note')
    await note.click()
    await page.keyboard.type('First')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('inline-submitted')).toHaveText('Note: 1 nodes')
    await expect(note).not.toBeFocused()
    await note.click()
    await toLineEnd(page)
    await page.keyboard.press('Shift+Enter')
    await note.click()
    await toLineEnd(page)
    await note.evaluate((element) => {
      const data = new DataTransfer()
      data.setData('text/plain', 'second\nthird')
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await expect(note.locator('p')).toHaveCount(1)
    await expect(note).toHaveText('Firstsecond third')
  })

  test('ignores @ in a text only field', async ({ page }) => {
    await page.goto('/')
    await field(page, 'note').click()
    await page.keyboard.type('@ada')
    await page.waitForTimeout(300)
    await expect(page.locator('.votion-mention-floating')).toHaveCount(0)
  })

  test('searches mentions of one group without @ and drops loose text', async ({ page }) => {
    await page.goto('/')
    const owner = field(page, 'owner')
    await owner.click()
    await page.keyboard.type('design')
    await page.waitForTimeout(300)
    await expect(page.locator('.votion-mention-floating')).not.toContainText('Design team')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('ada')
    const list = page.locator('.votion-mention-floating')
    await expect(list).toContainText('Ada Lovelace')
    await page.keyboard.press('Enter')
    await expect(owner.locator('[data-block=person]')).toHaveCount(1)
    await page.keyboard.type('loose')
    await page.getByTestId('field-note').locator('.votion-content').click()
    await expect(owner).toHaveText(/Ada Lovelace/)
    await expect(owner).not.toContainText('loose')
  })

  test('renders the header slot between the title and the content', async ({ page }) => {
    await page.goto('/')
    const document = page.getByTestId('visit-editor').locator('.votion-content').first()
    const order = await document.evaluate((root) => Array.from(root.children).map((child) => child.tagName.toLowerCase() + (child.classList.contains('votion-header') ? '.header' : '')))
    expect(order.slice(0, 3)).toEqual(['h1', 'div.header', 'p'])
    await field(page, 'note').click()
    await page.keyboard.type('Inside')
    await expect(field(page, 'note')).toHaveText('Inside')
    await expect(document.locator('> p')).toHaveText('')
    await document.locator('> h1').click()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('Body')
    await expect(document.locator('> p')).toHaveText('Body')
    await expect(field(page, 'note')).toHaveText('Inside')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.type('!')
    await expect(document.locator('> h1')).toHaveText('Visit!')
  })
})
