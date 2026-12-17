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
    // StrictMode (bản dev) gọi API hai lần, mỗi lần một mã, nên gom lại hết.
    const sent: (string | undefined)[] = []
    await page.route('**/api/public/news*', async (route) => {
      const response = await route.fetch({ url: new URL('/api/public/_test/500', route.request().url()).href })
      sent.push(response.headers()['x-request-id'])
      await route.fulfill({ response })
    })
    await page.goto('/news')

    const alert = page.getByRole('alert')
    await expect(alert).toContainText('Mã tham chiếu: ')
    const shown = (await alert.innerText()).match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g) ?? []
    expect(shown).toHaveLength(1)
    expect(sent).toContain(shown[0])
    await expect(alert.getByRole('button', { name: 'Thử lại' })).toBeVisible()
  })
})
