import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const PHONE = { width: 390, height: 844 }

test('kế hoạch năm: thêm việc, hủy rồi hoàn tác, tạo buổi từ việc, xem lại ở Các năm', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/plan')
  const title = `Hội thử ${Date.now()}`

  await page.getByRole('button', { name: 'Thêm việc' }).click()
  const form = page.getByRole('dialog', { name: 'Thêm việc' })
  // Để trống tên thì lỗi nằm ngay ở ô, hộp không đóng.
  await form.getByRole('button', { name: 'Thêm việc' }).click()
  await expect(form.getByLabel('Tên', { exact: false }).first()).toHaveAttribute('aria-invalid', 'true')
  await form.getByLabel('Tên', { exact: false }).first().fill(title)
  await form.getByRole('button', { name: 'Thêm việc' }).click()
  await expect(form).toHaveCount(0)

  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name: title }) }).last()
  await expect(card.getByText('Chưa có người phụ trách')).toBeVisible()
  await card.getByRole('button', { name: `Việc khác với ${title}` }).click()
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(card.getByText('Đã hủy', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Hoàn tác' }).click()

  await card.getByRole('button', { name: 'Tạo buổi' }).click()
  const event = page.getByRole('dialog', { name: `Tạo buổi: ${title}` })
  await expect(event.getByLabel('Tên buổi')).toHaveValue(title)
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  await event.getByLabel('Bắt đầu').fill(`${day}T18:00`)
  await event.getByLabel('Kết thúc').fill(`${day}T20:00`)
  await event.getByRole('button', { name: 'Tạo buổi nháp' }).click()
  await expect(page).toHaveURL(/\/admin\/events\/[^/]+$/)

  await page.goto('/admin/years')
  await page.getByRole('row', { name: /Đang chạy/ }).getByRole('link').click()
  await expect(page).toHaveURL(/\/admin\/years\/\d{4}$/)
  await page.getByRole('button', { name: title }).click()
  const program = page.getByRole('dialog', { name: title })
  await expect(program.getByText('Chưa có lời dặn nào.')).toBeVisible()
  // Đang ở năm nay thì không có gì để chép sang.
  await expect(program.getByRole('button', { name: 'Chép sang năm nay' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(program).toHaveCount(0)
})

test('năm chưa có dữ liệu vẫn mở được và chép được từ năm trước', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.setViewportSize(PHONE)
  await page.goto('/admin/plan?year=2094')
  await expect(page.getByText('Năm học 2094-2095 hiện chưa có việc nào')).toBeVisible()
  await page.getByRole('button', { name: 'Chép từ 2093-2094' }).click()
  await expect(page.getByRole('dialog').getByText('Năm học 2093-2094 cũng chưa có việc nào')).toBeVisible()
  await page.goto('/admin/years/2094')
  await expect(page.getByText('Năm học 2094-2095 chưa có chương trình nào.')).toBeVisible()
  expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
})

test('quản lý ban chỉ xem kế hoạch, không vào được Các năm', async ({ page }) => {
  await loginAsUser(page, 'manager.a')
  await page.waitForURL(/\/(portal|admin)/)
  await page.goto('/admin/plan')
  await expect(page.getByRole('link', { name: 'Kế hoạch năm' }).first()).toBeVisible()
  await expect(page.getByLabel('Năm học')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm việc' })).toHaveCount(0)
  await page.goto('/admin/years')
  await expect(page.getByRole('heading', { name: 'Trang này của Ban Chủ nhiệm' })).toBeVisible()
})
