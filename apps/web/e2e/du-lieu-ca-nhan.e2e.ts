import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, SEED_PASSWORD } from './helpers.js'

test('thành viên gạt công tắc, gửi yêu cầu sửa, tự tải dữ liệu; board xử lý và thành viên thấy kết quả', async ({ browser }) => {
  const value = String(Date.now()).slice(-9)
  const member = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)

  await member.goto('/portal/privacy')
  const onWeb = member.getByRole('switch', { name: 'Hiện tên và ảnh của tôi trên web' })
  await onWeb.waitFor()
  // Lần chạy trước có thể dừng giữa chừng khi đang bật.
  if ((await onWeb.getAttribute('aria-checked')) === 'true') await onWeb.click()
  await expect(onWeb).toHaveAttribute('aria-checked', 'false')
  await expect(onWeb).toBeEnabled()
  await onWeb.click()
  await expect(member.getByRole('radio', { name: 'Cả hồ sơ' })).toBeChecked()
  await expect(onWeb).toBeEnabled()
  await member.getByText('Chỉ tên và ảnh').click()
  await expect(onWeb).toBeEnabled()
  await member.reload()
  await expect(member.getByRole('radio', { name: 'Chỉ tên và ảnh' })).toBeChecked()
  await onWeb.click()
  await expect(member.getByRole('radio')).toHaveCount(0)
  await expect(onWeb).toBeEnabled()

  // Không tràn ngang ở 360 px (UX-01).
  expect(await member.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(360)

  await member.getByRole('button', { name: 'Tải dữ liệu của tôi' }).click()
  const box = member.getByRole('dialog', { name: 'Tải dữ liệu của tôi' })
  await box.getByLabel('Mật khẩu của bạn').fill('sai-mat-khau')
  await box.getByRole('button', { name: 'Tải về' }).click()
  await expect(box.getByText('Mật khẩu hiện tại không đúng')).toBeVisible()
  await box.getByLabel('Mật khẩu của bạn').fill(SEED_PASSWORD)
  const [download] = await Promise.all([member.waitForEvent('download'), box.getByRole('button', { name: 'Tải về' }).click()])
  expect(download.suggestedFilename()).toMatch(/^du-lieu-cua-toi-.*\.csv$/)

  await member.getByRole('button', { name: 'Gửi yêu cầu sửa' }).click()
  const dialog = member.getByRole('dialog', { name: 'Yêu cầu sửa thông tin' })
  await dialog.getByLabel('Mục cần sửa').selectOption('MSSV')
  await dialog.getByLabel('Thông tin đúng').fill(value)
  const [created] = await Promise.all([member.waitForResponse((response) => response.url().endsWith('/portal/data-requests') && response.request().method() === 'POST'), dialog.getByRole('button', { name: 'Gửi' }).click()])
  const { id } = (await created.json()) as { id: string }
  const card = member.locator('#requests article').first()
  await expect(card.getByRole('heading', { name: 'Yêu cầu sửa MSSV' })).toBeVisible()
  await expect(card.getByText('Còn 10 ngày')).toBeVisible()

  const board = await (await browser.newContext()).newPage()
  await loginAsAdmin(board, 'board')
  await board.goto('/admin/data-requests')
  await board.getByLabel('loại yêu cầu').selectOption('Gỡ ảnh')
  await expect(board.getByText('Không có yêu cầu nào khớp bộ lọc.')).toBeVisible()
  await board.goto('/admin/data-requests?status=NEW')
  await board.locator(`a[href^="/admin/data-requests/${id}"]`).click()
  await board.getByRole('button', { name: 'Nhận xử lý' }).click()
  await board.getByRole('dialog').last().getByRole('button', { name: 'Nhận xử lý' }).click()
  await board.getByLabel(/kết quả xử lý/).fill(`Đã sửa thành ${value}`)
  await board.getByRole('button', { name: 'Hoàn thành' }).click()
  await board.getByRole('dialog').last().getByRole('button', { name: 'Hoàn thành' }).click()
  await expect(board.getByText(`Đã sửa thành ${value}`)).toBeVisible()

  // Link cũ trong thông báo vẫn dẫn tới đúng chỗ.
  await member.goto(`/portal/data-requests/${id}`)
  await expect(member).toHaveURL(/\/portal\/privacy#requests$/)
  await expect(member.getByText(`Đã sửa thành ${value}`)).toBeVisible()
})
