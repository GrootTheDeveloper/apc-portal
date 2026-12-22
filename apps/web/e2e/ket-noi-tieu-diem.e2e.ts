import { expect, type Page, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

/** Đợt tuyển giả lập để không phụ thuộc đợt nào đang mở trong dữ liệu mẫu. */
async function openRound(page: Page) {
  const round = {
    id: 'r1',
    title: 'Đợt thử',
    slug: 'dot-thu',
    description: 'Mô tả',
    audience: 'Sinh viên UMT',
    requirements: 'Ham học',
    status: 'OPEN',
    opensAt: inDays(-1),
    closesAt: inDays(5),
    questions: [],
    allowUndecided: true,
    departments: [{ id: 'd1', name: 'Ban Kỹ thuật', code: 'ky-thuat' }],
    createdAt: inDays(-2),
    updatedAt: inDays(-2),
  }
  await page.route('**/api/public/recruitment-rounds/dot-thu', (route) => route.fulfill({ json: round }))
}

test('mất mạng lúc mở trang: báo lỗi và thử lại được, không bị đẩy ra trang đăng nhập', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)

  await page.route('**/api/auth/me', (route) => route.abort())
  await page.goto('/portal/feed')
  await expect(page.getByRole('alert')).toContainText('Rớt mạng rồi')
  await expect(page).toHaveURL(/\/portal\/feed/)

  await page.unroute('**/api/auth/me')
  await page.getByRole('button', { name: 'Thử lại ngay' }).click()
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached()
  await expect(page.getByText('Rớt mạng rồi')).toHaveCount(0)
})

test('sang trang khác thì tiêu điểm tới tiêu đề trang mới', async ({ page }) => {
  await page.goto('/news')
  await page.getByRole('navigation').getByRole('link', { name: 'Dự án' }).first().click()
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.locator('main h1')).toBeFocused()
})

test('đơn ứng tuyển: bỏ trống thì con trỏ tới ô sai đầu tiên, lỡ bấm Lùi thì được hỏi và giữ nguyên chữ', async ({ page }) => {
  await openRound(page)
  await page.goto('/recruitment')
  await page.goto('/recruitment/dot-thu/apply')

  const name = page.getByLabel('Họ và tên')
  await page.getByRole('button', { name: /Tiếp tục/ }).click()
  await expect(name).toBeFocused()
  await expect(name).toHaveAccessibleDescription('Bạn ghi đủ họ và tên giúp tụi mình nhé.')

  await name.fill('Nguyễn Văn Thử')
  await expect(name).not.toHaveAttribute('aria-invalid', 'true')
  await page.getByRole('link', { name: 'Về trang chủ' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Bạn chưa lưu phần này' })
  await dialog.getByRole('button', { name: 'Viết tiếp' }).click()
  await expect(name).toHaveValue('Nguyễn Văn Thử')
})
