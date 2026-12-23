import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

// Bảng tin, bài viết, thiết lập website: bấm thật như người dùng. Cả tệp đăng nhập `board` một lần vì mã 2 lớp không dùng lại được.

const tag = Date.now().toString(36)
let board: Page
let member: Page

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
  member = await (await browser.newContext({ baseURL })).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)
})
test.afterAll(async () => {
  await board.context().close()
  await member.context().close()
})

test('trưởng ban đăng thông báo nội bộ cho ban mình, đăng xong không còn chỗ nào chờ đưa lên', async ({ browser, baseURL }) => {
  const manager = await (await browser.newContext({ baseURL })).newPage()
  await loginAsUser(manager, 'manager.a')
  await manager.waitForURL((url) => url.pathname !== '/login')
  await manager.goto('/admin/content/posts/new')
  await manager.getByLabel('Tiêu đề bài viết').fill(`Họp ban ${tag}`)
  await manager.getByLabel('Nội dung bài viết').fill('Tối thứ Sáu ban mình họp nhé.')
  await manager.getByLabel('Câu mở đầu').fill('Tối thứ Sáu ban mình họp.')
  await manager.getByText('Thêm tùy chọn').click()
  await manager.getByLabel('Chỉ thành viên, ở mục Thông báo').check()
  await expect(manager.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  await manager.getByRole('button', { name: 'Đăng bài' }).click()
  await manager.getByRole('dialog', { name: 'Đăng bài' }).getByRole('button', { name: 'Đăng bài' }).click()
  await expect(manager.getByText('Thành viên đang đọc đúng bản này rồi.')).toBeVisible()
  await manager.context().close()

  await member.goto('/portal/announcements')
  await expect(member.getByRole('link', { name: new RegExp(`Họp ban ${tag}`) })).toBeVisible()
})

test('Thiết lập: đưa lên web rồi đổi ngày hết nhiệm kỳ, đổi xong sửa tiếp, không bị báo có người khác vừa sửa', async () => {
  const saved = () => board.waitForResponse((res) => res.url().endsWith('/api/admin/website/pages/settings') && res.request().method() === 'PUT')
  await board.goto('/admin/website/settings')
  const place = board.getByLabel('Chỗ sinh hoạt')
  const original = await place.inputValue()
  let put = saved()
  await place.fill(`${original} tầng 5`)
  expect((await put).status()).toBe(200)
  await board.getByRole('button', { name: 'Đưa lên web' }).click()
  await board.getByRole('dialog', { name: 'Đưa lên web' }).getByRole('button', { name: 'Đưa lên web' }).click()
  await board.getByRole('dialog', { name: 'Đã đưa lên web' }).getByRole('button', { name: 'Đóng', exact: true }).last().click()

  await board.getByRole('button', { name: 'Đổi ngày' }).click()
  const term = board.getByRole('dialog', { name: 'Hết nhiệm kỳ' })
  await term.getByLabel('Ngày cuối của nhiệm kỳ').fill('2027-06-02')
  await term.getByRole('button', { name: 'Lưu' }).click()
  await expect(board.getByText('dừng ngày 02/06/2027', { exact: false })).toBeVisible()
  await expect(term).toBeHidden()

  put = saved()
  await place.fill(original)
  expect((await put).status()).toBe(200)
  await board.getByRole('button', { name: 'Đưa lên web' }).click()
  await board.getByRole('dialog', { name: 'Đưa lên web' }).getByRole('button', { name: 'Đưa lên web' }).click()
  await expect(board.getByRole('dialog', { name: 'Đã đưa lên web' })).toBeVisible()
})
