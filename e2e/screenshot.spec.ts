import { test } from '@playwright/test'
import { mainEditor, openDemo, selectText } from './helpers'

test.skip(!process.env.README_SCREENSHOT, 'generates assets/screenshot.png on demand')

test('readme screenshot', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openDemo(page)
  const editor = mainEditor(page)
  await page.getByTestId('main-editor').locator('[data-type=details] > button').first().click()
  await selectText(editor, 'Select text for')
  await page.getByTestId('main-section').evaluate((section) => {
    const background = getComputedStyle(section.querySelector('.demo__editor')!).backgroundColor
    section.style.background = background
    section.querySelector<HTMLElement>('.demo__toolbar')!.style.visibility = 'hidden'
  })
  await page.waitForTimeout(500)
  const box = (await page.getByTestId('main-editor').boundingBox())!
  await page.screenshot({ path: 'assets/screenshot.png', clip: { x: box.x, y: box.y - 40, width: box.width, height: box.height + 40 } })
})
