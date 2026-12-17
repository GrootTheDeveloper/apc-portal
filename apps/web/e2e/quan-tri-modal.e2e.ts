import { expect, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

test('quản trị: không có header và footer trang web; chi tiết mở modal, giữ bộ lọc và danh sách phía sau', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/accounts?status=ACTIVE')
  await expect(page.locator('nav.site-nav, .site-footer')).toHaveCount(0)

  await page.getByRole('link', { name: 'User member.a' }).click()
  const modal = page.getByRole('dialog', { name: 'Chi tiết tài khoản' })
  await expect(modal.getByRole('heading', { name: 'User member.a' })).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/accounts\/[^/?]+$/)

  await modal.getByRole('button', { name: 'Đóng' }).click()
  await expect(modal).toHaveCount(0)
  await expect(page).toHaveURL(/\/admin\/accounts\?status=ACTIVE$/)

  // Nhập dở rồi đóng thì hỏi lại; từ chối thì modal còn nguyên.
  await page.getByRole('button', { name: '+ Tạo tài khoản' }).click()
  const form = page.getByRole('dialog', { name: 'Tạo tài khoản' })
  await form.getByLabel('họ tên').fill('Nhập dở')
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.keyboard.press('Escape')
  await expect(form.getByLabel('họ tên')).toHaveValue('Nhập dở')
  page.once('dialog', (dialog) => dialog.accept())
  await form.getByRole('button', { name: 'Đóng' }).click()
  await expect(form).toHaveCount(0)
})

test('mở thẳng link chi tiết thì danh sách vẫn nằm phía sau, bấm Lùi đóng modal', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/accounts')
  const link = page.getByRole('link', { name: 'User member.b' })
  const href = await link.getAttribute('href')
  await page.goto(href!)
  await expect(page.getByRole('dialog', { name: 'Chi tiết tài khoản' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click()
  await expect(link).toBeVisible()
  await link.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
