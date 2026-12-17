import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

test('thành viên bật/tắt đồng ý, gửi yêu cầu chỉnh sửa; board xử lý và thành viên thấy kết quả', async ({ browser }) => {
  const reason = `Sai MSSV ${Date.now()}`
  const member = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)

  await member.goto('/portal/privacy')
  await member.getByRole('button', { name: 'Bật công khai ảnh chung' }).click()
  await member.getByRole('button', { name: 'Đồng ý công khai' }).click()
  await expect(member.getByRole('heading', { name: 'Ảnh: đang công khai' }).first()).toBeVisible()
  await member.getByRole('button', { name: 'Tắt công khai ảnh chung' }).click()
  await member.getByRole('button', { name: 'Tắt công khai', exact: true }).click()
  await expect(member.getByRole('button', { name: 'Bật công khai ảnh chung' })).toBeVisible()

  await member.goto('/portal/data-requests/new')
  await member.getByLabel('loại yêu cầu').selectOption('CORRECTION')
  await member.getByRole('button', { name: 'Gửi yêu cầu' }).click()
  await expect(member.getByText('Nhập lý do.')).toBeVisible()
  await member.getByLabel('lý do').fill(reason)
  await member.getByRole('button', { name: 'Gửi yêu cầu' }).click()
  await expect(member.getByRole('dialog', { name: 'Chi tiết yêu cầu' }).getByRole('heading', { name: 'Chỉnh sửa dữ liệu' })).toBeVisible()
  await expect(member.getByText(reason)).toBeVisible()
  // Không tràn ngang ở 360 px (UX-01).
  expect(await member.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(360)

  const id = new URL(member.url()).pathname.split('/').pop()
  const board = await (await browser.newContext()).newPage()
  await loginAsAdmin(board, 'board')
  await board.goto('/admin/data-requests?status=NEW')
  await board.locator(`a[href^="/admin/data-requests/${id}"]`).click()
  await board.getByRole('button', { name: 'Nhận xử lý' }).click()
  await board.getByRole('dialog').last().getByRole('button', { name: 'Nhận xử lý' }).click()
  await board.getByLabel(/kết quả xử lý/).fill('Đã sửa MSSV')
  await board.getByRole('button', { name: 'Hoàn thành' }).click()
  await board.getByRole('dialog').last().getByRole('button', { name: 'Hoàn thành' }).click()
  await expect(board.getByText('Đã sửa MSSV')).toBeVisible()

  await member.reload()
  await expect(member.getByText('Đã sửa MSSV')).toBeVisible()
})
