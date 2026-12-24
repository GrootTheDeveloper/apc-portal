import { expect, type Locator, type Page, test } from '@playwright/test'

import { loginAsAdmin, noOverflow } from './helpers.js'

// Một buổi từ lúc giữ chỗ tới lúc chốt điểm danh, bấm thật. Đăng nhập một lần vì mã 2 lớp không dùng lại được.

const tag = Date.now().toString(36)
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()

let board: Page
let origin: string

async function call<T = { id: string }>(method: string, path: string, data?: unknown): Promise<T> {
  const response = await board.request.fetch(`/api${path}`, { method, data, headers: { origin } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

/** Buổi mở cho sinh viên, kèm khách do quản lý thêm sẵn; trả về mã giữ chỗ theo tên. */
async function createEvent(startsInHours: number, names: string[]) {
  const event = await call('POST', '/admin/events', {
    title: `Điểm danh ${tag} ${Math.random().toString(36).slice(2, 7)}`,
    description: 'Buổi thử',
    eventType: 'Workshop',
    audience: 'PUBLIC',
    startAt: inHours(startsInHours),
    endAt: inHours(startsInHours + 3),
    location: 'Phòng 502',
    capacity: 40,
  })
  await call('POST', `/admin/events/${event.id}/publish`)
  const seats: Record<string, string> = {}
  for (const fullName of names) seats[fullName] = (await call<{ item: { id: string } }>('POST', `/admin/events/${event.id}/registrations`, { fullName, consent: true })).item.id
  return { id: event.id, seats }
}

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
})
test.afterAll(() => board.context().close())
test.beforeEach(() => board.setViewportSize({ width: 1280, height: 860 }))

const dialog = (name: string | RegExp) => board.getByRole('dialog', { name })
const person = (name: string) => board.getByRole('list', { name: 'Danh sách điểm danh' }).getByRole('listitem').filter({ hasText: name })
const mark = (row: Locator, name: string) => row.getByRole('button', { name, exact: true })
const filter = (name: string) => board.getByRole('button', { name, exact: true })

test('trước giờ bắt đầu điểm danh được mà chưa chốt, chưa chiếu mã được', async () => {
  const { id } = await createEvent(30, ['Khách tới sớm'])
  await board.goto(`/admin/events/${id}/attendance`)
  await mark(person('Khách tới sớm'), 'Có mặt').click()
  await expect(filter('Đã tới 1')).toBeVisible()
  await expect(filter('Chốt điểm danh')).toBeDisabled()
  await expect(board.getByRole('complementary').getByText('từ lúc đó bạn mới chốt được', { exact: false })).toBeVisible()
  await expect(filter('Chiếu mã')).toBeDisabled()
})

test('chạm là ghi, rớt mạng giữ lại rồi tự gửi, không ghi đè lượt của người khác', async () => {
  const { id, seats } = await createEvent(-1, ['Bảo Châu', 'Hoài An', 'Hữu Phước'])
  await board.goto(`/admin/events/${id}/attendance`)
  await mark(person('Bảo Châu'), 'Có mặt').click()
  await expect(mark(person('Bảo Châu'), 'Có mặt')).toHaveAttribute('aria-pressed', 'true')
  await mark(person('Bảo Châu'), 'Có mặt').click()
  await expect(filter('Chưa tới 3')).toBeVisible()

  await board.context().setOffline(true)
  await mark(person('Hoài An'), 'Có mặt').click()
  await expect(person('Hoài An').getByText('Chưa lưu được vì mạng đang yếu')).toBeVisible()
  await expect(filter('Đã tới 1')).toBeVisible()
  await expect(filter('Chốt điểm danh')).toBeDisabled()
  await board.context().setOffline(false)
  await expect(person('Hoài An').getByText('Chưa lưu được', { exact: false })).toHaveCount(0, { timeout: 15_000 })
  const saved = await call<{ items: { fullName: string; attendanceStatus: string }[] }>('GET', `/admin/events/${id}/attendance`)
  expect(Object.fromEntries(saved.items.map((item) => [item.fullName, item.attendanceStatus]))).toEqual({ 'Bảo Châu': 'NOT_MARKED', 'Hoài An': 'PRESENT', 'Hữu Phước': 'NOT_MARKED' })

  // Người điểm danh cùng vừa ghi, máy này chưa kịp thấy.
  await board.reload()
  await expect(person('Hữu Phước')).toBeVisible()
  await call('PATCH', `/admin/events/${id}/attendance`, { marks: [{ registrationId: seats['Hữu Phước'], to: 'EXCUSED' }] })
  await mark(person('Hữu Phước'), 'Có mặt').click()
  await expect(person('Hữu Phước').getByText('Vừa có người khác ghi Vắng có phép', { exact: false })).toBeVisible()
  await expect(mark(person('Hữu Phước'), 'Vắng có phép')).toHaveAttribute('aria-pressed', 'true')

  // Vừa bấm xong đã rời trang mà lượt đó không tới máy chủ: báo để quay lại, không để kẹt im lặng.
  await board.route(`**/events/${id}/attendance`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback()
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.abort()
  })
  await mark(person('Bảo Châu'), 'Có mặt').click()
  await board.locator('.area-back').click()
  await expect(board.getByRole('status').getByText('Còn 1 lượt điểm danh chưa gửi được', { exact: false })).toBeVisible()
  await board.unroute(`**/events/${id}/attendance`)
})

test('chọn nhiều, thêm nhanh có hỏi đồng ý, chiếu mã, chốt, rồi sửa kèm lý do', async () => {
  test.setTimeout(90_000)
  const { id } = await createEvent(-1, ['Thanh Tùng', 'Mai Chi', 'Khánh Linh'])
  await board.goto(`/admin/events/${id}/attendance`)
  await board.getByRole('checkbox', { name: 'Chọn Thanh Tùng' }).check()
  await board.getByRole('checkbox', { name: 'Chọn Mai Chi' }).check()
  await filter('Đánh dấu có mặt').click()
  await expect(filter('Đã tới 2')).toBeVisible()

  await board.getByRole('searchbox', { name: 'Tên hoặc MSSV' }).fill(`Trần Văn ${tag}`)
  await filter(`Thêm Trần Văn ${tag}`).click()
  const add = dialog(`Thêm Trần Văn ${tag}`)
  await add.getByRole('button', { name: 'Thêm và ghi có mặt' }).click()
  await expect(add.getByText('Bạn hỏi bạn ấy trước', { exact: false })).toBeVisible()
  await add.getByRole('checkbox', { name: 'Bạn ấy đồng ý cho CLB ghi tên' }).check()
  await add.getByRole('button', { name: 'Thêm và ghi có mặt' }).click()
  await expect(add).toHaveCount(0)
  await expect(filter('Đã tới 3')).toBeVisible()

  await filter('Chiếu mã').click()
  const screen = dialog('Chiếu mã điểm danh')
  await expect(screen.getByRole('img', { name: 'Mã QR để điểm danh' })).toBeVisible()
  await expect(screen.getByText(/^\d{3} \d{3}$/)).toBeVisible()
  await expect(screen.getByText('3 bạn đã tới')).toBeVisible()
  await board.keyboard.press('Escape')
  await expect(screen).toHaveCount(0)

  await filter('Chốt điểm danh').click()
  const finalize = dialog(/^Chốt điểm danh/)
  await finalize.getByRole('button', { name: 'Xem lại 1 bạn chưa tới' }).click()
  await expect(filter('Chưa tới 1')).toHaveAttribute('aria-pressed', 'true')
  await expect(person('Khánh Linh')).toBeVisible()
  await expect(person('Mai Chi')).toHaveCount(0)
  await filter('Chốt điểm danh').click()
  await finalize.getByRole('button', { name: 'Chốt buổi' }).click()
  await expect(board.getByRole('heading', { name: /^Đã chốt lúc/ })).toBeVisible()
  await expect(filter('Vắng 1')).toBeVisible()

  await board.getByRole('button', { name: 'Sửa kết quả của Khánh Linh' }).click()
  await board.getByRole('group', { name: 'Kết quả mới của Khánh Linh' }).getByRole('button', { name: 'Có mặt' }).click()
  await expect(filter('Lưu thay đổi')).toBeDisabled()
  await board.getByLabel('Lý do sửa (cần điền)').fill('Tới trễ, quên quét mã')
  await filter('Lưu thay đổi').click()
  await expect(filter('Có mặt 4')).toBeVisible()
})

test('điện thoại: một nút lớn, việc khác trong ba chấm, nút chốt dính đáy, không tràn ngang', async () => {
  const { id } = await createEvent(-1, ['Gia Long', 'Tuấn Kiệt'])
  await board.setViewportSize({ width: 390, height: 780 })
  await board.goto(`/admin/events/${id}/attendance`)
  await expect(board.getByText('0 /2 có mặt')).toBeVisible()
  await board.getByRole('button', { name: 'Có mặt: Gia Long' }).click()
  await expect(board.getByText('1 /2 có mặt')).toBeVisible()
  // Vừa chạm xong thì vẫn đứng yên trong mục Chưa tới, chạm nhầm còn sửa được.
  await expect(board.getByRole('button', { name: /^Có mặt lúc .*: Gia Long$/ })).toBeVisible()
  await board.getByRole('button', { name: 'Việc khác với Tuấn Kiệt' }).click()
  await board.getByRole('button', { name: 'Vắng có phép', exact: true }).click()
  await expect(board.getByRole('button', { name: 'Vắng có phép: Tuấn Kiệt' })).toBeVisible()
  await expect(filter('Chốt điểm danh')).toBeInViewport()
  await noOverflow(board)
})

test('tab Giữ chỗ: thêm người, tăng số chỗ, tìm và lọc', async () => {
  const { id } = await createEvent(48, ['Bạn Một', 'Bạn Hai'])
  await board.goto(`/admin/events/${id}/registrations`)
  await expect(board.getByText('Còn 38 chỗ')).toBeVisible()
  await filter('Thêm người').click()
  const search = dialog('Thêm bạn chưa giữ chỗ')
  await search.getByRole('searchbox').fill(`Khách ${tag}`)
  await search.getByRole('button', { name: `Thêm Khách ${tag}` }).click()
  const form = dialog(`Thêm Khách ${tag}`)
  await form.getByLabel(/^MSSV/).fill(`K${tag}`)
  await form.getByRole('checkbox', { name: 'Bạn ấy đồng ý cho CLB ghi tên' }).check()
  await form.getByRole('button', { name: 'Thêm vào danh sách' }).click()
  await expect(filter('Khách UMT 1')).toBeVisible()
  await filter('Khách UMT 1').click()
  await expect(board.getByRole('row', { name: new RegExp(`Khách ${tag}`) })).toBeVisible()
  await expect(board.getByRole('row', { name: /Bạn Một/ })).toHaveCount(0)

  await filter('Việc khác với danh sách giữ chỗ').click()
  await filter('Tăng số chỗ').click()
  const capacity = dialog('Tăng số chỗ')
  await capacity.getByLabel('Số chỗ').fill('2')
  await capacity.getByRole('button', { name: 'Lưu' }).click()
  await expect(capacity.getByText('nên cần ít nhất 3 chỗ', { exact: false })).toBeVisible()
  await capacity.getByLabel('Số chỗ').fill('50')
  await capacity.getByRole('button', { name: 'Lưu' }).click()
  await expect(board.getByText('Còn 47 chỗ')).toBeVisible()
})
