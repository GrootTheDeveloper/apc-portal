import { expect, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

test.describe('Thẻ thành viên (/portal/card)', () => {
  test('chưa đăng nhập mở /portal/card chuyển sang /login', async ({ page }) => {
    await page.goto('/portal/card')
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fportal%2Fcard/)
  })

  test('trang đang ẩn thì thẻ mời mở trang; bật lên có mã QR mở được, tải về một ảnh PNG; tắt là link hết mở', async ({ page, baseURL }) => {
    const setLevel = async (level: 'OFF' | 'NAME_PHOTO') => {
      const response = await page.request.put('/api/portal/privacy/consents', { data: { level }, headers: { origin: new URL(baseURL!).origin } })
      expect(response.ok(), await response.text()).toBe(true)
    }
    await loginAsUser(page, 'member.b')
    await page.waitForURL(/\/portal/)
    await setLevel('OFF')
    await page.goto('/portal/card')
    await expect(page.getByRole('article', { name: /^Thẻ thành viên / })).toBeVisible()
    await expect(page.getByRole('img', { name: 'Mã QR tới trang Gương mặt của bạn' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Xem trước' }).click()
    await expect(page).toHaveURL(/\/portal\/(privacy|featured-invite)$/)

    await setLevel('NAME_PHOTO')
    await page.goto('/portal/card')
    await expect(page.getByRole('img', { name: 'Mã QR tới trang Gương mặt của bạn' })).toBeVisible()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải thẻ về' }).click()])
    expect(download.suggestedFilename()).toMatch(/\.png$/)
    // Đường dẫn rút gọn (không có http://), dạng host/m/<mã>.
    const link = (await page.locator('span', { hasText: '/m/' }).first().innerText()).trim()
    expect(link).toMatch(/\/m\/[\w-]+$/)
    const path = `/m/${link.split('/m/')[1]}`
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await setLevel('OFF')
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible()
  })
})
