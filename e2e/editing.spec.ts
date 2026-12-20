import { expect, test } from '@playwright/test'
import { blockTexts, clickEndOf, documentJson, insertMedia, mainEditor, newLineAfter, openDemo, selectText, toLineStart, topLevelTypes } from './helpers'

test.describe('slash menu', () => {
  test('opens on slash, filters, and turns the line into a heading', async ({ page }) => {
    const errors = await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/')
    const menu = page.locator('.votion-slash')
    await expect(menu).toBeVisible()
    await expect(menu.locator('.votion-menu__group-title').first()).toHaveText('Basic blocks')
    await page.keyboard.type('head')
    await expect(menu.locator('[aria-selected="true"]')).toHaveAttribute('data-command', 'heading1')
    await page.keyboard.press('ArrowDown')
    await expect(menu.locator('[aria-selected="true"]')).toHaveAttribute('data-command', 'heading2')
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    await page.keyboard.type('Plan')
    await expect(editor.locator('h2', { hasText: 'Plan' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('closes on escape and keeps the typed text', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/quo')
    await expect(page.locator('.votion-slash')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.votion-slash')).toBeHidden()
    await expect(editor.locator('p', { hasText: '/quo' })).toBeVisible()
  })

  test('does not swallow enter when nothing matches', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/qqqq')
    await expect(page.locator('.votion-slash .votion-menu__empty')).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('next line')
    await expect(editor.locator('p', { hasText: 'next line' })).toBeVisible()
  })

  test('inserts a toggle and a callout', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/toggle')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Summary line')
    await expect(editor.locator('summary', { hasText: 'Summary line' })).toBeVisible()
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/callout')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Important')
    await expect(editor.locator('.votion-callout', { hasText: 'Important' })).toBeVisible()
  })
})

test.describe('text formatting', () => {
  test('bubble menu applies marks and colors as single undo steps', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await selectText(editor, 'Type')
    const bubble = page.locator('.votion-bubble')
    await expect(bubble).toBeVisible()
    await bubble.locator('[data-mark=bold]').click()
    await expect(editor.locator('strong', { hasText: 'Type' })).toBeVisible()
    await bubble.locator('[data-mark=color]').click()
    await page.locator('.votion-color-picker [data-color=purple]').click()
    await expect(editor.locator('[data-text-color=purple]', { hasText: 'Type' })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(editor.locator('[data-text-color=purple]')).toHaveCount(0)
    await expect(editor.locator('strong', { hasText: 'Type' })).toBeVisible()
  })

  test('adds a link with the keyboard shortcut', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await selectText(editor, 'Type')
    await page.keyboard.press('ControlOrMeta+k')
    const input = page.locator('.votion-link-popover input')
    await expect(input).toBeFocused()
    await input.fill('example.com')
    await page.keyboard.press('Enter')
    await expect(editor.locator('a.votion-link', { hasText: 'Type' })).toHaveAttribute('href', 'https://example.com')
  })

  test('turns a block into another type from the bubble menu', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await selectText(editor, 'review')
    await page.locator('.votion-bubble .votion-bubble__button--text').first().click()
    await page.locator('.votion-bubble [data-command=heading3]').click()
    await expect(editor.locator('h3', { hasText: 'Can we move' })).toBeVisible()
  })
})

test.describe('block boundaries', () => {
  test('enter splits a block and gives the new block its own id', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await editor.locator('p', { hasText: 'Owner' }).click()
    await toLineStart(page)
    await page.keyboard.press('Enter')
    const json = await documentJson(page)
    const ids = json.content.map((node) => node.attrs?.id).filter(Boolean)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test('backspace at the start merges with the previous block and undo restores it', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('one')
    await page.keyboard.press('Enter')
    await page.keyboard.type('two')
    await page.waitForTimeout(600)
    const before = await blockTexts(editor)
    await toLineStart(page)
    await page.keyboard.press('Backspace')
    await expect(editor.locator('p', { hasText: 'onetwo' })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => blockTexts(editor)).toEqual(before)
  })

  test('backspace after a callout appends the block to its last line', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await editor.locator('p', { hasText: 'Owner' }).click()
    await toLineStart(page)
    await page.keyboard.press('Backspace')
    await expect(editor.locator('.votion-callout')).toHaveCount(1)
    await expect(editor.locator('.votion-callout p', { hasText: 'Owner' })).toBeVisible()
  })

  test('markdown shortcuts create blocks', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('## Shortcut')
    await expect(editor.locator('h2', { hasText: 'Shortcut' })).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('- bullet')
    await expect(editor.locator('ul li', { hasText: 'bullet' })).toBeVisible()
    await page.keyboard.press('Backspace')
    expect(await topLevelTypes(page)).toContain('bulletList')
  })
})

test.describe('notion behaviours', () => {
  test('creates a to-do item from "- [ ] "', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('- [ ] Buy milk')
    await expect(editor.locator('ul[data-type=taskList] li', { hasText: 'Buy milk' })).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('- [x] Done already')
    await expect(editor.locator('ul[data-type=taskList] li[data-checked=true]', { hasText: 'Done already' })).toBeVisible()
  })

  test('shows an image through the media resolver and keeps the stored source', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await editor.evaluate((element) => {
      const data = new DataTransfer()
      data.setData('text/html', '<img src="sealed:photo">')
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    const image = editor.locator('img').last()
    await expect(image).toHaveAttribute('src', /^blob:/)
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(40)
    expect(JSON.stringify(await documentJson(page))).toContain('"src":"sealed:photo"')
  })

  test('draws the caret on the text line before a chip that starts a line', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('@ada')
    await expect(page.locator('.votion-mention-floating')).toContainText('Ada Lovelace')
    await page.keyboard.press('Enter')
    await page.keyboard.type(' 40 mg')
    await page.keyboard.press('Home')
    const line = editor.locator('p', { hasText: '40 mg' })
    const { caret, text } = await line.evaluate((element) => {
      const range = document.createRange()
      range.setStart(element.querySelector('.votion-caret-anchor')!.firstChild!, 1)
      const words = Array.from(element.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes('40 mg'))!
      const measured = document.createRange()
      measured.selectNodeContents(words)
      const box = ({ top, height }: DOMRect) => ({ top, height })
      return { caret: box(range.getBoundingClientRect()), text: box(measured.getBoundingClientRect()) }
    })
    expect(Math.abs(caret.top - text.top)).toBeLessThanOrEqual(1)
    expect(Math.abs(caret.height - text.height)).toBeLessThanOrEqual(1)
    await page.keyboard.type('Dr ')
    await expect(line).toHaveText(/^Dr .*Ada Lovelace\s+40 mg$/)
    expect(JSON.stringify(await documentJson(page))).not.toContain('\u200B')
  })

  test('keeps a chip that starts a line on that line under a page that styles images as blocks', async ({ page }) => {
    await openDemo(page)
    await page.addStyleTag({ content: 'img { display: block; }' })
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    const line = editor.locator('p.votion-focused')
    const empty = (await line.boundingBox())!
    await page.keyboard.type('@ada')
    await expect(page.locator('.votion-mention-floating')).toContainText('Ada Lovelace')
    await page.keyboard.press('Enter')
    await expect(line.locator('.votion-block--person')).toBeVisible()
    expect((await line.boundingBox())!.height).toBeCloseTo(empty.height, 0)
    await expect(page.locator('style[data-tiptap-style]')).toHaveCount(0)
  })

  test('keeps a partial text selection when dragging across blocks', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    const start = (await editor.locator('p', { hasText: 'Type' }).boundingBox())!
    const end = (await editor.locator('li p', { hasText: 'Book a room' }).boundingBox())!
    await page.mouse.move(start.x + 60, start.y + 12)
    await page.mouse.down()
    await page.mouse.move(end.x + 40, end.y + 12, { steps: 10 })
    await page.mouse.up()
    await expect(editor).not.toHaveClass(/votion-content--blocks-selected/)
    await expect(editor.locator('.votion-block-selected')).toHaveCount(0)
    const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '')
    expect(selected).not.toMatch(/^Type/)
    expect(selected).toContain('Drag blocks with the handle')
    expect(selected).not.toContain('Book a room')
  })

  test('selects the block text on the first Cmd+A and every block on the second', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('ControlOrMeta+a')
    await expect(editor).not.toHaveClass(/votion-content--blocks-selected/)
    await expect(editor.locator('.votion-block-selected')).toHaveCount(0)
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Can we move the review to Tuesday?')
    await page.keyboard.press('ControlOrMeta+a')
    await expect(editor).toHaveClass(/votion-content--blocks-selected/)
    expect(await editor.locator('h1.votion-block-selected').count()).toBe(0)
    expect(await editor.locator('.votion-block-selected').count()).toBeGreaterThan(5)
  })

  test('selects every block with Cmd+A in an empty block', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.press('ControlOrMeta+a')
    await expect(editor).toHaveClass(/votion-content--blocks-selected/)
    expect(await editor.locator('h1.votion-block-selected').count()).toBe(0)
    expect(await editor.locator('.votion-block-selected').count()).toBeGreaterThan(5)
  })

  test('centers the block handle on the first line of headings', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    for (const prefix of ['# ', '## ', '### ']) {
      await page.keyboard.type(`${prefix}Heading`)
      await page.keyboard.press('Enter')
    }
    for (const tag of ['h1', 'h2', 'h3']) {
      const heading = editor.locator(tag, { hasText: 'Heading' })
      const box = (await heading.boundingBox())!
      await page.mouse.move(box.x + 30, box.y + box.height / 2, { steps: 5 })
      await page.waitForTimeout(150)
      const grip = (await page.getByTestId('main-editor').locator('[data-handle=grip]').boundingBox())!
      const lineCenter = await heading.evaluate((element) => {
        const style = getComputedStyle(element)
        return parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2
      })
      expect(Math.abs(grip.y + grip.height / 2 - (box.y + lineCenter))).toBeLessThanOrEqual(1.5)
    }
  })

  test('centers the block handle on file and upload blocks', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await insertMedia(page, 'file', { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
    await expect(editor.locator('.votion-file', { hasText: 'report.pdf' })).toBeVisible({ timeout: 5000 })
    await newLineAfter(editor, 'Type')
    await page.keyboard.type('/image')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    for (const selector of ['.votion-block--file', '.votion-block--mediaUpload']) {
      const block = editor.locator(selector)
      const box = (await block.boundingBox())!
      await page.mouse.move(box.x + box.width - 40, box.y + box.height / 2, { steps: 5 })
      await page.waitForTimeout(150)
      const grip = (await page.getByTestId('main-editor').locator('[data-handle=grip]').boundingBox())!
      expect(Math.abs(grip.y + grip.height / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(1)
    }
  })

  test('undoes typed lines one at a time', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('first line')
    await page.keyboard.press('Enter')
    await page.keyboard.type('second line')
    await page.keyboard.press('Enter')
    await page.keyboard.type('third line')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(editor).not.toContainText('third line')
    await expect(editor).toContainText('second line')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(editor).not.toContainText('second line')
    await expect(editor).toContainText('first line')
  })

  test('highlights every block after select all', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('ControlOrMeta+a')
    await expect(editor).toHaveClass(/votion-content--blocks-selected/)
    const paragraph = (await editor.locator('p', { hasText: 'Type' }).boundingBox())!
    const content = (await editor.boundingBox())!
    expect(paragraph.width).toBeGreaterThan(content.width * 0.8)
    expect(await editor.locator('h1.votion-block-selected').count()).toBe(0)
    expect(await editor.locator('.votion-block-selected').count()).toBeGreaterThan(5)
    expect(await editor.locator('.votion-block--selected > :first-child').evaluateAll((elements) => elements.map((element) => getComputedStyle(element).boxShadow).filter((shadow) => shadow !== 'none'))).toEqual([])
  })

  test('keeps the title when deleting everything selected in the content', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await expect(editor.locator('h1')).toHaveText('Weekly sync')
    await expect(editor).not.toContainText('Can we move')
  })

  test('shows the placeholder of an empty document without focus', async ({ page }) => {
    await openDemo(page)
    const placeholder = (locator: import('@playwright/test').Locator) => locator.evaluate((element) => getComputedStyle(element, '::before').content)
    expect(await placeholder(page.getByTestId('peer-a').locator('.votion-content p').first())).toContain('Press / to insert blocks')
    expect(await placeholder(page.getByTestId('field-note').locator('.votion-content p'))).toBe('"Empty"')
  })

  test('shows the empty toggle hint until the caret enters the toggle', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('Enter')
    await page.keyboard.type('> child')
    const line = editor.locator('[data-type="detailsContent"] p').last()
    const placeholder = () => line.evaluate((element) => getComputedStyle(element, '::before').content)
    await expect.poll(placeholder).toBe('"Empty toggle. Click or drop blocks inside."')
    await line.click()
    await expect.poll(placeholder).toBe('"Press / to insert blocks"')
  })

  test('shows List in an empty bullet with the caret like Notion', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('Enter')
    await page.keyboard.type('- ')
    const line = editor.locator('ul p').last()
    await expect.poll(() => line.evaluate((element) => getComputedStyle(element, '::before').content)).toBe('"List"')
  })

  test('starts a document without a title with any block', async ({ page }) => {
    await openDemo(page)
    const peer = page.getByTestId('peer-a').locator('.votion-content')
    await peer.click()
    await page.keyboard.type('# Agenda')
    await expect(peer.locator('> :first-child')).toHaveJSProperty('tagName', 'H1')
    await expect(peer.locator('> :first-child')).toHaveText('Agenda')
  })

  test('selects only the title with select all in the title', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await editor.locator('h1').click()
    await page.keyboard.press('ControlOrMeta+a')
    await expect(editor).not.toHaveClass(/votion-content--blocks-selected/)
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Weekly sync')
    await page.keyboard.type('Retro')
    await expect(editor.locator('h1')).toHaveText('Retro')
    await expect(editor.locator('p', { hasText: 'Type' })).toBeVisible()
  })

  test('keeps equal gaps between selected blocks', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('ControlOrMeta+a')
    const gaps = await editor.evaluate((root) => {
      const rects = Array.from(root.querySelectorAll('.votion-block-selected')).slice(1).map((element) => element.getBoundingClientRect())
      return rects.slice(1).map((rect, index) => Math.round(rect.top - rects[index]!.bottom))
    })
    expect(new Set(gaps)).toEqual(new Set([2]))
  })

  test('aligns checkboxes and toggles with the text line', async ({ page }) => {
    await openDemo(page)
    const offsets = await mainEditor(page).evaluate((root) => {
      const center = (element: Element) => {
        const rect = element.getBoundingClientRect()
        return rect.top + rect.height / 2
      }
      const textCenter = (element: Element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        const rect = range.getClientRects()[0]!
        return rect.top + rect.height / 2
      }
      const task = root.querySelector('ul[data-type=taskList] li')!
      const details = root.querySelector('div[data-type=details]')!
      return [center(task.querySelector('input')!) - textCenter(task.querySelector('p')!), center(details.querySelector('button')!) - textCenter(details.querySelector('summary')!)]
    })
    for (const offset of offsets) {
      expect(Math.abs(offset)).toBeLessThanOrEqual(0.5)
    }
  })

  test('aligns the callout icon with the first text line', async ({ page }) => {
    await openDemo(page)
    const callout = mainEditor(page).locator('.votion-callout').first()
    const icon = (await callout.locator('.votion-callout__icon').boundingBox())!
    const text = (await callout.locator('p').first().boundingBox())!
    expect(Math.abs(icon.y + icon.height / 2 - (text.y + 1 + 12))).toBeLessThanOrEqual(1)
  })
})
