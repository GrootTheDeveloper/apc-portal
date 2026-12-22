import { expect, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

test('quản trị: không có header và footer trang web; chi tiết mở modal, giữ bộ lọc và danh sách phía sau', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/accounts?status=ACTIVE')
  await expect(page.locator('.site-nav, footer')).toHaveCount(0)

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
  const leave = page.getByRole('alertdialog', { name: 'Bạn chưa lưu phần này' })
  await page.keyboard.press('Escape')
  await leave.getByRole('button', { name: 'Viết tiếp' }).click()
  await expect(form.getByLabel('họ tên')).toHaveValue('Nhập dở')
  await form.getByRole('button', { name: 'Đóng' }).click()
  await leave.getByRole('button', { name: 'Bỏ đi' }).click()
  await expect(form).toHaveCount(0)
})

test('mở thẳng link chi tiết thì danh sách vẫn nằm phía sau, bấm Lùi đóng modal', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/accounts?q=member.b')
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

test('hồ sơ thành viên: tab trên hàng đầu, nút Thao tác mở modal ngay trên hồ sơ', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/members?q=member.a')
  await page.getByRole('link', { name: 'User member.a', exact: true }).click()
  await expect(page.getByRole('heading', { name: /User member\.a/ })).toBeVisible()

  const tabs = page.getByRole('navigation', { name: 'Chi tiết thành viên' })
  await tabs.getByRole('link', { name: 'Vai trò' }).click()
  await expect(page).toHaveURL(/\?tab=roles$/)
  await expect(page.getByRole('columnheader', { name: 'Ngày hết hạn' })).toBeVisible()

  const menu = page.getByText('Thao tác', { exact: false }).first()
  await menu.click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Vai trò và phạm vi' })).toBeHidden()
  await menu.click()
  await page.locator('.record-menu').getByRole('link', { name: 'Tài khoản đăng nhập' }).click()
  const modal = page.getByRole('dialog', { name: 'Tài khoản' })
  await expect(modal).toBeVisible()
  // Đóng modal thì về đúng tab đang xem.
  await modal.getByRole('button', { name: 'Đóng' }).click()
  await expect(page).toHaveURL(/\?tab=roles$/)
})
