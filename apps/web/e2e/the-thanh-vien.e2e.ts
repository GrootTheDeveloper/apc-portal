import { expect, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

test.describe('Thẻ thành viên (/portal/card)', () => {
  test('chưa đăng nhập mở /portal/card chuyển sang /login', async ({ page }) => {
    await page.goto('/portal/card')
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fportal%2Fcard/)
  })

  test('thành viên thấy QR, link của mình mở ra 404 khi chưa bật đồng ý công khai', async ({ page }) => {
    await loginAsUser(page, 'member.b')
    await page.waitForURL(/\/portal/)
    await page.goto('/portal/card')

    await expect(page.getByRole('img', { name: 'Mã QR tới trang Gương mặt của bạn' })).toBeVisible()
    // Đường dẫn rút gọn (không có http://), dạng host/m/<mã>.
    const link = (await page.locator('span', { hasText: '/m/' }).first().innerText()).trim()
    expect(link).toMatch(/\/m\/[\w-]+$/)
    await expect(page.getByRole('article', { name: /^Thẻ thành viên / })).toBeVisible()

    await page.goto(`/m/${link.split('/m/')[1]}`)
    await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible()
  })

  test('Tải thẻ về xuất một ảnh PNG gồm hai mặt', async ({ page }) => {
    await loginAsUser(page, 'member.b')
    await page.waitForURL(/\/portal/)
    await page.goto('/portal/card')
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải thẻ về' }).click()])
    expect(download.suggestedFilename()).toMatch(/\.png$/)
  })
})
