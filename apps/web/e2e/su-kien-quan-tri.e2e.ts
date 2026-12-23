import { type APIResponse, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Một vòng đời của buổi, bấm thật từ lúc tạo tới lúc hủy rồi khôi phục. Đăng nhập một lần vì mã 2 lớp không dùng lại được.

const tag = Date.now().toString(36)
/** "2027-01-08" theo giờ Việt Nam, cách hôm nay `days` ngày. */
const day = (days: number) => new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)

let board: Page
let origin: string

async function call<T = { id: string }>(method: string, path: string, data?: unknown): Promise<T> {
  const response: APIResponse = await board.request.fetch(`/api${path}`, { method, data, headers: { origin } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
})
test.afterAll(() => board.context().close())

const dialog = (name: string | RegExp) => board.getByRole('dialog', { name })
async function action(name: string) {
  await board.locator('.record-menu > summary').click()
  await board.locator('.record-menu').getByRole('button', { name }).click()
}

test('tạo và công bố, đổi giờ rồi báo khách, hoãn, đặt ngày mới, hủy, khôi phục', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `Workshop Git ${tag}`
  await board.goto('/admin/events')
  await board.getByRole('link', { name: 'Tạo sự kiện' }).click()
  const form = dialog('Tạo sự kiện')
  await form.getByLabel('Tên sự kiện').fill(title)
  await form.getByLabel('Ngày').fill(day(20))
  await form.getByLabel('Từ', { exact: true }).fill('19:00')
  await form.getByLabel('Đến', { exact: true }).fill('18:00')
  await form.getByLabel('Số chỗ').fill('40')
  await form.getByLabel('Địa điểm').fill('Phòng 502')
  await form.getByLabel(/^Giới thiệu ngắn/).fill('Làm quen Git từ commit đầu tiên.')
  await form.getByRole('button', { name: 'Công bố ngay' }).click()
  await expect(form.getByText('Giờ kết thúc cần sau giờ bắt đầu 19:00.')).toBeVisible()
  await form.getByLabel(/^Đến/).fill('21:00')
  await form.getByRole('button', { name: 'Công bố ngay' }).click()
  // Buổi mở cho sinh viên mà tờ trình chưa duyệt thì hỏi lại một câu.
  await expect(dialog(`Công bố ${title}?`).getByText('Tờ trình của buổi này chưa được trường duyệt.', { exact: false })).toBeVisible()
  await dialog(`Công bố ${title}?`).getByRole('button', { name: 'Công bố' }).click()

  const published = dialog('Sự kiện đã lên lịch')
  await expect(published.getByLabel('Tin cho nhóm Zalo')).toHaveValue(new RegExp(`tụi mình có ${title} tại Phòng 502`))
  const slug = (await published.getByRole('link', { name: 'Xem trang sự kiện' }).getAttribute('href'))!.split('/').pop()!
  await published.getByRole('button', { name: 'Đã xong' }).click()
  await expect(published).toHaveCount(0)

  // Khách giữ chỗ trên web.
  const guest = await page.request.post(`/api/public/events/${slug}/registrations`, { headers: { origin }, data: { fullName: 'Trần Thanh Tùng', email: `tung.${tag}@example.com`, studentId: `T${tag}`, consent: true } })
  expect(guest.status()).toBe(201)
  const { registrationCode } = (await guest.json()) as { registrationCode: string }

  await board.getByLabel('Tìm tên buổi').fill(title)
  await board.getByRole('link', { name: title, exact: true }).click()
  await expect(board.getByRole('heading', { name: title })).toBeVisible()
  await board.getByRole('button', { name: 'Đổi ngày giờ' }).click()
  const reschedule = dialog('Đổi giờ hoặc địa điểm')
  await reschedule.getByRole('button', { name: 'Lưu giờ mới' }).click()
  await expect(reschedule.getByText('Bạn điền ít nhất một ô muốn đổi nhé.')).toBeVisible()
  await reschedule.getByLabel('Từ mới').fill('19:30')
  await reschedule.getByLabel('Đến mới').fill('21:30')
  await reschedule.getByRole('button', { name: 'Lưu giờ mới' }).click()

  const notice = dialog('Đã đổi sang 19:30')
  await expect(notice.getByText('Đã báo 0 trên 1')).toBeVisible()
  await notice.getByRole('button', { name: 'Để sau báo tiếp' }).click()
  await expect(board.getByText('Còn 1 khách chưa được báo giờ mới')).toBeVisible()
  await board.getByRole('button', { name: 'Báo tiếp' }).click()
  await board.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await notice.getByRole('button', { name: /^Chép email/ }).click()
  await expect(notice.getByText('Đã báo 1 trên 1')).toBeVisible()
  await notice.getByRole('button', { name: 'Đã xong' }).click()
  await expect(board.getByText('khách chưa được báo', { exact: false })).toHaveCount(0)

  await action('Hoãn buổi')
  await dialog(`Hoãn ${title}?`).getByLabel(/^Vì sao hoãn/).fill('Phòng 502 trùng lịch thi')
  await dialog(`Hoãn ${title}?`).getByRole('button', { name: 'Hoãn buổi' }).click()
  await dialog('Buổi đang tạm hoãn').getByRole('button', { name: 'Để sau báo tiếp' }).click()
  await expect(board.getByText('Buổi này đang hoãn vì phòng 502 trùng lịch thi.', { exact: false })).toBeVisible()
  // Vé của khách: đang hoãn thì không còn ngày giờ cũ, kể cả giờ vừa đổi trước đó.
  await page.goto('/lookup')
  await page.getByLabel('Mã', { exact: true }).fill(registrationCode)
  await page.getByLabel('Email').fill(`tung.${tag}@example.com`)
  await page.getByRole('main').getByRole('button', { name: 'Xem', exact: true }).click()
  await expect(page.getByText('Chưa có ngày mới')).toBeVisible()
  await expect(page.getByText(/có mặt từ|Giờ cũ/)).toHaveCount(0)
  await board.getByRole('button', { name: 'Đặt ngày mới' }).click()
  await reschedule.getByLabel('Ngày mới').fill(day(27))
  await reschedule.getByRole('button', { name: 'Lưu giờ mới' }).click()
  await dialog(/^Đã đổi sang (thứ|chủ)/i).getByRole('button', { name: 'Để sau báo tiếp' }).click()
  await expect(board.getByText('Buổi này đang hoãn', { exact: false })).toHaveCount(0)

  await action('Hủy buổi')
  const cancel = dialog(`Hủy ${title}?`)
  await cancel.getByRole('button', { name: 'Hủy buổi' }).click()
  await expect(cancel.getByText('Bạn ghi lý do để mọi người hiểu nhé.')).toBeVisible()
  await cancel.getByLabel('Vì sao hủy').fill('Người đứng lớp bận')
  await expect(cancel.getByText('xin phép hủy vì người đứng lớp bận.', { exact: false })).toBeVisible()
  await cancel.getByRole('button', { name: 'Hủy buổi' }).click()
  await dialog('Buổi đã hủy').getByRole('button', { name: 'Để sau báo tiếp' }).click()

  await board.goto(`/admin/events?view=cancelled&q=${encodeURIComponent(title)}`)
  await board.getByRole('button', { name: `Khôi phục ${title}` }).click()
  const restore = board.getByRole('dialog', { name: `Khôi phục ${title}?` })
  await expect(restore.getByText('tụi mình không tự báo lại', { exact: false })).toBeVisible()
  await restore.getByRole('button', { name: 'Khôi phục' }).click()
  await expect(board.getByText(`Không thấy buổi nào tên “${title}”`)).toBeVisible()
  await board.getByRole('button', { name: /^Nháp/ }).click()
  await expect(board.getByRole('link', { name: title, exact: true })).toBeVisible()
})

test('lặp lại buổi: chọn nhanh, bỏ một ngày, tạo đúng số bản nháp', async () => {
  const title = `Sinh hoạt tuần ${tag}`
  const event = await call('POST', '/admin/events', {
    title, description: 'Buổi hằng tuần', eventType: 'Training', audience: 'CLUB', startAt: `${day(5)}T18:00:00+07:00`, endAt: `${day(5)}T20:00:00+07:00`, location: 'Phòng 402',
  })
  await board.goto(`/admin/events/${event.id}`)
  await action('Lặp lại buổi này')
  const repeat = dialog('Lặp lại buổi này')
  await expect(repeat.getByRole('button', { name: 'Tạo 8 bản nháp' })).toBeVisible()
  await repeat.getByRole('button', { name: /^Ngày/, pressed: true }).first().click()
  await expect(repeat.getByText('Hiện đang chọn 7 ngày', { exact: false })).toBeVisible()
  await expect(repeat.getByRole('button', { name: 'Tự chọn ngày' })).toHaveAttribute('aria-pressed', 'true')
  await repeat.getByRole('button', { name: 'Tạo 7 bản nháp' }).click()
  await expect(board.getByRole('status').getByText('Đã tạo 7 bản nháp')).toBeVisible()
  const drafts = await call<{ total: number }>('GET', `/admin/events?view=draft&q=${encodeURIComponent(title)}`)
  expect(drafts.total).toBe(8)
})

test('cuộc thi: tab đổi thành Thí sinh, soạn câu hỏi bằng bàn phím rồi lưu cùng buổi', async () => {
  const event = await call('POST', '/admin/events', {
    title: `Contest ${tag}`, description: 'Hai vòng', eventType: 'Cuộc thi', audience: 'PUBLIC', startAt: `${day(60)}T08:00:00+07:00`, endAt: `${day(60)}T12:00:00+07:00`, location: 'UMT', capacity: 60,
  })
  await board.goto(`/admin/events/${event.id}`)
  await expect(board.getByRole('navigation', { name: 'Chi tiết sự kiện' }).getByRole('link', { name: 'Thí sinh' })).toBeVisible()
  await action('Sửa đầy đủ')
  await dialog('Sửa đầy đủ').getByRole('button', { name: /^Thêm tùy chọn/ }).click()
  const options = dialog('Thêm tùy chọn')
  await options.locator('summary', { hasText: 'Giữ chỗ' }).click()
  await options.getByRole('button', { name: 'Soạn câu hỏi' }).click()
  const editor = dialog('Câu hỏi thêm khi giữ chỗ')
  for (const [kind, label] of [['Câu ngắn', 'Bạn học lớp nào?'], ['Thang điểm', 'Bạn quen thi tới đâu?']] as const) {
    await editor.getByRole('button', { name: kind, exact: true }).click()
    await editor.getByLabel('Nội dung câu hỏi').fill(label)
  }
  await editor.getByRole('button', { name: /^Đổi thứ tự câu “Bạn quen/ }).press('ArrowUp')
  await editor.getByRole('button', { name: 'Lưu câu hỏi' }).click()
  await expect(options.getByText('2 câu')).toBeVisible()
  await options.getByRole('button', { name: 'Lưu', exact: true }).click()
  await dialog('Sửa đầy đủ').getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(dialog('Sửa đầy đủ')).toHaveCount(0)
  const saved = await call<{ questions: { label: string; type: string }[] }>('GET', `/admin/events/${event.id}`)
  expect(saved.questions).toMatchObject([{ label: 'Bạn quen thi tới đâu?', type: 'scale' }, { label: 'Bạn học lớp nào?' }])
})
