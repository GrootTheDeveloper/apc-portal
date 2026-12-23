import { type BrowserContext, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const tag = `${Date.now()}`.slice(-8)

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Không mở zalo.me thật khi chạy test.
  await context.route('https://zalo.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'Zalo' }))
})

const box = (page: Page, name: string) => page.getByRole('dialog', { name })

async function menu(page: Page, dialog: string, item: string) {
  await box(page, dialog).getByRole('button', { name: /^Việc khác với/ }).click()
  await page.locator('.action-menu').getByText(item).click()
}

async function addAlumnus(page: Page, name: string, phone: string) {
  await page.goto('/admin/members?group=alumni')
  await page.getByRole('link', { name: 'Thêm cựu thành viên' }).click()
  const form = box(page, 'Thêm cựu thành viên')
  await form.getByLabel('Họ tên hoặc tên đơn vị').fill(name)
  await form.getByLabel('Số Zalo').fill(phone)
  await form.getByRole('button', { name: 'Lưu' }).click()
  await expect(box(page, 'Cựu thành viên').getByRole('heading', { name })).toBeVisible()
}

const opened = async (context: BrowserContext, click: () => Promise<void>) => {
  const next = context.waitForEvent('page')
  await click()
  const url = (await next).url()
  return url
}

test('thêm cựu thành viên, nhắn được; bật Không liên hệ thì số và mọi nút nhắn biến mất', async ({ page, context }) => {
  await loginAsAdmin(page, 'board')
  const name = `Mai Khánh Chi ${tag}`
  await addAlumnus(page, name, '0900 000 611')
  const person = box(page, 'Cựu thành viên')
  expect(await opened(context, () => person.getByRole('link', { name: /Nhắn Zalo/ }).click())).toBe('https://zalo.me/0900000611')
  await page.bringToFront()

  await menu(page, 'Cựu thành viên', 'Không liên hệ')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Không liên hệ' }).click()
  await expect(person.getByText('đã nhờ CLB đừng liên hệ')).toBeVisible()
  await expect(person.getByRole('link', { name: /Nhắn Zalo|Gửi email/ })).toHaveCount(0)
  await expect(person.getByText('0900 000 611')).toHaveCount(0)
  await person.getByRole('button', { name: 'Đóng' }).last().click()

  await page.getByRole('searchbox', { name: 'Tên, khóa hoặc chỗ làm' }).fill(`khanh chi ${tag}`)
  const row = page.getByRole('row', { name: new RegExp(name) })
  await expect(row).toContainText('Không liên hệ')
  await expect(row.getByRole('link', { name: /Nhắn Zalo/ })).toHaveCount(0)
  // Tên đang tìm không nằm trên URL.
  expect(page.url()).not.toContain(tag)
})

test('gộp hai hồ sơ trùng số: chọn tên muốn giữ, gộp, rồi tách lại', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  const [short, long] = [`Bảo Trân ${tag}`, `Lê Bảo Trân ${tag}`]
  await addAlumnus(page, short, '0900 000 612')
  await addAlumnus(page, long, '0900 000 612')
  await menu(page, 'Cựu thành viên', 'Gộp với người khác')
  const find = box(page, 'Gộp với người khác')
  await expect(find.getByRole('button', { name: 'So sánh để gộp' })).toBeDisabled()
  await find.getByText(short, { exact: true }).click()
  await find.getByRole('button', { name: 'So sánh để gộp' }).click()

  const compare = box(page, 'Hai hồ sơ này có thể là cùng một người')
  await expect(compare.getByText(/chung số Zalo 0900 000 612 và tên cũng gần giống nhau/)).toBeVisible()
  await expect(compare.getByRole('radio', { name: `Họ tên: ${long}` })).toBeChecked()
  await compare.getByRole('radio', { name: `Họ tên: ${short}` }).check()
  await compare.getByRole('button', { name: 'Gộp thành một' }).click()

  const done = box(page, 'Đã gộp')
  await expect(done.getByRole('heading', { name: short })).toBeVisible()
  await done.getByRole('button', { name: 'Tách lại' }).click()
  await expect(box(page, 'Gộp với người khác').getByText(short, { exact: true }).or(box(page, 'Gộp với người khác').getByText(long, { exact: true })).first()).toBeVisible()
  await page.goto('/admin/members?group=alumni')
  await page.getByRole('searchbox', { name: 'Tên, khóa hoặc chỗ làm' }).fill(`bao tran ${tag}`)
  await expect(page.getByRole('link', { name: short, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: long, exact: true })).toBeVisible()
})

test('trưởng ban chỉ thấy tab Trong CLB, mở thẳng hộp liên hệ thì bị chặn', async ({ page }) => {
  await loginAsUser(page, 'manager.a')
  await page.waitForURL((url) => !url.pathname.includes('/login'))
  await page.goto('/admin/members?group=alumni')
  const tabs = page.getByRole('navigation', { name: 'Nhóm người' })
  await expect(tabs.getByRole('link')).toHaveCount(1)
  await page.getByRole('button', { name: /^Cần hỏi thăm/ }).click()
  await expect(page.getByText(/chưa có ai cần hỏi thăm|Bấm vào tên|5 buổi gần nhất/i).first()).toBeVisible()
  await page.goto('/admin/members/contacts/new')
  await expect(page.getByRole('heading', { name: 'Trang này của Ban Chủ nhiệm' })).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('textbox')).toHaveCount(0)
})
