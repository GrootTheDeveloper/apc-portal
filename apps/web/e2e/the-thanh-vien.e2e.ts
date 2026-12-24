import { readFileSync } from 'node:fs'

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
    await expect(page.getByRole('img', { name: /^Mặt trước thẻ của / })).toBeVisible()
    await expect(page.getByRole('img', { name: /có mã QR/ })).toHaveCount(0)
    await page.getByRole('link', { name: 'Xem trước' }).click()
    await expect(page).toHaveURL(/\/portal\/(privacy|featured-invite)$/)

    await setLevel('NAME_PHOTO')
    await page.goto('/portal/card')
    await expect(page.getByRole('img', { name: /có mã QR/ })).toBeVisible()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải mặt trước' }).click()])
    expect(download.suggestedFilename()).toMatch(/\.png$/)
    // Mã QR trong ảnh tải về phải vuông, bị bóp là quét không ra.
    const png = readFileSync(await download.path()).toString('base64')
    const size = await page.evaluate(async (data) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 200 })
      const context = canvas.getContext('2d')!
      context.drawImage(image, -722, -1032)
      const { data: dots } = context.getImageData(0, 0, 200, 200)
      const dark = Array.from({ length: 200 * 200 }, (_, index) => index).filter((index) => dots[index * 4]! < 100)
      const span = (values: number[]) => values.reduce((most, value) => Math.max(most, value), 0) - values.reduce((least, value) => Math.min(least, value), 200)
      return { width: span(dark.map((index) => index % 200)), height: span(dark.map((index) => Math.floor(index / 200))) }
    }, png)
    expect(size.width).toBeGreaterThan(170)
    expect(Math.abs(size.width - size.height)).toBeLessThan(4)
    await page.getByRole('button', { name: 'Mặt sau', exact: true }).click()
    await expect(page.getByRole('img', { name: /^Mặt sau thẻ của .*có mã QR/ })).toBeVisible()
    const [back] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải mặt sau' }).click()])
    expect(back.suggestedFilename()).toBe('the-thanh-vien-apc-mat-sau.png')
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
