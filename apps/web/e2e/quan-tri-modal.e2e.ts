import { expect, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

test('quản trị: không có header và footer trang web; chi tiết mở modal, giữ bộ lọc và danh sách phía sau', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/accounts?status=using')
  await page.getByRole('searchbox', { name: 'Tên hoặc email' }).fill('member.a')
  await expect(page.locator('.site-nav, footer')).toHaveCount(0)

  await page.getByRole('link', { name: 'User member.a' }).click()
  const modal = page.getByRole('dialog', { name: 'Tài khoản của User member.a' })
  await expect(modal.getByRole('heading', { name: 'User member.a' })).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/accounts\/[^/?]+$/)

  await modal.getByRole('button', { name: 'Đóng' }).first().click()
  await expect(modal).toHaveCount(0)
  await expect(page).toHaveURL(/\/admin\/accounts\?status=using$/)
  // Đóng rồi bấm Lùi là rời danh sách, không mở lại hộp vừa đóng.
  await page.goBack()
  await expect(page).not.toHaveURL(/\/admin\/accounts/)
  await expect(modal).toHaveCount(0)

  // Nhập dở rồi đóng thì hỏi lại; từ chối thì modal còn nguyên.
  await page.goto('/admin/members/new')
  const form = page.getByRole('dialog', { name: 'Thêm thành viên' })
  await form.getByLabel('Họ và tên').fill('Nhập dở')
  const leave = page.getByRole('alertdialog', { name: 'Bạn chưa lưu phần này' })
  await page.keyboard.press('Escape')
  await leave.getByRole('button', { name: 'Viết tiếp' }).click()
  await expect(form.getByLabel('Họ và tên')).toHaveValue('Nhập dở')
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
  await expect(page.getByRole('dialog', { name: 'Tài khoản của User member.b' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).first().click()
  // Hộp còn mở thì ô tìm phía sau chưa nhận chữ.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Bảng chỉ hiện 10 dòng đầu, nên tìm lại đúng người thay vì trông vào thứ tự.
  await page.getByRole('searchbox', { name: 'Tên hoặc email' }).fill('member.b')
  await expect(link).toBeVisible()
  await link.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('hồ sơ thành viên: tab trên hàng đầu, nút Thao tác mở modal ngay trên hồ sơ', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/members')
  await page.getByRole('button', { name: 'Tìm toàn CLB' }).click()
  await page.getByRole('textbox', { name: 'Tìm trong mọi năm' }).fill('member.a')
  // Từ khóa có thể là MSSV nên không nằm trên URL.
  await expect(page).toHaveURL(/\/admin\/search$/)
  await page.getByRole('link', { name: /^User member\.a/ }).click()
  await expect(page.getByRole('heading', { name: /User member\.a/ })).toBeVisible()

  const tabs = page.getByRole('navigation', { name: 'Chi tiết thành viên' })
  await tabs.getByRole('link', { name: 'Nhật ký' }).click()
  await expect(page).toHaveURL(/\?tab=logs$/)
  await expect(page.getByRole('heading', { name: 'Nhật ký 30 ngày gần nhất' })).toBeVisible()

  const menu = page.getByText('Thao tác', { exact: false }).first()
  await menu.click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Giao vai' })).toBeHidden()
  await menu.click()
  await page.locator('.record-menu').getByRole('link', { name: 'Giao vai' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()
  // Đóng modal thì về đúng tab đang xem.
  await modal.getByRole('button', { name: 'Đóng' }).first().click()
  await expect(page).toHaveURL(/\?tab=logs$/)
})

test('điện thoại: các ô chọn nằm trong tấm Lọc, chọn là lọc ngay, bấm Lùi chỉ đóng tấm', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/members')
  const people = page.locator('.admin-table')
  await expect(people.locator('tbody tr').first()).toBeInViewport()
  expect((await people.locator('tbody tr').first().boundingBox())!.y).toBeLessThan(330)
  await page.getByLabel('Tên hoặc MSSV').fill('member.')
  await expect(people.getByRole('link', { name: 'User member.b', exact: true })).toBeVisible()

  const open = page.getByRole('button', { name: /^Lọc/ })
  await expect(open).toHaveAccessibleName('Lọc')
  await open.click()
  const sheet = page.getByRole('dialog', { name: 'Lọc danh sách' })
  await sheet.getByRole('combobox', { name: 'Ban', exact: true }).selectOption({ label: 'Ban A' })
  await expect(page).toHaveURL(/departmentId=/)
  await expect(people.getByRole('link', { name: 'User member.b', exact: true })).toHaveCount(0)
  // Thứ tự: năm sau, năm nay, năm trước.
  await sheet.getByLabel('Năm học').selectOption({ index: 2 })
  await expect(page).toHaveURL(/year=/)

  await page.goBack()
  await expect(sheet).toHaveCount(0)
  await expect(page).toHaveURL(/departmentId=.*year=/)
  await expect(open).toHaveAccessibleName(/đang bật 2/)
  await expect(open).toBeFocused()
  // Đổi năm học không làm mất từ khóa đang tìm.
  await expect(page.getByLabel('Tên hoặc MSSV')).toHaveValue('member.')

  await open.click()
  await sheet.getByRole('button', { name: 'Xóa lọc' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page).toHaveURL(/\/admin\/members$/)
  await expect(open).toHaveAccessibleName('Lọc')
  await expect(people.getByRole('link', { name: 'User member.b', exact: true })).toBeVisible()
})
