import { expect, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Một lần đăng nhập cho cả luồng. Người giữ quyền kỹ thuật luôn có dòng nhật ký: chính lượt đăng nhập của mình.
// Không bấm đăng xuất cả CLB thật vì sẽ cắt phiên của các test đang chạy cùng.
test('người giữ quyền kỹ thuật đọc nhật ký, xem tình trạng hệ thống và ghi lần thử khôi phục', async ({ page }) => {
  const crashes: string[] = []
  page.on('pageerror', (error) => crashes.push(error.message))
  await loginAsAdmin(page, 'techadmin')
  const fits = async () => expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)

  await page.goto('/admin/audit-logs')
  const row = page.getByRole('button', { name: /đã (đăng nhập|nhập mã 2 bước)/ }).first()
  await expect(row).toContainText(/\d\d:\d\d/)
  await row.click()
  await expect(row).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: /^Xem chi tiết/ })).toBeVisible()

  await page.getByRole('button', { name: 'Sự kiện', exact: true }).click()
  await expect(page).toHaveURL(/area=events/)
  await page.getByRole('button', { name: 'Mọi hoạt động' }).click()
  await page.getByRole('searchbox', { name: 'Tên người hoặc công việc' }).fill('không có việc này đâu')
  await expect(page.getByText('Không thấy hoạt động nào khớp')).toBeVisible()
  await page.getByRole('button', { name: 'Bỏ lọc' }).click()
  await expect(row).toBeVisible()

  await page.goto('/admin/system')
  await expect(page.getByRole('heading', { name: /Hệ thống đang ổn định|Có \d+ việc cần xem/ })).toBeVisible()
  await expect(page.getByRole('listitem', { name: 'Cơ sở dữ liệu' })).toContainText('Đang chạy')

  await page.getByRole('button', { name: 'Ghi nhận đã thử' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Lưu' }).click()
  await expect(page.getByRole('listitem', { name: 'Thử khôi phục' })).toContainText('thành công')

  await page.getByRole('region', { name: 'Khi có sự cố' }).getByRole('button', { name: 'Đăng xuất cả CLB' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('kể cả bạn')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Quay lại' }).click()
  await expect(page.getByRole('alertdialog')).toBeHidden()

  await page.setViewportSize({ width: 390, height: 844 })
  await fits()
  await page.goto('/admin/audit-logs')
  await expect(row).toBeVisible()
  await fits()
  expect(crashes).toEqual([])
})
