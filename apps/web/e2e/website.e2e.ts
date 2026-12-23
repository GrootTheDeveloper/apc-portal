import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const WEBSITE = '/admin/website'
const saved = (page: Page, key: string) => page.waitForResponse((res) => res.url().endsWith(`/api/admin/website/pages/${key}`) && res.request().method() === 'PUT' && res.ok())
const publish = async (page: Page) => {
  await page.getByRole('button', { name: 'Đưa lên web' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Đưa lên web' })
  await dialog.getByRole('button', { name: 'Đưa lên web' }).click()
  const done = page.getByRole('dialog', { name: 'Đã đưa lên web' })
  await expect(done).toBeVisible()
  await done.getByRole('button', { name: 'Đóng', exact: true }).last().click()
}

test('sửa chữ ở bản nháp, đưa lên thì khách mới thấy, rồi dùng lại bản trước', async ({ page, browser }) => {
  const greeting = `chào bạn ${Date.now()}`
  const guest = await (await browser.newContext()).newPage()
  await loginAsAdmin(page, 'board')
  await page.goto(`${WEBSITE}/edit/home`)

  await page.getByRole('button', { name: 'Ảnh bìa', exact: true }).click()
  const put = saved(page, 'home')
  await page.getByLabel('Dòng chào').fill(greeting)
  // Khung giữa hiện đúng chữ đang gõ, chưa cần lưu.
  await expect(page.frameLocator('iframe').getByText(greeting)).toBeVisible()
  await put

  await guest.goto('/')
  await expect(guest.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(guest.getByText(greeting)).toHaveCount(0)

  await publish(page)
  await guest.reload()
  await expect(guest.getByText(greeting)).toBeVisible()

  await page.goto(WEBSITE)
  await expect(page.getByText('sửa dòng chào', { exact: false }).first()).toBeVisible()
  await page.getByRole('link', { name: /^Xem bản Trang chủ/ }).first().click()
  await expect(page.getByText('Bạn đang xem bản ngày', { exact: false })).toBeVisible()
  await expect(page.getByText(greeting)).toHaveCount(0)
  await page.getByRole('button', { name: 'Dùng lại bản này' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Dùng lại bản này' }).click()
  await expect(page.getByRole('dialog', { name: 'Đã dùng lại bản cũ' })).toBeVisible()
  await guest.reload()
  await expect(guest.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(guest.getByText(greeting)).toHaveCount(0)
})

test('ẩn một mục rồi hiện lại, bấm vào trang ở giữa để chọn mục', async ({ page, browser }) => {
  await loginAsAdmin(page, 'board')
  await page.goto(`${WEBSITE}/edit/about`)
  const eye = page.getByRole('button', { name: 'Hiện mục Một năm ở APC trên web' })
  const frame = page.frameLocator('iframe')
  await frame.getByRole('heading', { name: 'Một năm ở APC' }).click()
  await expect(page.getByRole('heading', { name: 'Một năm ở APC', level: 2 })).toBeVisible()

  let put = saved(page, 'about')
  await eye.click()
  await expect(eye).toHaveAttribute('aria-pressed', 'false')
  await expect(frame.getByRole('heading', { name: 'Một năm ở APC' })).toHaveCount(0)
  await put
  // Bản nháp chưa đụng tới web đang chạy.
  const guest = await (await browser.newContext()).newPage()
  await guest.goto('/about')
  await expect(guest.getByRole('heading', { name: 'Một năm ở APC' })).toBeVisible()

  put = saved(page, 'about')
  await eye.click()
  await put
  await expect(frame.getByRole('heading', { name: 'Một năm ở APC' })).toBeVisible()
})

test('Thiết lập: tự lưu nháp, sai ô thì báo đúng ô', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto(`${WEBSITE}/settings`)
  const place = page.getByLabel('Chỗ sinh hoạt')
  const original = await place.inputValue()
  let put = saved(page, 'settings')
  await place.fill(`${original} tầng 5`)
  await put
  await page.reload()
  await expect(place).toHaveValue(`${original} tầng 5`)

  await page.getByLabel('Địa chỉ UMTOJ').fill('không phải link')
  await expect(page.getByText('Đường dẫn này chưa đúng', { exact: false }).first()).toBeVisible()
  await page.reload()
  put = saved(page, 'settings')
  await place.fill(original)
  await put
})

test('trưởng ban khác Truyền thông không có mục Website, vào thẳng thì bị chặn', async ({ page }) => {
  await loginAsUser(page, 'manager.a')
  await page.waitForURL(/\/(portal|admin)/)
  await page.goto('/admin/content/posts')
  await expect(page.getByRole('navigation', { name: 'Website' }).getByRole('link', { name: 'Bài viết' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Website' }).getByRole('link', { name: 'Thiết lập' })).toHaveCount(0)
  await page.goto(WEBSITE)
  await expect(page.getByRole('heading', { name: 'Bạn chưa mở được phần này' })).toBeVisible()
})
