import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

test('Ban Chủ nhiệm thêm ban, sửa link nhóm Zalo, lưu trữ rồi dùng lại', async ({ page }) => {
  const name = `Thử ${String(Date.now()).slice(-7)}`
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/organization/departments')
  await page.getByRole('link', { name: 'Thêm ban' }).click()

  const create = page.getByRole('dialog', { name: 'Thêm ban' })
  await create.getByRole('button', { name: 'Thêm ban' }).click()
  await expect(create.getByText('Bạn đặt tên ban giúp tụi mình nhé.')).toBeVisible()
  await create.getByLabel('Tên ban').fill(name)
  await create.getByRole('button', { name: 'Thêm ban' }).click()
  await expect(create).toHaveCount(0)

  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) })
  await expect(row.getByText('Chưa có link nhóm Zalo')).toBeVisible()
  await row.getByRole('link', { name: /^Sửa/ }).click()
  const edit = page.getByRole('dialog', { name: `Sửa Ban ${name}` })
  await expect(edit.getByRole('link', { name: 'Chọn trưởng ban' })).toHaveAttribute('href', /grant=DEPARTMENT_MANAGER&at=/)
  await edit.getByLabel(/^Link nhóm Zalo của ban/).fill('khong phai link')
  await edit.getByRole('button', { name: 'Lưu' }).click()
  await expect(edit.getByText('Link này chưa đúng')).toBeVisible()
  await edit.getByLabel(/^Link nhóm Zalo của ban/).fill('zalo.me/g/thu')
  await edit.getByRole('button', { name: 'Lưu' }).click()
  await expect(edit).toHaveCount(0)
  await expect(row.getByText('Có link nhóm Zalo')).toBeVisible()

  const menu = row.getByRole('button', { name: `Việc khác với Ban ${name}` })
  await menu.click()
  await row.getByRole('button', { name: 'Lưu trữ' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Lưu trữ ban' }).click()
  await expect(row.getByText('Lưu trữ', { exact: true }).first()).toBeVisible()
  await menu.click()
  await row.getByRole('button', { name: 'Dùng lại' }).click()
  await expect(row.getByText('Có link nhóm Zalo')).toBeVisible()

  // Dọn: ban thử không ở lại danh sách ban của các bài khác.
  await menu.click()
  await row.getByRole('button', { name: 'Lưu trữ' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Lưu trữ ban' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('trưởng ban không mở được trang Các ban', async ({ page }) => {
  await loginAsUser(page, 'manager.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/admin/organization/departments')
  await expect(page.getByRole('heading', { name: 'Trang này của Ban Chủ nhiệm' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Thêm ban' })).toHaveCount(0)
})
