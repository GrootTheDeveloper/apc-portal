import { type BrowserContext, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, noOverflow } from './helpers.js'

// Người tới buổi tự điểm danh bằng mã: thành viên, khách; báo bận trước buổi và báo lại khi bị ghi vắng. Màn 390px như điện thoại.

const tag = Date.now().toString(36)
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const phone = { width: 390, height: 780 }

let board: Page
let member: Page
let origin: string

async function call<T = { id: string }>(method: string, path: string, data?: unknown): Promise<T> {
  const response = await board.request.fetch(`/api${path}`, { method, data, headers: { origin } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

async function createEvent(startsInHours: number, more: Record<string, unknown> = {}) {
  const title = `Quét mã ${tag} ${Math.random().toString(36).slice(2, 7)}`
  const { id } = await call('POST', '/admin/events', {
    title,
    description: 'Buổi thử',
    eventType: 'Workshop',
    audience: 'PUBLIC',
    allowGuestRegistration: true,
    startAt: inHours(startsInHours),
    endAt: inHours(startsInHours + 3),
    location: 'Phòng 502',
    capacity: 40,
    ...more,
  })
  await call('POST', `/admin/events/${id}/publish`)
  return { id, title }
}
const openCode = async (id: string) => (await call<{ code: string }>('POST', `/admin/events/${id}/check-in/open`)).code


test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  member = await (await browser.newContext({ baseURL, viewport: phone })).newPage()
  await loginAsAdmin(board, 'board')
  await loginAsUser(member, 'member.a')
  await member.waitForURL('**/portal**')
})
test.afterAll(async () => {
  await board.context().close()
  await member.context().close()
})

let guestContext: BrowserContext
let guest: Page
test.beforeEach(async ({ browser, baseURL }) => {
  guestContext = await browser.newContext({ baseURL, viewport: phone })
  guest = await guestContext.newPage()
})
test.afterEach(() => guestContext.close())

test('thành viên quét mã, bấm một lần là có mặt, quét lại thì biết đã có mặt', async () => {
  const { id, title } = await createEvent(-1)
  const code = await openCode(id)
  await member.goto(`/check-in#${code}`)
  await expect(member.getByRole('heading', { name: title })).toBeVisible()
  await expect(member).toHaveURL(/\/check-in$/)
  await expect(member.getByText('Phòng 502, bắt đầu lúc', { exact: false })).toBeVisible()
  await expect(member.getByText('Chưa giữ chỗ', { exact: true })).toBeVisible()
  await noOverflow(member)

  // Mạng rớt giữa chừng: giữ mã, gửi lại được.
  await member.context().setOffline(true)
  await member.getByRole('button', { name: 'Mình có mặt!' }).click()
  await expect(member.getByRole('heading', { name: 'Kết nối mạng đang yếu' })).toBeVisible()
  expect(await member.locator('main img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await member.context().setOffline(false)
  await member.getByRole('button', { name: 'Thử gửi lại' }).click()
  await expect(member.getByRole('heading', { name: 'Đã ghi nhận bạn có mặt!' })).toBeVisible()
  await expect(member.getByText(/^Đây là buổi thứ \d+ bạn đồng hành cùng APC\.$/)).toBeVisible()
  await noOverflow(member)

  // /check-in/<mã> gõ tay cũng nhận, và mã không nằm lại trên địa chỉ.
  await member.goto(`/check-in/${code}`)
  await expect(member.getByRole('heading', { name: /đã có mặt từ \d{2}:\d{2}$/ })).toBeVisible()
  await expect(member).toHaveURL(/\/check-in$/)
  await expect(member.getByText(`ở buổi ${title}`)).toBeVisible()
  await member.getByRole('button', { name: 'Nhập mã khác' }).click()
  await expect(member.getByLabel('Mã 6 số')).toHaveValue('')
  await member.goto(`/check-in#${code}`)
})

test('gõ tay 6 số ở /vao: sai thì báo ngay dưới ô, sửa xong gửi được', async () => {
  const { id } = await createEvent(-1)
  const code = await openCode(id)
  // Tab còn nhớ mã của buổi trước (test trên): gõ /vao vẫn ra ô nhập mã.
  await member.goto('/vao')
  await expect(member).toHaveURL(/\/check-in$/)
  const digits = member.getByLabel('Mã 6 số')
  await digits.fill('12')
  await member.getByRole('button', { name: 'Mình có mặt' }).click()
  await expect(member.getByRole('alert')).toContainText('Mã gồm đúng 6 số')
  await digits.fill(code === '000000' ? '000001' : '000000')
  await member.getByRole('button', { name: 'Mình có mặt' }).click()
  await expect(member.getByRole('alert')).toContainText('Mã này chưa khớp')
  await noOverflow(member)
  // Gõ luôn mã mới, không phải xóa sáu số cũ.
  await digits.pressSequentially(code)
  await expect(digits).toHaveValue(code)
  await digits.fill(`${code.slice(0, 3)} ${code.slice(3)}`)
  await expect(member.getByRole('alert')).toHaveCount(0)
  await digits.press('Enter')
  await expect(member.getByRole('heading', { name: 'Đã ghi nhận bạn có mặt!' })).toBeVisible()
})

test('khách chưa giữ chỗ điền thêm rồi nhận mã; gõ lại email thì không thấy mã nữa', async () => {
  const { id, title } = await createEvent(-1)
  const code = await openCode(id)
  const email = `khach-${tag}@example.com`
  await guest.goto(`/check-in#${code}`)
  await expect(guest.getByRole('heading', { name: 'Chào bạn mới!' })).toBeVisible()
  await expect(guest.getByText(title, { exact: true })).toBeVisible()
  await guest.getByRole('button', { name: 'Mình đã có mặt' }).click()
  await expect(guest.getByText('Bạn nhập email nhé.')).toBeVisible()
  await guest.getByLabel('Email').fill(email)
  await guest.getByRole('button', { name: 'Mình đã có mặt' }).click()

  await expect(guest.getByRole('heading', { name: 'Bạn điền thêm một chút thông tin' })).toBeVisible()
  await expect(guest.getByRole('button', { name: 'Mình đã có mặt' })).toBeDisabled()
  await noOverflow(guest)
  await guest.getByRole('checkbox', { name: 'Mình đồng ý' }).check()
  await guest.getByRole('button', { name: 'Mình đã có mặt' }).click()
  await expect(guest.getByLabel('Họ và tên')).toHaveAttribute('aria-invalid', 'true')
  await expect(guest.getByLabel('Lớp')).toHaveAttribute('aria-invalid', 'true')
  await guest.getByLabel('Họ và tên').fill('Đoàn Minh Khôi')
  await guest.getByRole('button', { name: 'Trường khác' }).click()
  await expect(guest.getByLabel('Lớp')).toHaveCount(0)
  await guest.getByLabel('Tên trường').fill('Đại học Thử')
  await guest.getByRole('button', { name: 'Mình đã có mặt' }).click()
  await expect(guest.getByRole('heading', { name: 'Bạn đã được ghi có mặt!' })).toBeVisible()
  await expect(guest.getByText(/^Khôi có mặt lúc \d{2}:\d{2}$/)).toBeVisible()
  await expect(guest.getByText(/^[2-9A-Z]{4} [2-9A-Z]{4} [2-9A-Z]{4}$/)).toBeVisible()
  await noOverflow(guest)
  // Mở vé ngay, không phải gõ lại mã; vé nói đã có mặt chứ không mời hủy chỗ.
  await guest.getByRole('link', { name: 'Xem lại vé' }).click()
  await expect(guest.getByRole('heading', { name: 'Bạn đã được ghi có mặt' })).toBeVisible()
  await expect(guest.getByText('Hạn tự hủy chỗ', { exact: false })).toHaveCount(0)

  await guest.goto(`/check-in#${code}`)
  await guest.getByLabel('Email').fill(email)
  await guest.getByRole('button', { name: 'Mình đã có mặt' }).click()
  await expect(guest.getByText(/^Khôi có mặt lúc \d{2}:\d{2}$/)).toBeVisible()
  await expect(guest.getByText(/^[2-9A-Z]{4} [2-9A-Z]{4} [2-9A-Z]{4}$/)).toHaveCount(0)
})

test('thành viên chưa đăng nhập: đăng nhập xong quay lại đúng buổi, không phải quét lần nữa', async () => {
  const { id, title } = await createEvent(-1, { audience: 'CLUB', allowGuestRegistration: false })
  const code = await openCode(id)
  await guest.goto(`/check-in#${code}`)
  // Buổi nội bộ: khách chỉ thấy mã chưa khớp, không thấy tên buổi.
  await expect(guest.getByRole('alert')).toContainText('Mã này chưa khớp')
  await expect(guest.getByText(title)).toHaveCount(0)
  await guest.getByRole('main').getByRole('link', { name: 'Đăng nhập' }).click()
  await guest.getByLabel('Email', { exact: true }).fill('member.a@example.com')
  await guest.getByLabel('Mật khẩu', { exact: true }).fill(process.env.SEED_PASSWORD || 'e2e_ci_only')
  await guest.locator('main').getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(guest.getByRole('heading', { name: title })).toBeVisible()
  await expect(guest.getByRole('button', { name: 'Mình có mặt!' })).toBeVisible()
  // Dùng chung máy: đổi người, mã vẫn còn.
  await guest.getByRole('button', { name: 'Không phải bạn?' }).click()
  await expect(guest.getByRole('main').getByRole('link', { name: 'Đăng nhập' })).toBeVisible()
})

test('đang đăng nhập mà còn thiếu bước 2 lớp: chỉ đường sang bước đó, không báo nhầm là mạng yếu', async () => {
  await guest.route('**/api/auth/me', async (route) => {
    const response = await member.request.get('/api/auth/me')
    await route.fulfill({ json: { ...(await response.json()), twoFactor: 'setup' } })
  })
  await guest.goto('/check-in#482917')
  await expect(guest.getByRole('heading', { name: 'Bạn xác minh 2 bước trước nhé' })).toBeVisible()
  await expect(guest.getByRole('link', { name: 'Xác minh 2 bước' })).toHaveAttribute('href', '/account/setup-two-factor')
})

test('báo bận từ trang buổi rồi rút lại', async () => {
  const { id } = await createEvent(48, { audience: 'CLUB', allowGuestRegistration: false, capacity: null })
  await member.goto(`/portal/events/${id}`)
  await member.getByRole('button', { name: 'Mình bận buổi này' }).click()
  const sheet = member.getByRole('dialog', { name: 'Bạn có việc bận hôm đó?' })
  await expect(sheet.getByRole('group', { name: 'Lý do' }).getByRole('button')).toHaveText(['Bận thi', 'Bận học', 'Về quê', 'Đi làm', 'Lý do khác'])
  await expect(sheet.getByRole('button', { name: 'Gửi' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Bận thi' }).click()
  await sheet.getByLabel('Nhắn thêm').fill('Tuần sau mình đi lại.')
  await sheet.getByRole('button', { name: 'Gửi' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(member.getByText('sẽ thấy bạn bận thi khi điểm danh.', { exact: false })).toBeVisible()
  await member.reload()
  await expect(member.getByRole('button', { name: 'Đã báo bận. Rút lại' })).toBeVisible()
  await expect(member.getByRole('region', { name: 'Vé của bạn' })).toHaveCount(0)
  await member.getByRole('button', { name: 'Đã báo bận. Rút lại' }).click()
  await expect(member.getByRole('button', { name: 'Mình bận buổi này' })).toBeVisible()
})

test('buổi đã chốt: báo có đến, rút lại, gửi lại', async () => {
  const { id, title } = await createEvent(-1)
  const code = await openCode(id)
  await member.goto(`/check-in#${code}`)
  await expect(member.getByRole('button', { name: 'Mình có mặt!' })).toBeVisible()
  await call('POST', `/admin/events/${id}/attendance/finalize`)
  await member.getByRole('button', { name: 'Mình có mặt!' }).click()
  await expect(member.getByRole('heading', { name: 'Buổi này đã chốt điểm danh' })).toBeVisible()
  // Quét lại từ đầu sau khi chốt cũng thấy đúng màn này, không phải "mã chưa khớp".
  await member.goto(`/check-in#${code}`)
  await expect(member.getByRole('heading', { name: 'Buổi này đã chốt điểm danh' })).toBeVisible()
  await member.getByRole('link', { name: 'Báo ban tổ chức' }).click()

  await expect(member).toHaveURL(new RegExp(`/portal/events/${id}/appeal$`))
  await expect(member.getByText(title)).toBeVisible()
  await member.getByRole('button', { name: 'Gửi cho Ban Chủ nhiệm' }).click()
  await expect(member.getByLabel('Ghi chú ngắn gọn')).toHaveAttribute('aria-invalid', 'true')
  await member.getByLabel('Ghi chú ngắn gọn').fill('Mình ngồi bàn cuối, quên quét mã.')
  await noOverflow(member)
  await member.getByRole('button', { name: 'Gửi cho Ban Chủ nhiệm' }).click()
  await expect(member.getByRole('heading', { name: 'Đã gửi rồi nhé!' })).toBeVisible()
  await noOverflow(member)
  await member.getByRole('button', { name: 'Rút lại lời báo' }).click()
  await expect(member.getByRole('button', { name: 'Gửi cho Ban Chủ nhiệm' })).toBeVisible()
})
