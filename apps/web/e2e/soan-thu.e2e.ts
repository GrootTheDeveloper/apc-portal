import { expect, test } from '@playwright/test'

import { loginAsAdmin, noOverflow } from './helpers.js'

// Một lần đăng nhập cho cả luồng: mã 2 lớp không dùng lại được trong cùng 30 giây.
test('Ban Chủ nhiệm soạn thư, lưu nháp, gửi đi rồi chỉ còn xem', async ({ page }) => {
  const crashes: string[] = []
  page.on('pageerror', (error) => crashes.push(error.message))
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/mailings')
  await page.getByRole('link', { name: 'Soạn thư mới' }).click()

  const subject = `Lịch họp ${Date.now()}`
  const body = page.getByRole('textbox', { name: 'Nội dung' })
  const preview = page.getByRole('region', { name: 'Xem trước' })
  await page.getByRole('textbox', { name: 'Tiêu đề' }).fill(subject)
  await body.fill('Chào ')
  await page.getByRole('button', { name: 'Tên', exact: true }).click()
  await expect(body).toHaveValue('Chào {Tên}')
  await body.fill('Chào {Tên},\nXem lịch ở https://example.com/lich nhé.')
  await expect(preview).toContainText('Chào Nhi')
  await expect(preview.getByRole('link', { name: 'https://example.com/lich' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gửi thử cho mình' })).toBeDisabled()

  // Lưu lần đầu: sang địa chỉ của thư, không bị hộp "chưa lưu" chặn.
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(page).toHaveURL(/\/admin\/mailings\/(?!new)[\w-]+$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(body).toHaveValue(/Xem lịch ở/)

  const count = page.locator('main summary')
  await expect(count).toHaveText(/\d+ người sẽ nhận/)
  const everyone = await count.innerText()
  await page.getByRole('button', { name: 'Ban Chủ nhiệm', exact: true }).click()
  await expect(count).toHaveText(/\d+ người sẽ nhận/)
  await expect(count).not.toHaveText(everyone)
  await count.click()
  await expect(page.getByText('board@example.com')).toBeVisible()

  // Máy chủ chạy bài này có thể chưa nối hộp thư, hoặc không nên gửi thật: chặn đúng lệnh gửi và giả thư đã gửi.
  await page.route('**/admin/email/status', (route) => route.fulfill({ json: { from: 'apc@example.com', configured: true, failing: false, replyTo: null } }))
  await page.route('**/public/about', async (route) => route.fulfill({ json: { ...(await (await route.fetch()).json()), canSendEmail: true } }))
  let sent: { expected: number } | undefined
  await page.route('**/admin/mailings/*/send', async (route) => {
    sent = route.request().postDataJSON()
    const id = route.request().url().split('/').at(-2)!
    const mailing = await (await page.request.get(`/api/admin/mailings/${id}`)).json()
    await page.route(`**/api/admin/mailings/${id}`, (again) =>
      again.fulfill({
        json: { ...mailing, status: 'SENT', audienceLabel: 'Ban Chủ nhiệm', recipientCount: sent!.expected, sentAt: new Date().toISOString(), sentBy: mailing.createdBy, progress: { sent: 0, failed: 0, waiting: sent!.expected } },
      }),
    )
    await route.fulfill({ status: 202, json: { sent: sent!.expected } })
  })
  await page.reload()
  await page.getByRole('button', { name: 'Ban Chủ nhiệm', exact: true }).click()
  await expect(count).toHaveText(/\d+ người sẽ nhận/)
  await page.getByRole('button', { name: 'Gửi thư' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Ban Chủ nhiệm')
  await expect(dialog).toContainText('không thu lại được')
  await dialog.getByRole('button', { name: 'Gửi thư' }).click()

  await expect(page.getByText(/Đang gửi 0 trên \d+/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Xem từng thư đã gửi' })).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
  expect(sent?.expected).toBeGreaterThan(0)
  expect(crashes).toEqual([])

  await page.setViewportSize({ width: 390, height: 844 })
  await noOverflow(page)
  for (const path of ['/admin/mailings', '/admin/mailings/new']) {
    await page.goto(path)
    await expect(page.getByText(path.endsWith('new') ? 'Người nhận sẽ thấy' : subject)).toBeVisible()
    await noOverflow(page)
  }
})
