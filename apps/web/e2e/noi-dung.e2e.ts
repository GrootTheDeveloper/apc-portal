import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Bảng tin, bài viết, thiết lập website: bấm thật như người dùng. Cả tệp đăng nhập `board` một lần vì mã 2 lớp không dùng lại được.

let board: Page

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
})
test.afterAll(async () => {
  await board.context().close()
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
