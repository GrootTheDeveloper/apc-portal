import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const PHONE = { width: 390, height: 844 }
const fits = 'document.documentElement.scrollWidth <= window.innerWidth'

test('đồ dùng chung: thêm, chọn người dự phòng, bỏ khỏi danh sách', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/shared-assets')
  const name = `Máy in ${Date.now()}`
  await page.getByRole('button', { name: 'Thêm đồ chung' }).click()
  const form = page.getByRole('dialog', { name: 'Thêm đồ chung' })
  // Để trống tên thì lỗi nằm ngay ở ô, hộp không đóng.
  await form.getByRole('button', { name: 'Lưu' }).click()
  await expect(form.getByLabel('Tên', { exact: false }).first()).toHaveAttribute('aria-invalid', 'true')
  await form.getByLabel('Tên', { exact: false }).first().fill(name)
  await form.getByRole('button', { name: 'Lưu' }).click()
  await expect(form).toHaveCount(0)

  await page.getByRole('button', { name: `Chọn người dự phòng cho ${name}` }).click()
  const backup = page.getByRole('dialog', { name: `Người dự phòng cho ${name}` })
  await backup.getByLabel('Dự phòng').selectOption({ index: 1 })
  await backup.getByRole('button', { name: 'Lưu' }).click()
  await expect(backup).toHaveCount(0)
  await expect(page.getByRole('button', { name: `Chọn người dự phòng cho ${name}` })).toHaveCount(0)

  await page.setViewportSize(PHONE)
  expect(await page.evaluate(fits)).toBe(true)
  await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('button', { name: 'Không dùng nữa' }).click()
  await page.getByRole('button', { name: 'Bỏ khỏi danh sách' }).click()
  await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
})

test('thêm năm cũ: tệp có dòng sai thì sửa ngay tại chỗ, nhập xong mở trang năm đó', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/years/import')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Năm khác' }).click()
  await dialog.getByLabel('Chọn năm khác').selectOption({ index: 10 })
  const year = Number(await dialog.getByLabel('Chọn năm khác').inputValue())
  const csv = `Loại,Tên,Vai trò,Ban,Ngày,Số người tới\nThành viên,Bạn Mẫu Một,Chủ nhiệm,,,\nBuổi,Buổi mẫu,,,32/13/${year},40\n`
  await dialog.locator('input[type=file]').setInputFiles({ name: 'nam-cu.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await dialog.getByRole('button', { name: 'Tiếp' }).click()
  const wrong = dialog.getByLabel('Dòng 2,', { exact: false })
  await expect(wrong).toHaveValue(`32/13/${year}`)
  await expect(dialog.getByRole('button', { name: 'Nhập', exact: true })).toBeDisabled()
  await wrong.fill(`10/${year}`)
  await dialog.getByRole('button', { name: 'Nhập', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/years/${year}$`))
  await expect(page.getByText('Bạn Mẫu Một').first()).toBeVisible()
})

test('sang năm mới và bàn giao: làm dở rồi quay lại vẫn còn nguyên', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/years/rollover')
  await expect(page.getByRole('heading', { level: 1, name: /Khép năm/ })).toBeVisible()
  await page.getByRole('link', { name: 'Mở bàn giao' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: /Bàn giao nhiệm kỳ/ })).toBeVisible()

  const chair = page.getByLabel('Người nhận Chủ nhiệm', { exact: true })
  await chair.selectOption({ index: 1 })
  const picked = await chair.inputValue()
  const note = `Lời dặn ${Date.now()}`
  await page.getByLabel('Lời dặn cho Chủ nhiệm', { exact: true }).fill(note)
  await expect(page.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  await page.reload()
  await expect(chair).toHaveValue(picked)
  await expect(page.getByLabel('Lời dặn cho Chủ nhiệm', { exact: true })).toHaveValue(note)

  await page.setViewportSize(PHONE)
  await page.getByRole('button', { name: 'Tiếp: việc đang dở' }).click()
  await expect(page.getByText('Bước 2 trên 4')).toBeVisible()
  const task = `Trả loa mượn ${Date.now()}`
  await page.getByRole('button', { name: 'Thêm việc khác' }).click()
  await page.getByLabel('Tên việc khác').fill(task)
  await page.getByLabel('Tên việc khác').press('Enter')
  await page.getByRole('button', { name: 'Tiếp: đồ dùng chung' }).click()
  await page.getByRole('button', { name: 'Quay lại' }).click()
  await expect(page.getByText(task)).toHaveCount(1)
  expect(await page.evaluate(fits)).toBe(true)
  await page.getByRole('button', { name: `Bỏ việc ${task}` }).click()
  await page.getByRole('button', { name: 'Tiếp: đồ dùng chung' }).click()
  await page.getByRole('button', { name: 'Tiếp: xem lại' }).click()
  await expect(page.getByRole('heading', { name: 'Giấy bầu Ban Chủ nhiệm' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Lên lịch ngày/ })).toBeVisible()
})

test('quản lý ban không vào được các trang khép năm và đồ dùng chung', async ({ page }) => {
  await loginAsUser(page, 'manager.a')
  await page.waitForURL(/\/(portal|admin)/)
  for (const path of ['/admin/years/rollover', '/admin/years/2027/handover', '/admin/shared-assets']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Trang này của Ban Chủ nhiệm' })).toBeVisible()
  }
})
