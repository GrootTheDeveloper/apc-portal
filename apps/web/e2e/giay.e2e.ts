import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

// Khảo sát và giấy xác nhận: chốt buổi là có giấy, tải được, người ngoài kiểm được, sửa thành vắng thì giấy bị thu hồi.

const tag = Date.now().toString(36)
const title = `Buổi có giấy ${tag}`
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()

let board: Page
let member: Page
let origin: string
let eventId = ''
let seatId = ''

async function call<T>(page: Page, method: string, path: string, data?: unknown): Promise<T> {
  const response = await page.request.fetch(`/api${path}`, { method, data, headers: { origin } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  member = await (await browser.newContext({ baseURL })).newPage()
  // Hộp in của trình duyệt không bấm được trong test: đếm số lần gọi.
  await member.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute('data-printed', String(Number(document.documentElement.getAttribute('data-printed') ?? 0) + 1))
  })
  await loginAsAdmin(board, 'board')
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)

  const me = await call<{ id: string }>(member, 'GET', '/portal/me/profile')
  const event = await call<{ id: string }>(board, 'POST', '/admin/events', {
    title, description: 'Buổi thử', eventType: 'Workshop', audience: 'PUBLIC', startAt: inHours(-3), endAt: inHours(-1), location: 'Phòng 502', capacity: 40,
  })
  eventId = event.id
  await call(board, 'POST', `/admin/events/${eventId}/publish`)
  seatId = (await call<{ item: { id: string } }>(board, 'POST', `/admin/events/${eventId}/registrations`, { userId: me.id, markPresent: true })).item.id
})
test.afterAll(async () => {
  await board.context().close()
  await member.context().close()
})

/** Khổ từng trang của tệp PDF, tính bằng mm. */
const paperSizes = (pdf: Buffer) =>
  [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/g)].map(([, width, height]) => [width, height].map((points) => Math.round((Number(points) * 25.4) / 72)).join('x'))

test('chiếu khảo sát cuối buổi, đổi qua lại với mã điểm danh', async () => {
  await board.goto(`/admin/events/${eventId}/attendance`)
  await board.getByRole('button', { name: 'Chiếu mã' }).click()
  const screens = board.getByRole('group', { name: 'Màn đang chiếu' })
  await screens.getByRole('button', { name: 'Khảo sát cuối buổi' }).click()
  await expect(board.getByRole('img', { name: 'Mã QR để mở khảo sát' })).toBeVisible()
  await expect(board.getByText('0 bạn đã trả lời')).toBeVisible()
  await screens.getByRole('button', { name: 'Điểm danh' }).click()
  await expect(board.getByRole('img', { name: 'Mã QR để điểm danh' })).toBeVisible()
  await board.keyboard.press('Escape')
})

test('chấm một mặt ở trang buổi, góp ý thêm rồi được cảm ơn; người tổ chức chỉ thấy số đếm', async () => {
  await member.goto(`/portal/events/${eventId}`)
  await member.getByRole('group', { name: 'Mức cảm nhận' }).getByRole('button', { name: 'Rất vui' }).click()
  await member.getByRole('button', { name: 'Góp ý thêm' }).click()
  await expect(member.getByRole('button', { name: 'Rất vui' })).toHaveAttribute('aria-pressed', 'true')
  await member.getByLabel('Bạn muốn buổi sau có gì?').fill('Thêm bài thực hành')
  await member.getByRole('button', { name: 'Gửi góp ý' }).click()
  await expect(member.getByRole('heading', { name: 'Cảm ơn bạn nha!' })).toBeVisible()
  expect(await call(board, 'GET', `/admin/events/${eventId}/survey/screen`)).toEqual({ answered: 1 })
})

test('chốt buổi thì giấy hiện ở Hành trình, tải là mở hộp in, in ra đúng một trang', async () => {
  await call(board, 'POST', `/admin/events/${eventId}/attendance/finalize`)
  await member.goto('/portal/journey')
  await expect(member.getByRole('link', { name: `Giấy của buổi ${title}` })).toBeVisible()
  await member.getByRole('navigation', { name: 'Hành trình' }).getByRole('link', { name: 'Giấy' }).click()
  await member.getByRole('link', { name: `Tải giấy ${title}` }).click()
  await expect(member.getByRole('heading', { name: 'Xác nhận tham gia' })).toBeVisible()
  await expect(member.locator('html')).toHaveAttribute('data-printed', '1')

  const pdf = await member.pdf({ preferCSSPageSize: true, printBackground: true })
  expect(paperSizes(pdf)).toEqual(['297x210'])

  // Tải lại trang thì chỉ xem, không tự mở hộp in lần nữa.
  await member.reload()
  await expect(member.getByRole('heading', { name: 'Xác nhận tham gia' })).toBeVisible()
  await expect(member.locator('html')).not.toHaveAttribute('data-printed', /./)
  await member.getByRole('button', { name: 'Tải giấy' }).click()
  await expect(member.locator('html')).toHaveAttribute('data-printed', '1')

  // Đang mở trong Zalo thì không có hộp in: nói cách mở bằng trình duyệt.
  await member.evaluate(() => Object.defineProperty(navigator, 'userAgent', { value: `${navigator.userAgent} Zalo android/24110`, configurable: true }))
  await member.getByRole('button', { name: 'Tải giấy' }).click()
  await expect(member.locator('.toast').getByText('chọn Mở bằng trình duyệt', { exact: false })).toBeVisible()
  await expect(member.locator('html')).toHaveAttribute('data-printed', '1')
})

test('bản tóm tắt in ra đúng một trang; link lịch sử cũ về Hành trình', async () => {
  await member.goto('/portal/activity-history')
  await expect(member).toHaveURL(/\/portal\/journey$/)
  await member.goto('/portal/journey/summary')
  await expect(member.getByRole('heading', { name: 'Các buổi gần đây' })).toBeVisible()
  const pdf = await member.pdf({ preferCSSPageSize: true, printBackground: true })
  expect(paperSizes(pdf)).toEqual(['210x297'])
})

test('khách kiểm được giấy bằng mã, sửa thành vắng thì trang kiểm báo đã thu hồi', async ({ page }) => {
  const { items } = await call<{ items: { eventId: string; certificateId: string }[] }>(member, 'GET', '/portal/me/journey')
  const { code } = await call<{ code: string }>(member, 'GET', `/portal/certificates/${items.find((item) => item.eventId === eventId)!.certificateId}`)

  let checks = 0
  page.on('request', (request) => request.url().endsWith('/public/certificates/verify') && (checks += 1))
  await page.goto('/certificates/SAIMA')
  await expect(page.getByRole('heading', { name: 'Tụi mình chưa tìm thấy giấy xác nhận' })).toBeVisible()
  await page.getByLabel('Mã trên giấy').fill(`${code.slice(0, 4)} ${code.slice(4, 8)} ${code.slice(8)}`.toLowerCase())
  await page.getByRole('button', { name: 'Kiểm tra lại' }).click()
  await expect(page.getByRole('heading', { name: 'Giấy hợp lệ' })).toBeVisible()
  await expect(page.getByText(title)).toBeVisible()
  // Mỗi mã chỉ hỏi API một lần; chế độ phát triển của React chạy hiệu ứng hai lần nên cho gấp đôi.
  await page.waitForLoadState('networkidle')
  expect(checks).toBeLessThanOrEqual(4)

  await call(board, 'PATCH', `/admin/events/${eventId}/registrations/${seatId}/attendance`, { attendanceStatus: 'ABSENT', reason: 'Ghi nhầm người' })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Đã thu hồi' })).toBeVisible()
  await expect(page.getByText(title)).toHaveCount(0)
})

test('mã khảo sát sai hoặc thiếu thì nói rõ, không vỡ trang', async ({ page }) => {
  await page.goto('/survey#KHONGCO')
  await expect(page.getByText('Tụi mình không tìm thấy khảo sát này', { exact: false })).toBeVisible()
  await page.goto('/survey')
  await expect(page.getByRole('heading', { name: 'Bạn quét mã khảo sát giúp tụi mình nhé' })).toBeVisible()
})
