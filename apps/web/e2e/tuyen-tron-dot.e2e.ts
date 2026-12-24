import { type BrowserContext, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, noOverflow } from './helpers.js'

// Trọn một đợt tuyển: Ban Chủ nhiệm ngồi máy tính, bạn nộp đơn dùng điện thoại 390px. Mỗi bước bấm thật ở cả hai phía.
const tag = Date.now().toString(36)
const NAME = 'Hồ Thử Trọn'
const EMAIL = `tron.${tag}@st.umt.edu.vn`
const TITLE = `Đợt trọn vòng ${tag}`
const PASSWORD = 'con mèo thích ngủ trưa'

let context: BrowserContext
let board: Page
let phone: Page
let roundId: string
let code: string
let temporaryPassword: string

// Mỗi bước đi qua cả hai phía nên dài hơn một test thường.
test.describe.configure({ mode: 'serial', timeout: 120_000 })

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000)
  const { baseURL } = test.info().project.use
  context = await browser.newContext({ baseURL: baseURL!, permissions: ['clipboard-read', 'clipboard-write'] })
  // Không mở zalo.me thật khi chạy test.
  await context.route('https://zalo.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'Zalo' }))
  board = await context.newPage()
  phone = await browser.newPage({ baseURL: baseURL!, viewport: { width: 390, height: 844 } })
  await loginAsAdmin(board)
})
test.afterAll(async () => {
  await context.close()
  await phone.context().close()
})

const heading = (name: string | RegExp) => phone.getByRole('heading', { name })
const resultRow = () => board.getByRole('row').filter({ hasText: NAME })

/** Bạn nộp đơn mở lại đơn của mình bằng mã và email. */
async function lookUp() {
  // Đơn vừa xem đi theo lịch sử của tab: ghé trang chủ để về lại màn gõ mã.
  await phone.goto('/')
  await phone.goto('/lookup')
  await phone.getByLabel('Mã', { exact: true }).fill(code)
  await phone.getByLabel('Email').fill(EMAIL)
  await phone.getByRole('main').getByRole('button', { name: 'Xem', exact: true }).click()
}

test('Ban Chủ nhiệm mở đợt, bạn mới nộp đơn từ link vừa chép', async () => {
  await board.goto('/admin/recruitment?edit=new')
  const dialog = board.getByRole('dialog', { name: 'Mở đợt tuyển mới' })
  await dialog.getByLabel('Tên đợt').fill(TITLE)
  await expect(dialog.getByLabel('Buổi đầu lúc')).toHaveValue('19:00')
  await dialog.getByLabel('Buổi đầu lúc').fill('18:00')
  await dialog.getByRole('button', { name: 'Tiếp: câu hỏi' }).click()
  await expect(dialog.getByRole('button', { name: 'Mở nhận đơn' })).toBeVisible()
  roundId = new URL(board.url()).searchParams.get('edit')!

  // Câu hỏi được chép từ đợt trước nên tùy dữ liệu; đặt lại một câu để đơn luôn giống nhau.
  const origin = new URL(board.url()).origin
  const { updatedAt, firstMeetingAt } = (await (await board.request.get(`/api/admin/recruitment/${roundId}`)).json()) as { updatedAt: string; firstMeetingAt: string }
  // 18:00 giờ Việt Nam.
  expect(firstMeetingAt).toContain('T11:00:00')
  const saved = await board.request.patch(`/api/admin/recruitment/${roundId}/questions-draft`, {
    data: { questions: [{ id: 'vi-sao', type: 'long_text', label: 'Vì sao bạn muốn gia nhập APC?', required: true, options: [] }], interviewQuestions: [], updatedAt },
    headers: { origin },
  })
  expect(saved.ok(), await saved.text()).toBe(true)
  await board.reload()
  await expect(dialog.getByText('Vì sao bạn muốn gia nhập APC?')).toBeVisible()
  await dialog.getByRole('button', { name: 'Mở nhận đơn' }).click()

  const opened = board.getByRole('dialog', { name: 'Đợt tuyển đã mở' })
  await opened.getByRole('button', { name: 'Chép link' }).click()
  await expect(opened.getByRole('button', { name: 'Đã chép link' })).toBeVisible()
  const link = await board.evaluate<string>('navigator.clipboard.readText()')
  await opened.getByRole('button', { name: 'Đã xong' }).click()
  await expect(board.getByRole('dialog')).toHaveCount(0)

  await phone.goto(link)
  await phone.getByLabel('Họ và tên').fill(NAME)
  await phone.getByLabel('Email sinh viên UMT').fill(EMAIL)
  await phone.getByLabel('Mã số sinh viên').fill(`R${tag}`)
  await phone.getByLabel('Khóa', { exact: true }).selectOption({ index: 1 })
  await phone.getByLabel('Ngành', { exact: true }).selectOption({ index: 1 })
  await phone.getByLabel('Số Zalo', { exact: true }).fill('0900 000 197')
  await phone.locator('[name="desiredDepartmentId"]').first().check()
  await noOverflow(phone)
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()
  await phone.getByLabel('Vì sao bạn muốn gia nhập APC?').fill('Mình muốn học cùng mọi người.')
  await phone.getByRole('checkbox', { name: 'Mình đồng ý' }).check()
  await phone.getByRole('button', { name: 'Gửi đơn' }).click()
  await expect(heading('Tụi mình đã nhận đơn của bạn!')).toBeVisible()
  code = (await phone.getByText(/^[A-Z0-9]{4}( [A-Z0-9]{4}){2}$/).textContent())!
  await phone.getByRole('link', { name: 'Xem đơn của mình' }).click()
  await expect(heading('Tụi mình đang đọc đơn của bạn')).toBeVisible()
  await noOverflow(phone)
})

test('hẹn phỏng vấn, ghi phiếu rồi chốt; chưa báo thì bạn nộp đơn chưa thấy kết quả', async () => {
  await board.goto(`/admin/recruitment?roundId=${roundId}`)
  await board.getByRole('link', { name: NAME }).click()
  const record = board.getByRole('dialog', { name: NAME, exact: true })
  await record.getByRole('button', { name: 'Hẹn phỏng vấn' }).click()
  const schedule = board.getByRole('dialog', { name: `Hẹn ${NAME} phỏng vấn` })
  await schedule.getByRole('button', { name: 'Online' }).click()
  await schedule.getByLabel('Link phỏng vấn').fill(`https://meet.example.com/${tag}`)
  // Giờ gợi ý có thể trùng ca của đợt khác trong cùng dữ liệu: khi đó hộp hỏi lại một lần.
  await schedule.getByRole('button', { name: 'Lưu lịch cho Trọn' }).click()
  const invites = board.getByRole('dialog', { name: /^Đã lưu lịch/ })
  const again = schedule.getByRole('button', { name: 'Vẫn lưu lịch này' })
  await expect(invites.or(again)).toBeVisible()
  if (await again.isVisible()) await again.click()
  // Lưu lịch mà chưa nhắn thì bạn ấy chưa thấy giờ hẹn.
  await lookUp()
  await expect(phone.getByText('Tụi mình đang xếp giờ')).toBeVisible()
  const chat = context.waitForEvent('page')
  await invites.getByRole('link', { name: /^Nhắn Zalo/ }).click()
  await (await chat).close()
  await expect(invites.getByText('Đã nhắn', { exact: true })).toBeVisible()
  await invites.getByRole('button', { name: 'Đóng' }).last().click()

  await lookUp()
  await expect(heading('Hẹn gặp bạn nhé')).toBeVisible()
  await expect(phone.getByRole('link', { name: 'Mở link phỏng vấn' })).toHaveAttribute('href', `https://meet.example.com/${tag}`)
  await noOverflow(phone)

  const sheet = record.getByRole('region', { name: 'Phiếu của bạn' })
  await sheet.getByText('Nên nhận').click()
  await sheet.getByLabel('Một dòng nhận xét').fill('Nói chuyện cởi mở')
  await sheet.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(record.getByRole('region', { name: 'Phiếu phỏng vấn' })).toContainText('Nói chuyện cởi mở')

  await record.getByRole('button', { name: 'Nhận', exact: true }).click()
  const decide = board.getByRole('dialog', { name: `Chốt kết quả cho ${NAME}` })
  const firstMeeting = decide.getByLabel('Buổi đầu tiên')
  await firstMeeting.fill((await firstMeeting.inputValue()).replace(/T.*/, 'T18:30'))
  await decide.getByRole('button', { name: 'Chốt kết quả' }).click()
  await board.getByRole('dialog', { name: 'Đã ghi kết quả 1 bạn' }).getByRole('link', { name: 'Sang Báo kết quả' }).click()
  await expect(resultRow()).toContainText('Chưa nhắn')
  // Hai hộp chồng nhau cùng đóng thì trang vẫn cuộn được.
  expect(await board.evaluate('getComputedStyle(document.documentElement).overflow')).not.toBe('hidden')

  await lookUp()
  await expect(heading('Hẹn gặp bạn nhé')).toBeVisible()
  await expect(phone.getByText(/Chúc mừng/)).toHaveCount(0)
})

test('báo kết quả qua Zalo, bạn ấy nhận lời trên điện thoại, Ban Chủ nhiệm tạo tài khoản', async () => {
  await resultRow().getByRole('button', { name: `Nhắn Zalo cho ${NAME}` }).click()
  const message = board.getByRole('dialog', { name: `Nhắn Zalo cho ${NAME}` })
  const chat = context.waitForEvent('page')
  await message.getByRole('link', { name: /^Nhắn Zalo/ }).click()
  expect((await chat).url()).toBe('https://zalo.me/0900000197')
  await (await chat).close()
  await expect(message.getByText('Tụi mình đã ghi lại là bạn báo rồi', { exact: false })).toBeVisible()
  await message.getByRole('button', { name: 'Đóng' }).last().click()
  await expect(resultRow()).toContainText('Chưa trả lời')
  await expect(resultRow().getByRole('button', { name: /^Tạo tài khoản/ })).toHaveCount(0)

  await lookUp()
  await expect(heading('Chúc mừng bạn đã đậu!')).toBeVisible()
  await expect(phone.getByText(/Buổi đầu: 18:30/)).toBeVisible()
  await noOverflow(phone)
  await phone.getByRole('button', { name: 'Mình tham gia', exact: true }).click()
  await expect(heading('Chào mừng bạn đến với APC')).toBeVisible()

  await board.reload()
  await expect(resultRow()).toContainText('Bạn ấy tự bấm')
  await resultRow().getByRole('button', { name: `Tạo tài khoản cho ${NAME}` }).click()
  const account = board.getByRole('status').filter({ hasText: 'Đã tạo tài khoản' })
  await expect(account.getByRole('definition').first()).toHaveText(EMAIL)
  temporaryPassword = (await account.getByRole('definition').nth(1).textContent())!
  // Lỡ sang tab khác rồi quay lại thì mật khẩu tạm vẫn còn.
  await board.getByRole('link', { name: /^Phỏng vấn/ }).click()
  await expect(account).toHaveCount(0)
  await board.getByRole('link', { name: /^Báo kết quả/ }).click()
  await expect(account.getByRole('definition').nth(1)).toHaveText(temporaryPassword)
  await account.getByRole('button', { name: 'Chép tin' }).click()
  await expect(account.getByRole('button', { name: 'Đã chép tin' })).toBeVisible()
  const text = await board.evaluate<string>('navigator.clipboard.readText()')
  expect(text).toContain(EMAIL)
  expect(text).toContain(temporaryPassword)
  await expect(resultRow()).toContainText('Vừa tạo tài khoản')
})

test('lần đầu đăng nhập trên điện thoại: đặt mật khẩu, vào Bảng tin, lần sau dùng Mật khẩu mới', async () => {
  const signIn = async (password: string) => {
    await phone.getByLabel('Email', { exact: true }).fill(EMAIL)
    await phone.getByLabel('Mật khẩu', { exact: true }).fill(password)
    await phone.locator('main').getByRole('button', { name: 'Đăng nhập' }).click()
  }
  await phone.goto('/login')
  await signIn(temporaryPassword)
  await expect(heading('Chào Trọn, mừng bạn đến với APC Portal!')).toBeVisible()
  // Chưa đặt mật khẩu thì chưa vào được Portal.
  await phone.goto('/portal/feed')
  await expect(heading('Chào Trọn, mừng bạn đến với APC Portal!')).toBeVisible()
  await phone.getByLabel('Đặt mật khẩu', { exact: true }).fill(PASSWORD)
  await phone.getByRole('button', { name: 'Lưu và vào Portal' }).click()
  await expect(phone).toHaveURL(/\/portal\/feed$/)
  await expect(phone.getByRole('main')).toBeVisible()
  await noOverflow(phone)

  await phone.context().clearCookies()
  await phone.goto('/login')
  await signIn(temporaryPassword)
  await expect(phone.getByText('Email hoặc mật khẩu chưa khớp')).toBeVisible()
  await signIn(PASSWORD)
  await expect(phone).toHaveURL(/\/portal(\/feed)?$/)
})
