import { expect, test } from '@playwright/test'

test.describe('Trang lỗi (C6)', () => {
  test('không tải được mã của trang thì hiện màn lỗi, tải lại thì vào được', async ({ page }) => {
    // Khớp cả file nguồn khi chạy Vite dev lẫn file đã build (assets/LoginPage-<hash>.js).
    await page.route('**/LoginPage*', (route) => route.abort())
    await page.goto('/login')

    await expect(page.getByRole('heading', { name: 'Không mở được trang này' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Về trang chủ' })).toBeVisible()

    await page.unroute('**/LoginPage*')
    await page.getByRole('button', { name: 'Tải lại trang' }).click()
    await expect(page.locator('main').getByRole('button', { name: 'Đăng nhập' })).toBeVisible()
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
  })
})
