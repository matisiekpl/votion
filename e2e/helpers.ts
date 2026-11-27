import { expect, type FileChooser, type Locator, type Page } from '@playwright/test'

export function mainEditor(page: Page): Locator {
  return page.getByTestId('main-editor').locator('.votion-content')
}

export async function documentJson(page: Page) {
  const text = await page.getByTestId('json').textContent()
  return JSON.parse(text ?? '{}') as { content: { type: string; attrs?: Record<string, unknown>; content?: { text?: string }[] }[] }
}

export async function topLevelTypes(page: Page): Promise<string[]> {
  return (await documentJson(page)).content.map((node) => node.type)
}

export async function blockTexts(editor: Locator): Promise<string[]> {
  return editor.evaluate((element) => Array.from(element.children).map((child) => (child.textContent ?? '').trim()))
}

export async function clickEndOf(editor: Locator, text: string) {
  const target = editor.locator('p, h1, h2, h3, h4, h5, h6, li p, summary', { hasText: text }).first()
  await target.click()
  await toLineEnd(target.page())
}

export async function newLineAfter(editor: Locator, text: string) {
  await clickEndOf(editor, text)
  await editor.page().keyboard.press('Enter')
}

export async function openDemo(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(mainEditor(page)).toBeVisible()
  await page.getByTestId('main-section').locator('details', { hasText: 'JSON' }).evaluate((element) => ((element as HTMLDetailsElement).open = true))
  return errors
}

export async function selectText(editor: Locator, text: string) {
  await editor.evaluate((root, target) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node) {
      const index = node.textContent?.indexOf(target) ?? -1
      if (index >= 0) {
        const range = document.createRange()
        range.setStart(node, index)
        range.setEnd(node, index + target.length)
        ;(root as HTMLElement).focus()
        const selection = window.getSelection()!
        selection.removeAllRanges()
        selection.addRange(range)
        return
      }
      node = walker.nextNode()
    }
    throw new Error(`text ${target} not found`)
  }, text)
  await editor.page().waitForTimeout(50)
}

export async function toLineStart(page: Page) {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home')
}

export async function toLineEnd(page: Page) {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End')
}

export async function insertMedia(page: Page, command: string, files: Parameters<FileChooser['setFiles']>[0]) {
  await page.keyboard.type(`/${command}`)
  await page.keyboard.press('Enter')
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('media-upload-popover').getByRole('button', { name: 'Choose a file' }).click()
  await (await chooser).setFiles(files)
}
