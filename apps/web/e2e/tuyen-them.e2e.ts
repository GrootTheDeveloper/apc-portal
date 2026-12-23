import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Mời thẳng một bạn vào phỏng vấn, nhập đơn từ tệp, nhắn các bạn đang chờ.
const tag = Date.now().toString(36)
const slug = `moi-them-${tag}`
const n = `${Date.now()}`.slice(-7)
const DAY = 86_400_000
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString()
let board: string
test.use({ actionTimeout: 15_000 })

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const page = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(page, 'board')
  const send = async (path: string, data: unknown) => {
    const response = await page.request.post(`/api${path}`, { data, headers: { origin: new URL(baseURL!).origin } })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()) as { id: string }
  }
  const { departments } = (await (await page.request.get('/api/public/about')).json()) as { departments: { id: string }[] }
  const round = await send('/admin/recruitment', {
    title: `Đợt mời thêm ${tag}`,
    slug,
    description: 'Mô tả đợt tuyển để thử',
    opensAt: inDays(-1),
    closesAt: inDays(5),
    departmentIds: departments.map(({ id }) => id),
    questions: [{ id: 'vi-sao', type: 'long_text', label: 'Vì sao bạn muốn gia nhập APC?', required: false, options: [] }],
  })
  await send(`/admin/recruitment/${round.id}/status`, { status: 'OPEN' })
  board = `/admin/recruitment?roundId=${round.id}`
  await page.context().close()
})

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Không mở zalo.me thật khi chạy test.
  await context.route('https://zalo.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'Zalo' }))
  await loginAsAdmin(page, 'board')
})

const column = (page: Page, name: string) => page.getByRole('region', { name: new RegExp(`^${name}, `) })

test('mời phỏng vấn: nhắn link, bạn ấy mở ra đơn đã điền sẵn, nộp xong thì vào cột Phỏng vấn', async ({ page, context, browser, baseURL }) => {
  await page.goto(board)
  await page.getByRole('button', { name: 'Phỏng vấn' }).click()
  const dialog = page.getByRole('dialog', { name: 'Mời một bạn phỏng vấn, không cần chờ đơn' })
  await expect(dialog.getByLabel('Họ và tên')).toBeFocused()
  await dialog.getByRole('button', { name: 'Thêm vào Phỏng vấn' }).click()
  await expect(dialog.getByLabel('Họ và tên')).toHaveAttribute('aria-invalid', 'true')
  await dialog.getByLabel('Họ và tên').fill('Ngô Hà Vy')
  await dialog.getByLabel('Số Zalo').fill('0900 000 112')
  await expect(dialog.locator('[name="departmentId"] option', { hasText: 'Chưa rõ' })).toHaveCount(1)
  await dialog.locator('[name="departmentId"]').selectOption({ index: 1 })
  await expect(dialog.getByRole('button', { name: 'Nhắn Zalo' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Thêm vào Phỏng vấn' }).click()

  const chat = context.waitForEvent('page')
  await dialog.getByRole('link', { name: /Nhắn Zalo/ }).click()
  expect((await chat).url()).toBe('https://zalo.me/0900000112')
  await page.bringToFront()
  const message = await page.evaluate(() => navigator.clipboard.readText())
  expect(message).toContain('Thân chào bạn Vy,')
  const link = /https?:\S+$/.exec(message)![0]
  await dialog.locator('.admin-actions').getByRole('button', { name: 'Đóng' }).click()
  await expect(column(page, 'Phỏng vấn').getByRole('listitem').filter({ hasText: 'Ngô Hà Vy' })).toContainText('Chưa điền đơn')

  const guest = await (await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } })).newPage()
  await guest.goto(link)
  await expect(guest.getByText(/^Tụi mình mời bạn phỏng vấn vào Ban/)).toBeVisible()
  await expect(guest.getByLabel('Họ và tên')).toHaveValue('Ngô Hà Vy')
  await expect(guest.getByLabel('Số Zalo', { exact: true })).toHaveValue('0900000112')
  await expect(guest.getByRole('radio', { checked: true })).toHaveCount(1)
  await guest.getByLabel('Email sinh viên UMT').fill(`vy.${n}@st.umt.edu.vn`)
  await guest.getByLabel('Mã số sinh viên').fill(`V${n}`)
  await guest.getByLabel('Khóa', { exact: true }).selectOption({ index: 1 })
  await guest.getByLabel('Ngành', { exact: true }).selectOption('Khoa học dữ liệu')
  await guest.getByRole('button', { name: 'Tiếp tục' }).click()
  await guest.getByRole('checkbox', { name: 'Mình đồng ý' }).check()
  await guest.getByRole('button', { name: 'Gửi đơn' }).click()
  await expect(guest.getByRole('heading', { name: 'Tụi mình đã nhận đơn của bạn!' })).toBeVisible()
  expect(guest.url()).not.toContain('#')
  // Link chỉ dùng được một lần, nhưng vẫn mở ra đơn thường.
  await guest.goto('/')
  await guest.goto(link)
  await expect(guest.getByText('Link mời này không còn dùng được.')).toBeVisible()
  await expect(guest.getByLabel('Họ và tên')).toHaveValue('')
  await guest.context().close()

  await page.reload()
  const card = column(page, 'Phỏng vấn').getByRole('listitem').filter({ hasText: 'Ngô Hà Vy' })
  await expect(card).toContainText('Được mời')
  await expect(card).toContainText('Chưa có lịch hẹn')
})

test('bỏ lời mời đang chờ', async ({ page }) => {
  await page.goto(board)
  await page.getByRole('button', { name: 'Phỏng vấn' }).click()
  const dialog = page.getByRole('dialog', { name: 'Mời một bạn phỏng vấn, không cần chờ đơn' })
  await dialog.getByLabel('Họ và tên').fill('Bạn Nhầm Số')
  await dialog.getByLabel('Số Zalo').fill('0900 000 113')
  await dialog.locator('[name="departmentId"]').selectOption('Chưa rõ ban')
  await dialog.getByRole('button', { name: 'Thêm vào Phỏng vấn' }).click()
  await dialog.locator('.admin-actions').getByRole('button', { name: 'Đóng' }).click()

  await column(page, 'Phỏng vấn').getByRole('button', { name: 'Bạn Nhầm Số' }).click()
  const opened = page.getByRole('dialog', { name: 'Lời mời của Bạn Nhầm Số' })
  await opened.getByRole('button', { name: 'Bỏ lời mời' }).click()
  await page.getByRole('alertdialog', { name: 'Bỏ lời mời của Bạn Nhầm Số?' }).getByRole('button', { name: 'Bỏ lời mời' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Bạn Nhầm Số')).toHaveCount(0)
})

test('nhập đơn từ tệp: ghép cột, xem trước, nhập rồi đánh dấu đã xóa tệp ngoài', async ({ page }) => {
  const at = (days: number) => new Date(Date.now() - days * DAY + 7 * 3_600_000).toISOString().slice(0, 10).split('-').reverse().join('/')
  const row = (name: string, id: number, days: number, phone: string, consent = 'Mình đồng ý') => [name, `f${id}.${n}@st.umt.edu.vn`, `F${id}${n}`, 'Năm 1', phone, 'Mình chưa rõ', `${at(days)} 09:00`, consent, 'Bạn bè rủ'].join(';')
  const csv = [
    'Họ và tên của bạn;Email trường;MSSV;Bạn học năm mấy?;SĐT (Zalo);Bạn muốn vào ban nào?;Completion time;Mình đồng ý cho CLB xử lý dữ liệu;Bạn biết APC từ đâu?',
    row('Trần Đức Huy', 1, 5, '0900000114'),
    row('Trần Đức Huy', 1, 2, '0900000114'),
    row('Mai Thanh Trúc', 2, 3, ''),
    row('Bạn Không Đồng Ý', 3, 3, '0900000115', 'Không'),
  ].join('\n')

  await page.goto(board)
  await page.getByRole('button', { name: 'Việc khác với đợt tuyển' }).click()
  await page.getByRole('button', { name: 'Nhập đơn từ tệp' }).click()
  const start = page.getByRole('dialog', { name: 'Nhập đơn từ Forms' })
  await start.getByLabel('Chọn tệp CSV').setInputFiles({ name: 'don-tuyen-apc.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await expect(start.getByText('Tải từ Microsoft Forms, gồm 4 đơn')).toBeVisible()
  await expect(start.getByLabel('Ghép cột “Bạn học năm mấy?” vào ô')).toHaveValue('cohort')
  await expect(start.getByLabel('Ghép cột “Bạn biết APC từ đâu?” vào ô')).toHaveValue('extra')

  const consent = start.getByLabel('Ghép cột “Mình đồng ý cho CLB xử lý dữ liệu” vào ô')
  await consent.selectOption('Không nhập cột này')
  await expect(start.getByRole('button', { name: 'Xem trước' })).toBeDisabled()
  await expect(start.getByText('Bạn chọn thêm cột cho ô Lời đồng ý rồi xem trước nhé.')).toBeVisible()
  await consent.selectOption('Lời đồng ý')
  await start.getByRole('button', { name: 'Xem trước' }).click()

  const check = page.getByRole('dialog', { name: 'Kiểm tra trước khi nhập' })
  await expect(check.getByRole('listitem').filter({ hasText: 'Trần Đức Huy' })).toContainText('Giữ bản')
  await expect(check.getByRole('listitem').filter({ hasText: 'Mai Thanh Trúc' })).toContainText('Vẫn nhập đơn')
  await expect(check.getByRole('listitem').filter({ hasText: 'Bạn Không Đồng Ý' })).toContainText('Không nhập')
  // Đang có tệp chưa nhập thì đóng phải hỏi lại.
  await page.keyboard.press('Escape')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Viết tiếp' }).click()
  await check.getByRole('button', { name: 'Nhập 2 đơn' }).click()

  const done = page.getByRole('dialog', { name: 'Đã nhập xong' })
  await expect(done.getByRole('heading', { name: 'Đã nhập 2 đơn thành công' })).toBeVisible()
  await done.getByRole('checkbox', { name: /Đã xóa biểu mẫu/ }).click()
  await expect(done.getByText(/đã đánh dấu vào \d\d\/\d\d lúc \d\d:\d\d/)).toBeVisible()
  await done.getByRole('button', { name: 'Mở mục Xét đơn' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(column(page, 'Đơn mới').getByRole('link', { name: 'Mai Thanh Trúc' })).toBeVisible()
  await expect(column(page, 'Đơn mới').getByRole('link', { name: 'Trần Đức Huy' })).toHaveCount(1)
})

test('nhắn các bạn đang chờ: nhắn ai thì dòng đó ghi Đã nhắn', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const saved = await page.request.post('/api/public/recruitment-reminders', { data: { fullName: `Hoàng Minh Tuấn ${tag}`, phoneNumber: `09${n}1`, consent: true }, headers: { origin } })
  expect(saved.ok(), await saved.text()).toBe(true)

  await page.goto(board)
  await page.getByRole('button', { name: 'Việc khác với đợt tuyển' }).click()
  await page.getByRole('link', { name: 'Nhắn các bạn đang chờ' }).click()
  const dialog = page.getByRole('dialog', { name: /^Nhắn \d+ bạn đang chờ$/ })
  await expect(dialog.getByRole('textbox')).toHaveValue(new RegExp(`/recruitment/${slug}/apply nhé\\.$`))
  const more = dialog.getByRole('button', { name: /^Xem \d+ bạn nữa$/ })
  if (await more.isVisible()) await more.click()
  const row = dialog.getByRole('listitem').filter({ hasText: `Hoàng Minh Tuấn ${tag}` })
  await row.getByRole('link', { name: /Nhắn Zalo/ }).click()
  await page.bringToFront()
  await expect(row).toContainText('Đã nhắn')
  await expect(dialog.getByText(/^Đã nhắn [1-9]\d* trên \d+$/)).toBeVisible()
})
