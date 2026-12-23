import { expect, test } from '@playwright/test'

test('bấm menu sang trang khác, hoặc bấm lại trang đang mở, thì lên đầu trang', async ({ page }) => {
  const scrollDown = () => page.evaluate('window.scrollTo({ top: 600, behavior: "instant" })')
  const top = () => page.evaluate('Math.round(window.scrollY)')
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/about')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await scrollDown()
  await page.locator('.site-nav').getByRole('link', { name: 'Tin tức' }).dispatchEvent('click')
  await expect(page).toHaveURL(/\/news$/)
  await expect.poll(top).toBe(0)

  for (let i = 0; i < 2; i++) {
    await scrollDown()
    await page.locator('.site-nav').getByRole('link', { name: 'Tin tức' }).dispatchEvent('click')
    await expect.poll(top).toBe(0)
  }
})

test('cuộn mượt bị ngắt giữa chừng thì vẫn lên tới đầu trang', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/about')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // Như khi ảnh vừa tải xong làm đổi bố cục: lệnh cuộn mượt không đi tới đâu.
  await page.evaluate('{ const go = window.scrollTo.bind(window); window.scrollTo = (to) => to.behavior === "instant" && go(to) }')
  await page.evaluate('window.scrollTo({ top: 600, behavior: "instant" })')
  await page.locator('.site-nav').getByRole('link', { name: 'Tin tức' }).dispatchEvent('click')
  await expect(page).toHaveURL(/\/news$/)
  await expect.poll(() => page.evaluate('Math.round(window.scrollY)')).toBe(0)
})
