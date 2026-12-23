import { expect, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Một lần đăng nhập cho cả luồng: mã 2 lớp không dùng lại được trong cùng 30 giây.
test('Ban Chủ nhiệm sửa mẫu lời nhắn, đưa về mẫu gốc và xem thư đã gửi', async ({ page }) => {
  const crashes: string[] = []
  page.on('pageerror', (error) => crashes.push(error.message))
  page.on('console', (message) => {
    // Lỗi 422 cố ý ở dưới cũng được trình duyệt ghi ra console.
    if (message.type() === 'error' && !message.text().includes('Failed to load resource')) crashes.push(message.text())
  })
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/message-templates?key=APPLICATION_WAITLISTED')

  const body = page.getByRole('textbox', { name: 'Nội dung' })
  const preview = page.getByRole('region', { name: 'Xem trước' })
  await expect(preview).toContainText('Thân chào bạn Nhi')

  // Mục lạ thì không lưu được, lỗi nằm ngay dưới ô.
  const original = await body.inputValue()
  await body.fill(`${original} {Lương}`)
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByText(/Mẫu này không có mục \{Lương\}/)).toBeVisible()

  await body.fill(`${original}\nHẹn sớm gặp lại.`)
  await expect(preview).toContainText('Hẹn sớm gặp lại.')
  await expect(page.getByRole('button', { name: 'Gửi thử cho mình' })).toBeDisabled()
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status').getByText('Đã lưu lời mới.')).toBeVisible()
  await page.reload()
  await expect(body).toHaveValue(/Hẹn sớm gặp lại/)

  await page.getByRole('button', { name: 'Đưa về mẫu gốc' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Đưa về mẫu gốc' }).click()
  await expect(body).not.toHaveValue(/Hẹn sớm gặp lại/)

  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/admin/message-templates', '/admin/email-deliveries']) {
    await page.goto(path)
    await expect(page.getByText(path.endsWith('templates') ? 'Chèn mục tự điền' : /trên \d+ thư|Chưa có thư nào/)).toBeVisible()
    expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
  }
  await expect(page.getByRole('heading', { name: 'Hộp thư gửi đi' })).toBeVisible()

  // Hộp thư chưa nối và danh sách dài hơn một trang: dựng bằng câu trả lời giả.
  await page.route('**/admin/email/status', (route) => route.fulfill({ json: { from: '', configured: false } }))
  await page.route(
    (url) => url.pathname.endsWith('/admin/email-deliveries') && url.searchParams.has('pageSize'),
    (route) => {
      const current = Number(new URL(route.request().url()).searchParams.get('page'))
      const at = new Date().toISOString()
      const items = Array.from({ length: current === 1 ? 20 : 5 }, (_, index) => ({
        id: `gia-${current}-${index}`, type: 'TEST', status: 'SENT', attempts: 1, nextAttemptAt: at, lastError: null, createdAt: at, updatedAt: at,
        department: null, recipient: `ban${current}-${index}@example.com`, recipientName: `Bạn ${current}-${index}`, context: null,
      }))
      return route.fulfill({ json: { items, total: 25, page: current, pageSize: 20, counts: { all: 25, failed: 0, waiting: 0 } } })
    },
  )
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Chưa kết nối hộp thư' })).toBeVisible()
  await expect(page.getByText('20 trên 25 thư')).toBeVisible()
  await page.getByRole('button', { name: 'Xem thêm' }).click()
  await expect(page.getByRole('link', { name: 'Bạn 2-4' })).toBeVisible()
  await expect(page.getByText('25 trên 25 thư')).toBeVisible()
  expect(crashes).toEqual([])
})
