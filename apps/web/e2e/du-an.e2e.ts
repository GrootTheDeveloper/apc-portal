import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const tag = Date.now().toString(36)
const title = `Dự án thử ${tag}`

let board: Page
let member: Page

test.describe.configure({ mode: 'serial' })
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

test('soạn dự án mới: tự lưu, đưa lên web, sửa tiếp thì khách vẫn thấy bản cũ', async ({ page }) => {
  await board.goto('/admin/content/projects/new')
  await board.getByLabel('Tên dự án').fill(title)
  await board.getByLabel('Một câu cho thẻ dự án').fill('Câu đầu tiên')
  await board.getByRole('button', { name: 'Thêm', exact: true }).click()
  await board.getByLabel('Thêm công nghệ').pressSequentially('React, Docker')
  await board.getByRole('button', { name: 'Thêm mục' }).click()
  await board.getByLabel('Tên mục 1').fill('Đề bài theo cấp độ')
  await expect(board.getByText('Đã lưu')).toBeVisible()
  await expect(board).toHaveURL(/\/projects\/(?!new)[^/]+$/)

  await board.getByRole('button', { name: 'Đưa lên web' }).click()
  await board.getByRole('dialog', { name: 'Đưa lên web' }).getByRole('button', { name: 'Đưa lên web' }).click()
  await expect(board.getByRole('switch', { name: 'Hiện trên web' })).toBeChecked()

  await page.goto('/projects')
  await page.getByRole('link', { name: title }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(page.getByText('Đề bài theo cấp độ')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Docker' }).first()).toBeVisible()

  await board.getByLabel('Một câu cho thẻ dự án').fill('Câu đã sửa')
  await expect(board.getByRole('button', { name: 'Đưa lên web' })).toBeEnabled()
  await expect(board.getByText('Đã lưu')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Câu đầu tiên')).toBeVisible()
})

test('nội bộ: thêm mốc, thêm người, người đó mở từ hồ sơ và ghi nhật ký', async () => {
  await board.getByRole('link', { name: 'Nội bộ', exact: true }).click()
  await board.getByRole('button', { name: 'Thêm mốc' }).click()
  const milestone = board.getByRole('dialog', { name: 'Thêm mốc' })
  await milestone.getByRole('button', { name: 'Lưu' }).click()
  await expect(milestone.getByText('Bạn đặt tên cho mốc này nhé.')).toBeVisible()
  await milestone.getByLabel('Tên mốc').fill('Mở thử')
  await milestone.getByLabel('Ngày').fill('2027-03-27')
  await milestone.getByRole('button', { name: 'Lưu' }).click()
  await expect(board.getByRole('heading', { name: 'Đường tới Mở thử' })).toBeVisible()

  const name = await member.evaluate(async () => ((await (await fetch('/api/auth/me')).json()) as { fullName: string }).fullName)
  await board.getByRole('button', { name: 'Thêm thành viên' }).click()
  const add = board.getByRole('dialog', { name: 'Thêm thành viên' })
  await add.getByLabel('Thành viên').selectOption({ label: name })
  await add.getByLabel('Phần việc').fill('Giao diện web')
  await add.getByRole('button', { name: 'Lưu' }).click()
  await expect(add).toHaveCount(0)
  await expect(board.getByRole('button', { name: `${name} (sửa phần việc)` })).toBeVisible()

  await member.goto('/portal/profile')
  await member.getByRole('link', { name: title }).click()
  await expect(member.getByRole('heading', { name: `Thông tin nội bộ ${title}` })).toBeVisible()
  await member.getByLabel('Tuần này nhóm làm được gì').fill('Xong trang nộp bài.')
  await member.getByRole('button', { name: 'Ghi lại' }).click()
  await expect(member.getByRole('listitem').filter({ hasText: 'Xong trang nộp bài.' })).toBeVisible()
})

test('danh sách: ẩn khỏi web rồi cất dự án', async ({ page }) => {
  await board.goto(`/admin/content/projects?q=${encodeURIComponent(title)}`)
  const row = board.getByRole('listitem').filter({ hasText: title })
  await row.getByRole('switch', { name: 'Hiện trên web' }).click()
  await expect(row.getByRole('switch', { name: 'Hiện trên web' })).not.toBeChecked()
  await page.goto('/projects')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: title })).toHaveCount(0)

  await row.getByRole('link', { name: /^Sửa/ }).click()
  await board.getByRole('button', { name: 'Thao tác' }).click()
  await board.getByRole('button', { name: 'Cất dự án' }).click()
  await board.getByRole('alertdialog', { name: 'Cất dự án này?' }).getByRole('button', { name: 'Cất dự án' }).click()
  await expect(board).toHaveURL(/\/admin\/content\/projects$/)
})
