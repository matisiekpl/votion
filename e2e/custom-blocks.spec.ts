import { expect, test } from '@playwright/test'
import { clickEndOf, insertMedia, mainEditor, newLineAfter, openDemo } from './helpers'

test.describe('person chips', () => {
  test('inserts a person through the mention list and confirms it', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('Owner of release @grace')
    const list = page.locator('.votion-mention')
    await expect(list).toContainText('Grace Hopper')
    await page.keyboard.press('Enter')
    const chip = editor.locator('.demo-person', { hasText: 'Grace Hopper' })
    await expect(chip).toHaveAttribute('data-status', 'suggested')
    await chip.getByTestId('person').click()
    await page.getByTestId('person-confirm').click()
    await expect(chip).toHaveAttribute('data-status', 'confirmed')
    await expect(page.getByTestId('markdown')).toContainText('Owner of release @Grace Hopper')
  })

  test('clicking a chip does not move the caret into it', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await clickEndOf(editor, 'Type')
    await editor.getByTestId('person').first().click()
    await page.keyboard.type('X')
    await expect(editor.locator('.demo-person')).toHaveCount(1)
    await expect(editor.locator('.demo-person')).not.toContainText('X')
  })
})

test.describe('uploads', () => {
  test('uploads an image from the slash menu with a placeholder', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await insertMedia(page, 'image', { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') })
    await expect(editor.locator('.votion-media-upload--busy')).toBeVisible()
    await expect(editor.locator('img[src^="blob:"]')).toHaveCount(1, { timeout: 5000 })
    await expect(editor.locator('.votion-media-upload')).toHaveCount(0)
    await expect(editor.locator('p', { hasText: '/image' })).toHaveCount(0)
  })

  test('reports failed uploads and removes the placeholder', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await insertMedia(page, 'file', { name: 'fail.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') })
    await expect(page.getByTestId('upload-error')).toContainText('fail.pdf: failed', { timeout: 5000 })
    await expect(editor.locator('.votion-media-upload')).toHaveCount(1)
    await expect(editor.locator('.votion-media-upload--busy')).toHaveCount(0)
  })

  test('cancels an upload from the placeholder', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await insertMedia(page, 'file', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') })
    await editor.locator('.votion-upload__cancel').click()
    await expect(page.getByTestId('upload-error')).toContainText('big.pdf: aborted')
    await expect(editor.locator('.votion-file')).toHaveCount(0)
  })

  test('uploads a file dropped on the upload box and closes the popover outside', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/file')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('media-upload-popover')).toBeVisible()
    await page.mouse.click(5, 5)
    await expect(page.getByTestId('media-upload-popover')).toHaveCount(0)
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer()
      data.items.add(new File(['%PDF-1.4'], 'dropped.pdf', { type: 'application/pdf' }))
      return data
    })
    const box = editor.locator('.votion-media-upload')
    const rect = (await box.boundingBox())!
    await editor.dispatchEvent('dragover', { dataTransfer: transfer, clientX: rect.x + 100, clientY: rect.y + 5 })
    await expect(page.locator('.votion-dropcursor')).toBeVisible()
    await box.dispatchEvent('dragover', { dataTransfer: transfer })
    await expect(box).toContainText('Drop the file here')
    await expect(page.locator('.votion-dropcursor')).toBeHidden()
    await box.dispatchEvent('drop', { dataTransfer: transfer })
    await expect(page.locator('.votion-dropcursor')).toHaveCount(0, { timeout: 300 })
    await expect(editor.locator('.votion-file', { hasText: 'dropped.pdf' })).toBeVisible({ timeout: 5000 })
    await expect(box).toHaveCount(0)
    await expect(editor.locator('.votion-file')).toHaveCount(1)
  })

  test('turns an upload box into a file block', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/dropzone')
    await page.keyboard.press('Enter')
    await editor.getByTestId('upload-box-input').setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
    await expect(editor.locator('.votion-file', { hasText: 'report.pdf' })).toBeVisible({ timeout: 5000 })
  })
})

test.describe('node popover slot', () => {
  test('opens host UI for a node and applies many actions', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await editor.getByTestId('person').first().click()
    const popover = page.getByTestId('person-popover')
    await expect(popover).toBeVisible()
    await popover.getByTestId('person-role').selectOption('Reviewer')
    await popover.getByTestId('person-search').fill('grace')
    await popover.locator('.demo-popover__item', { hasText: 'Grace Hopper' }).click()
    await expect(editor.getByTestId('person').first()).toContainText('Grace Hopper')
    await expect(page.getByTestId('json')).toContainText('"role": "Reviewer"')
    await page.keyboard.press('Escape')
    await expect(popover).toBeHidden()
  })

  test('stays inside the viewport near the bottom of the page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 })
    await openDemo(page)
    const chip = mainEditor(page).getByTestId('person').first()
    await chip.scrollIntoViewIfNeeded()
    await chip.click()
    const box = (await page.getByTestId('person-popover').locator('..').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(520)
  })
})

test.describe('media', () => {
  test('uploads a video into a playable video block', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await insertMedia(page, 'video', { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('0000') })
    await expect(editor.locator('.votion-video video')).toHaveCount(1, { timeout: 5000 })
    await expect(page.getByTestId('markdown')).toContainText('[clip.mp4](blob:')
  })

  test('resizes an image by dragging its handle', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAMgAAABkCAIAAABM5OhcAAAAh0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4N4kKAAGt5H3LAAAAAElFTkSuQmCC'
    await insertMedia(page, 'image', { name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    const image = editor.locator('[data-resize-container] img')
    await expect(image).toBeVisible({ timeout: 5000 })
    const before = (await image.boundingBox())!
    await image.hover()
    const handle = editor.locator('[data-resize-handle="right"]')
    const box = (await handle.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x - 80, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect.poll(async () => (await image.boundingBox())!.width).toBeLessThan(before.width - 40)
    await expect(page.getByTestId('json')).toContainText('"width":')
  })

  test('covers a selected image with the selection highlight', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAMgAAABkCAIAAABM5OhcAAAAh0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4N4kKAAGt5H3LAAAAAElFTkSuQmCC'
    await insertMedia(page, 'image', { name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    const image = editor.locator('[data-resize-container] img')
    await expect(image).toBeVisible({ timeout: 5000 })
    const overlay = () => editor.locator('[data-resize-wrapper]').evaluate((element) => {
      const style = getComputedStyle(element, '::after')
      const rect = element.getBoundingClientRect()
      return { background: style.backgroundColor, covers: style.content !== 'none' && parseFloat(style.width) === rect.width && parseFloat(style.height) === rect.height }
    })
    await page.keyboard.press('ArrowDown')
    expect((await overlay()).covers).toBe(false)
    await image.click()
    expect(await overlay()).toEqual({ background: 'rgba(35, 131, 226, 0.14)', covers: true })
    await expect(editor.locator('[data-resize-container]')).toHaveClass(/votion-block-selected/)
    await clickEndOf(editor, 'Can we move')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('ControlOrMeta+a')
    expect((await overlay()).covers).toBe(true)
  })

  test('highlights file, video and upload blocks on click', async ({ page }) => {
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await insertMedia(page, 'file', { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
    await expect(editor.locator('.votion-file')).toBeVisible({ timeout: 5000 })
    await newLineAfter(editor, 'Can we move')
    await insertMedia(page, 'video', { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('0000') })
    await expect(editor.locator('.votion-video')).toBeVisible({ timeout: 5000 })
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/image')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    const blocks = { file: editor.locator('.votion-block--file'), video: editor.locator('.votion-video'), upload: editor.locator('.votion-block--mediaUpload') }
    const targets = { file: editor.locator('.votion-file__name'), video: editor.locator('.votion-video video'), upload: editor.locator('.votion-media-upload') }
    for (const name of ['file', 'video', 'upload'] as const) {
      await clickEndOf(editor, 'Type')
      await targets[name].click()
      await expect(editor).toHaveClass(/votion-content--blocks-selected/)
      await expect(blocks[name]).toHaveClass(/votion-block-selected/)
      await expect(editor.locator('.votion-block-selected')).toHaveCount(1)
    }
    const download = editor.locator('.votion-file__download')
    await expect(download).toHaveAttribute('href', /^blob:/)
    await expect(download).toHaveAttribute('download', 'report.pdf')
    const downloaded = page.waitForEvent('download')
    await targets.file.dblclick()
    expect((await downloaded).suggestedFilename()).toBe('report.pdf')
  })

  test('embeds a YouTube video from the link box', async ({ page }) => {
    await page.route(/^https:\/\/[^/]*youtube/, (route) => route.abort())
    await openDemo(page)
    const editor = mainEditor(page)
    await newLineAfter(editor, 'Can we move')
    await page.keyboard.type('/youtube')
    await page.keyboard.press('Enter')
    await expect(editor.locator('.votion-media-upload[data-kind=youtube]')).toContainText('Embed a YouTube video')
    const popover = page.getByTestId('media-upload-popover')
    const input = popover.getByRole('textbox')
    await expect(input).toBeFocused()
    await input.fill('https://example.com/video')
    await input.press('Enter')
    await expect(popover.getByRole('alert')).toHaveText('This is not a YouTube link.')
    await input.fill('youtu.be/dQw4w9WgXcQ')
    await popover.getByRole('button', { name: 'Embed' }).click()
    await expect(popover).toHaveCount(0)
    await expect(editor.locator('.votion-media-upload')).toHaveCount(0)
    await expect(editor.locator('div[data-youtube-video] iframe')).toHaveAttribute('src', /youtube.*dQw4w9WgXcQ/)
  })
})
