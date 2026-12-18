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

    await expect(page.getByRole('img', { name: 'Mã QR tới hồ sơ công khai của bạn' })).toBeVisible()
    const link = (await page.locator('p', { hasText: '/m/' }).first().innerText()).trim()
    expect(link).toMatch(/\/m\/[\w-]+$/)

    await page.goto(new URL(link).pathname)
    await expect(page.getByText('404').first()).toBeVisible()
  })
})
