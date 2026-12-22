/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const PHONE = { width: 390, height: 844 }
/** Chờ phông icon: chưa có phông thì icon hiện thành chữ và chiếm chỗ rộng hơn. */
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.fonts.ready.then(() => document.documentElement.scrollWidth <= window.innerWidth))).toBe(true)

const EMPTY = { live: [], next: null, tasks: [], department: null, failed: [] }
const names = ['Phan Quỳnh Như']
const TASKS = [
  { kind: 'EVENT_DRAFTS', count: 2, dueAt: null, first: { id: 'e1', title: 'Hội xuân', startAt: '2027-01-20T01:00:00Z', requested: false } },
  ...['POSTS', 'FOLLOW_UPS', 'DECISIONS', 'LOCKED', 'NEVER_SIGNED_IN'].map((kind) => ({ kind, count: 1, dueAt: null, names, first: { id: 'x', title: 'Bài thử', name: names[0], phoneNumber: null } })),
]
/** Thay câu trả lời của API để xem từng trạng thái của trang. */
const answer = (page: Page, body: object) => page.route('**/admin/today', (route) => (route.request().resourceType() === 'document' ? route.fallback() : route.fulfill({ json: body })))

test('trưởng ban: một lượt gọi ra việc của ban mình, mỗi dòng dẫn tới chỗ xử lý', async ({ page }) => {
  let calls = 0
  page.on('request', (request) => (calls += request.url().endsWith('/admin/today') ? 1 : 0))
  await loginAsUser(page, 'manager.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/admin')
  await expect(page.getByRole('heading', { level: 1, name: /^Ban mình đang có \d+ việc$/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Thành viên trong ban' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Lịch sắp tới của ban' })).toBeVisible()
  const people = page.getByRole('complementary', { name: 'Thành viên trong ban' })
  await expect(people).toContainText('User member.a')
  await expect(people).not.toContainText('User member.b')
  // Bản phát triển của React chạy hiệu ứng hai lần nên có thể gọi lặp cùng một địa chỉ.
  expect(calls).toBeLessThanOrEqual(2)

  await page.setViewportSize(PHONE)
  await noOverflow(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  const drafts = page.getByRole('listitem').filter({ hasText: 'sự kiện nháp' })
  await drafts.getByRole('link', { name: 'Xem' }).click()
  await expect(page).toHaveURL(/\/admin\/events(\/|\?view=draft)/)
})

test('Ban Chủ nhiệm: điện thoại hiện năm việc rồi mở thêm; hết việc; một nguồn lỗi thì không báo hết việc', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.setViewportSize(PHONE)
  await answer(page, { ...EMPTY, tasks: TASKS })
  await page.goto('/admin')
  await expect(page.getByRole('heading', { level: 1, name: '6 việc đang chờ bạn' })).toBeVisible()
  const last = page.getByRole('heading', { name: 'Quỳnh Như chưa đăng nhập Portal lần nào' })
  await expect(last).toBeHidden()
  await page.getByRole('button', { name: 'Xem thêm 1 việc' }).click()
  await expect(last).toBeVisible()
  await noOverflow(page)

  await page.unroute('**/admin/today')
  await answer(page, EMPTY)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Hôm nay đã xong hết việc' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: 'Tạo sự kiện' })).toHaveCount(1)
  await noOverflow(page)

  await page.unroute('**/admin/today')
  await answer(page, { ...EMPTY, failed: ['posts'] })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('chưa tải được vài loại việc')
  await expect(page.getByRole('heading', { name: 'Hôm nay đã xong hết việc' })).toHaveCount(0)
})
