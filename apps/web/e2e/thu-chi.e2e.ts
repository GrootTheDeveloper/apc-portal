import { readFileSync } from 'node:fs'

import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const PHONE = { width: 390, height: 844 }
const RECEIPT = 'public/assets/home/photos/award.jpg'

test('ghi khoản chi thiếu ảnh, thêm ảnh, tải sổ, bỏ khoản rồi lấy lại', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/ledger')
  await expect(page.getByRole('heading', { level: 1, name: 'Sổ thu chi' })).toBeVisible()
  const title = `Quà mini-game ${Date.now()}`
  const row = page.getByRole('row').filter({ hasText: title })

  // Ghi ở ô bên phải: để trống thì lỗi nằm ngay ở ô, đủ rồi thì khoản hiện trong bảng, nền vàng vì chưa có ảnh.
  await page.getByRole('button', { name: 'Ghi vào sổ' }).click()
  await expect(page.getByLabel('Số tiền')).toHaveAttribute('aria-invalid', 'true')
  await page.getByLabel('Số tiền').pressSequentially('500000')
  await expect(page.getByLabel('Số tiền')).toHaveValue('500.000')
  await page.getByLabel('Tên khoản').fill(title)
  await page.getByRole('button', { name: 'Ghi vào sổ' }).click()
  await expect(row).toContainText('Thiếu ảnh')
  await expect(row).toContainText('−500.000')
  await expect(page.getByLabel('Số tiền')).toHaveValue('')

  // Bấm vào chỗ thiếu ảnh để thêm.
  await row.getByRole('button', { name: /Thiếu ảnh/ }).click()
  const dialog = page.getByRole('dialog', { name: title })
  await dialog.locator('input[type=file]').setInputFiles(RECEIPT)
  await expect(dialog.getByText('Đã tải lên')).toBeVisible()
  await dialog.getByRole('button', { name: 'Lưu' }).click()
  await expect(dialog).toHaveCount(0)
  const image = await row.getByRole('link', { name: /Có ảnh/ }).getAttribute('href')
  expect((await page.request.get(image!)).headers()['content-type']).toMatch(/^image\//)

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải sổ về Excel' }).click()])
  expect(file.suggestedFilename()).toMatch(/^apc-thu-chi-\d{4}-\d{4}\.csv$/)
  expect(readFileSync(await file.path(), 'utf8')).toContain(title)

  await row.getByRole('button', { name: title, exact: true }).click()
  await dialog.getByRole('button', { name: 'Bỏ khoản này' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Bỏ khoản này' }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(row).toHaveCount(1)
})

test('điện thoại: mở ô ghi bằng nút, không tràn ngang', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/ledger')
  await page.getByRole('button', { name: 'Ghi khoản mới' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ghi một khoản mới' })
  await dialog.getByRole('button', { name: 'Thu', exact: true }).click()
  await expect(dialog.getByText('Ảnh hóa đơn')).toHaveCount(0)
  await dialog.getByLabel('Số tiền').fill('2000000')
  const title = `Quỹ học kỳ ${Date.now()}`
  await dialog.getByLabel('Tên khoản').fill(title)
  await dialog.getByRole('button', { name: 'Ghi vào sổ' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: title })).toBeVisible()
  await expect(page.getByText('+2.000.000').first()).toBeVisible()
  expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
})

test('thành viên không mở được sổ thu chi', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL((url) => url.pathname !== '/login')
  await page.goto('/admin/ledger')
  await expect(page.getByRole('heading', { name: 'Sổ thu chi' })).toHaveCount(0)
  expect((await page.request.get('/api/admin/ledger')).status()).toBe(403)
})
