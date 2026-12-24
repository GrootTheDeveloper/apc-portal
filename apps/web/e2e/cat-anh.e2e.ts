import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'
import { auditPage } from './soatTrang.js'

const PHOTO = 'public/assets/home/photos/award.jpg'

test('chỉnh khung ảnh bìa: kéo, phóng, dùng khung, ảnh mới hiện ở thẻ', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/events?status=DRAFT')
  await page.getByRole('link', { name: 'Tạo sự kiện' }).click()
  const form = page.getByRole('dialog', { name: 'Tạo sự kiện' })
  await form.getByLabel('Tên sự kiện').fill('Workshop Git cho người mới')
  await form.getByRole('button', { name: /^Thêm tùy chọn/ }).click()
  const options = page.getByRole('dialog', { name: 'Thêm tùy chọn' })
  await options.locator('summary', { hasText: 'Ảnh bìa' }).click()
  const input = options.locator('details', { hasText: 'Ảnh bìa' }).first().locator('input[type=file]')
  await input.setInputFiles(PHOTO)

  const dialog = page.getByRole('dialog', { name: 'Chỉnh khung ảnh bìa' })
  const stage = dialog.getByRole('application')
  const photo = stage.locator('img')
  const place = () => photo.evaluate((image: HTMLImageElement) => ({ left: Number.parseFloat(image.style.left), top: Number.parseFloat(image.style.top), width: Number.parseFloat(image.style.width) }))
  const zoom = dialog.getByRole('slider', { name: 'Phóng ảnh' })
  await expect(zoom).toBeVisible()
  await expect(dialog.getByText('Trên thẻ sự kiện')).toBeVisible()
  await expect(dialog.getByText('Khi dán link vào Zalo')).toBeVisible()

  // Quay lại thì chưa có gì đổi, chọn lại được đúng ảnh đó.
  await dialog.getByRole('button', { name: 'Quay lại' }).click()
  await expect(dialog).toBeHidden()
  await expect(options.getByText('Đã tải lên', { exact: false })).toHaveCount(0)
  await input.setInputFiles(PHOTO)
  await expect(zoom).toBeVisible()

  const opened = await place()
  await zoom.press('End')
  const zoomed = await place()
  expect(zoomed.width).toBeGreaterThan(opened.width)

  const box = (await stage.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 20, { steps: 4 })
  await page.mouse.up()
  const dragged = await place()
  expect(dragged.left).toBeGreaterThan(zoomed.left)
  expect(dragged.top).toBeGreaterThan(zoomed.top)

  await stage.press('ArrowLeft')
  expect((await place()).left).toBeLessThan(dragged.left)
  await stage.press('-')
  expect((await place()).width).toBeLessThan(dragged.width)

  // Chọn ảnh khác mà nhầm tệp thì báo ngay trong hộp, ảnh đang chỉnh còn nguyên.
  const chooser = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Chọn ảnh khác' }).click()
  await (await chooser).setFiles({ name: 'ghi-chu.txt', mimeType: 'text/plain', buffer: Buffer.from('chữ') })
  await expect(dialog.getByRole('alert')).toContainText('không phải ảnh')

  const uploaded = page.waitForResponse((response) => response.url().endsWith('/api/portal/files') && response.request().method() === 'POST')
  await dialog.getByRole('button', { name: 'Dùng khung này' }).click()
  const { id } = (await (await uploaded).json()) as { id: string }
  await expect(dialog).toBeHidden()
  const card = options.locator('article img').first()
  await expect(card).toHaveAttribute('src', new RegExp(id))
  const ratio = () => card.evaluate((image: HTMLImageElement) => image.naturalWidth / image.naturalHeight)
  await expect.poll(ratio).toBeGreaterThan(1.88)
  expect(await ratio()).toBeLessThan(1.93)
})

test('ảnh nhỏ thì nói rõ và không cho phóng', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/content/posts/new')
  const small = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 300
    canvas.getContext('2d')!.fillRect(0, 0, 400, 300)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await page.getByRole('complementary', { name: 'Thông tin bài' }).locator('input[type=file]').setInputFiles({ name: 'nho.png', mimeType: 'image/png', buffer: Buffer.from(small, 'base64') })
  const dialog = page.getByRole('dialog', { name: 'Chỉnh khung ảnh bìa' })
  await expect(dialog.getByRole('status')).toContainText('Ảnh này hơi nhỏ (400 x 300)')
  await expect(dialog.getByRole('slider')).toBeDisabled()
  await expect(dialog.getByText('Trên thẻ bài viết')).toBeVisible()
})

test('điện thoại: hộp chiếm cả màn, xem trước nằm dưới, chụm hai ngón để phóng', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/content/posts/new')
  await expect(page.getByRole('complementary', { name: 'Thông tin bài' })).toBeVisible()
  errors.length = 0
  await page.getByRole('complementary', { name: 'Thông tin bài' }).locator('input[type=file]').setInputFiles(PHOTO)

  const dialog = page.getByRole('dialog', { name: 'Chỉnh khung ảnh bìa' })
  const zoom = dialog.getByRole('slider', { name: 'Phóng ảnh' })
  await expect(zoom).toBeVisible()
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  const slider = (await zoom.boundingBox())!
  const card = (await dialog.getByText('Trên thẻ bài viết').boundingBox())!
  const link = (await dialog.getByText('Khi dán link vào Zalo').boundingBox())!
  expect(card.y).toBeGreaterThan(slider.y + slider.height)
  expect(link.y).toBeGreaterThan(card.y)
  // Nút chỉ bật khi ảnh đã đọc xong; lúc còn mờ thì chưa đo tương phản.
  await expect(dialog.getByRole('button', { name: 'Dùng khung này' })).toBeEnabled()
  expect(await auditPage(page, true)).toEqual([])

  const box = (await dialog.getByRole('application').boundingBox())!
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const fingers = (gap: number) => [{ x: middle.x - gap, y: middle.y, id: 0 }, { x: middle.x + gap, y: middle.y, id: 1 }]
  const touch = await context.newCDPSession(page)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(50) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(0)
  expect(errors).toEqual([])
  await context.close()
})

test('ảnh đại diện: thu người lại trong khung tròn, xem trước, chỉnh lại; máy chủ không đọc được ảnh thì tự vẽ lại rồi gửi', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/profile/edit')
  await page.getByLabel('Tải ảnh lên').setInputFiles('public/assets/mascot/lua_chao.webp')
  const dialog = page.getByRole('dialog', { name: 'Chỉnh ảnh đại diện' })
  await expect(dialog.getByText('Ảnh tròn', { exact: true })).toBeVisible()
  await expect(dialog.getByText('Thẻ ở trang Gương mặt', { exact: true })).toBeVisible()
  // Ảnh tách nền có thêm khoảng trống nên thu nhỏ được hơn lúc mới mở.
  const width = () => dialog.getByRole('application').locator('img').evaluate((image: HTMLImageElement) => Number.parseFloat(image.style.width))
  const opened = await width()
  await dialog.getByRole('slider', { name: 'Phóng ảnh' }).press('Home')
  expect(await width()).toBeLessThan(opened)

  await expect(dialog.getByRole('button', { name: 'Tách nền' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: 'Bo tròn' }).click()
  const sent: string[] = []
  await page.route('**/api/portal/files', async (route) => {
    sent.push(route.request().postDataBuffer()!.toString('latin1').match(/filename="([^"]+)"/)![1]!)
    if (sent.length === 1) return route.fulfill({ status: 422, json: { error: 'validation', message: 'Tụi mình chưa đọc được ảnh này.' } })
    return route.continue()
  })
  await dialog.getByRole('button', { name: 'Dùng khung này' }).click()
  await expect(dialog).toBeHidden()
  expect(sent).toHaveLength(2)

  await page.getByRole('button', { name: 'Chỉnh khung' }).click()
  await expect(dialog.getByRole('slider', { name: 'Phóng ảnh' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Quay lại' }).click()
  const saved = page.waitForRequest((request) => request.method() === 'PATCH')
  await page.getByRole('button', { name: 'Lưu', exact: true }).first().click()
  expect((await saved).postDataJSON()).toMatchObject({ avatarCutout: false })
  await expect(page).toHaveURL(/\/portal\/profile$/)
  // Mở lại lần sau vẫn chỉnh được ảnh đang dùng.
  await page.goto('/portal/profile/edit')
  await page.getByRole('button', { name: 'Chỉnh khung' }).click()
  await expect(dialog.getByRole('slider', { name: 'Phóng ảnh' })).toBeVisible()
})
