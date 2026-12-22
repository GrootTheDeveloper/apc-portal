import { expect, test } from '@playwright/test'

test.describe('Trang lỗi (C6)', () => {
  test('không tải được mã của trang thì hiện màn lỗi, tải lại thì vào được', async ({ page }) => {
    // Khớp cả file nguồn khi chạy Vite dev lẫn file đã build (assets/LoginPage-<hash>.js).
    await page.route('**/LoginPage*', (route) => route.abort())
    await page.goto('/login')

    await expect(page.getByRole('heading', { name: 'Trang này chưa mở được' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Về trang chủ' })).toBeVisible()

    await page.unroute('**/LoginPage*')
    await page.getByRole('button', { name: 'Tải lại trang' }).click()
    await expect(page.locator('main').getByRole('button', { name: 'Đăng nhập' })).toBeVisible()
  })

  test('tệp mã cũ không còn vì vừa có bản mới: tự tải lại một lần rồi vào được', async ({ page }) => {
    await page.goto('/')
    // Chỉ hỏng tới lúc trang được tải lại.
    await page.route('**/NewsListPage*', (route) => route.abort())
    page.on('request', (request) => {
      if (request.isNavigationRequest()) void page.unroute('**/NewsListPage*')
    })
    await page.getByRole('navigation').getByRole('link', { name: 'Tin tức' }).first().click()
    await expect(page).toHaveURL(/\/news$/)
    await expect(page.locator('main h1')).toHaveText(/Có gì mới/)
  })

  test('mất mạng lúc sang trang chưa tải: báo rớt mạng, có mạng lại thì tự mở tiếp', async ({ page, context }) => {
    await page.goto('/')
    await expect(page.locator('main h1')).toBeVisible()
    await context.setOffline(true)
    await page.getByRole('navigation').getByRole('link', { name: 'Tin tức' }).first().click()
    await expect(page.getByRole('heading', { name: 'Rớt mạng rồi' })).toBeVisible()
    await context.setOffline(false)
    await expect(page.locator('main h1')).toHaveText(/Có gì mới/)
    await expect(page).toHaveURL(/\/news$/)
  })

  test('API lỗi 500 thì hiện 8 ký tự đầu của mã tham chiếu để người dùng báo lại', async ({ page }) => {
    // Lỗi 500 thật từ API: chuyển lượt gọi danh sách tin sang route chỉ có ở bản phát triển.
    // StrictMode (bản dev) gọi API hai lần, mỗi lần một mã, nên gom lại hết.
    const sent: (string | undefined)[] = []
    await page.route('**/api/public/news*', async (route) => {
      const response = await route.fetch({ url: new URL('/api/public/_test/500', route.request().url()).href })
      sent.push(response.headers()['x-request-id'])
      await route.fulfill({ response })
    })
    await page.goto('/news')

    const alert = page.getByRole('alert')
    await expect(alert).toContainText('Lỗi này do tụi mình')
    const shown = /kèm mã ([0-9a-f]{8}) /.exec(await alert.innerText())?.[1]
    expect(sent.map((id) => id?.slice(0, 8))).toContain(shown)
    await expect(alert.getByRole('button', { name: 'Thử lại' })).toBeVisible()
    await expect(alert.getByRole('link', { name: /^Nhắn fanpage/ })).toHaveAttribute('href', /^https?:/)
  })

  test('máy chủ đang thay bản mới, thử nhiều lần quá, mất mạng: mỗi chuyện một màn riêng', async ({ page }) => {
    let reply: 'updating' | 'busy' | 'offline' = 'updating'
    await page.route('**/api/public/news*', (route) =>
      reply === 'offline'
        ? route.abort()
        : reply === 'updating'
          ? route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>Bảo trì</h1>' })
          : route.fulfill({ status: 429, json: { error: 'rate_limited', message: 'Bạn thao tác quá nhanh.', retryAfter: 870 } }),
    )
    await page.goto('/news')
    const alert = page.getByRole('alert')
    await expect(alert).toContainText('Tụi mình đang sửa nhà')
    await expect(alert).not.toContainText('wifi')

    reply = 'busy'
    await alert.getByRole('button', { name: 'Thử lại' }).click()
    await expect(alert).toContainText('thử lại sau 15 phút nhé')
    await expect(alert.getByRole('link', { name: /^Nhắn fanpage/ })).toHaveAttribute('href', /^https?:/)

    reply = 'offline'
    await alert.getByRole('button', { name: 'Thử lại' }).click()
    await expect(alert).toContainText('Rớt mạng rồi')
  })
})
