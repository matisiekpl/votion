import { expect, test, type Page } from '@playwright/test'
import { documentJson, mainEditor, newLineAfter, openDemo } from './helpers'

function dateValue(offset: number): string {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function dateNodes(page: Page) {
  const document = await documentJson(page)
  return JSON.stringify(document).match(/"type":"date","attrs":\{[^}]*\}/g) ?? []
}

test.describe('date mentions', () => {
  test('inserts a relative date from the @ list', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('Due @tom')
    const list = page.locator('.votion-mention-floating')
    await expect(list).toContainText('Tomorrow')
    await page.keyboard.press('Enter')
    await expect(editor.locator('.votion-date__chip')).toHaveText('@Tomorrow')
    expect(await dateNodes(page)).toEqual([`"type":"date","attrs":{"date":"${dateValue(1)}","time":null}`])
  })

  test('parses typed dates', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('@2031-12-05')
    await expect(page.locator('.votion-mention-floating')).toContainText('Dec 5, 2031')
    await page.keyboard.press('Enter')
    await expect(editor.locator('.votion-date__chip')).toHaveText('@Dec 5, 2031')
  })

  test('edits the date, time and removal in the picker', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('@today')
    await expect(page.locator('.votion-mention-floating')).toContainText('Today')
    await page.keyboard.press('Enter')
    const chip = editor.locator('.votion-date__chip')
    await chip.click()
    const picker = page.getByTestId('date-picker')
    await expect(picker.locator('[aria-selected=true]')).toHaveAttribute('data-date', dateValue(0))
    await picker.getByRole('button', { name: 'Next month' }).click()
    await picker.locator('.votion-date-picker__day:not(.votion-date-picker__day--outside)', { hasText: /^\s*15\s*$/ }).click()
    const next = new Date()
    const target = new Date(next.getFullYear(), next.getMonth() + 1, 15)
    const targetValue = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-15`
    expect(await dateNodes(page)).toEqual([`"type":"date","attrs":{"date":"${targetValue}","time":null}`])
    await picker.getByRole('switch', { name: 'Include time' }).click()
    await expect(chip).toContainText(', 09:00')
    await picker.getByRole('button', { name: 'Clear' }).click()
    await expect(chip).toHaveCount(0)
    expect(await dateNodes(page)).toEqual([])
  })

  test('limits a single-line field to dates', async ({ page }) => {
    await page.goto('/')
    const due = page.getByTestId('field-due').locator('.votion-content')
    await due.click()
    await page.keyboard.type('tomorrow')
    const list = page.locator('.votion-mention-floating')
    await expect(list).toContainText('Tomorrow')
    await expect(list).not.toContainText('Ada')
    await page.keyboard.press('Enter')
    await expect(due.locator('.votion-date__chip')).toHaveText('@Tomorrow')
    await page.keyboard.press('Enter')
    await expect(due.locator('.votion-date__chip')).toHaveText('@Tomorrow')
    await expect(page.getByTestId('inline-submitted')).toContainText('Due')
  })

  test('opens the calendar from an empty date-only field', async ({ page }) => {
    await page.goto('/')
    const due = page.getByTestId('field-due').locator('.votion-content')
    await due.locator('p').click()
    const picker = page.getByTestId('date-picker')
    await expect(picker).toBeVisible()
    await picker.locator(`[data-date="${dateValue(1)}"]`).click()
    await expect(picker).toHaveCount(0)
    await expect(due.locator('.votion-date__chip')).toHaveText('@Tomorrow')
    await due.locator('.votion-date__chip').click()
    await expect(page.getByTestId('date-picker')).toHaveCount(1)
    await expect(page.getByTestId('date-picker').locator('[aria-selected=true]')).toHaveAttribute('data-date', dateValue(1))
  })
})
