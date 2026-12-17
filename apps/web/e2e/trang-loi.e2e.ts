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
    await expect(page.getByRole('button', { name: 'Đăng nhập →' })).toBeVisible()
  })

  test('API lỗi 500 thì hiện đúng mã tham chiếu của phản hồi, không lặp lại', async ({ page }) => {
    // Lỗi 500 thật từ API: chuyển lượt gọi danh sách tin sang route chỉ có ở bản phát triển.
    await page.route('**/api/public/news*', async (route) => {
      const response = await route.fetch({ url: new URL('/api/public/_test/500', route.request().url()).href })
      await route.fulfill({ response })
    })
    const failed = page.waitForResponse('**/api/public/news*')
    await page.goto('/news')

    const requestId = (await failed).headers()['x-request-id']
    expect(requestId).toBeTruthy()
    const alert = page.getByRole('alert')
    await expect(alert).toContainText(`Mã tham chiếu: ${requestId}`)
    expect((await alert.innerText()).split(requestId)).toHaveLength(2)
    await expect(alert.getByRole('button', { name: 'Thử lại' })).toBeVisible()
  })
})
