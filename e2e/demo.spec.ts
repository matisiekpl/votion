import { expect, test } from '@playwright/test'
import { openDemo } from './helpers'

test.describe('demo settings', () => {
  test.use({ colorScheme: 'dark' })

  test('follows the system theme by default and remembers theme and locale', async ({ page }) => {
    await openDemo(page)
    await expect(page.getByTestId('theme')).toHaveValue('system')
    await expect(page.locator('.demo')).toHaveClass(/demo--dark/)
    await expect(page.getByTestId('main-editor').locator('.votion').first()).toHaveClass(/votion--dark/)
    await page.getByTestId('locale').selectOption('pl')
    await page.getByTestId('theme').selectOption('light')
    await page.reload()
    await expect(page.getByTestId('theme')).toHaveValue('light')
    await expect(page.getByTestId('locale')).toHaveValue('pl')
    await expect(page.locator('.demo')).not.toHaveClass(/demo--dark/)
  })
})
