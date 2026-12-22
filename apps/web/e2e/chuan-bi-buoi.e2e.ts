import { type APIResponse, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Tab Chuẩn bị và Tổng kết của một buổi. Đăng nhập một lần vì mã 2 lớp không dùng lại được.

const tag = Date.now().toString(36)
/** "2027-01-08" theo giờ Việt Nam, cách hôm nay `days` ngày. */
const day = (days: number) => new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)

let board: Page
let origin: string

async function createEvent(title: string, days: number) {
  const response: APIResponse = await board.request.post('/api/admin/events', {
    headers: { origin },
    data: { title, description: 'Buổi thử', eventType: 'Workshop', audience: 'PUBLIC', startAt: `${day(days)}T19:00:00+07:00`, endAt: `${day(days)}T21:00:00+07:00`, location: 'Phòng 502' },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return ((await response.json()) as { id: string }).id
}
const dialog = (name: string) => board.getByRole('dialog', { name })

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
})
test.afterAll(() => board.context().close())

test('chuẩn bị: chép mẫu, thêm việc, đánh dấu bằng bàn phím, bỏ rồi lấy lại, giấy tờ', async () => {
  test.setTimeout(120_000)
  const id = await createEvent(`Workshop chuẩn bị ${tag}`, 20)
  await board.goto(`/admin/events/${id}/prep`)
  await expect(board.getByRole('heading', { name: 'Buổi này chưa có việc nào' })).toBeVisible()

  await board.getByRole('button', { name: 'Chép việc từ mẫu' }).click()
  const template = dialog('Chép việc từ mẫu')
  await template.getByRole('checkbox', { name: 'Đăng bài mời kèm poster' }).uncheck()
  await template.getByRole('button', { name: 'Chép 7 việc' }).click()
  await expect(board.getByRole('heading', { name: 'Đã xong 0 trên 7 việc' })).toBeVisible()
  await expect(board.getByRole('checkbox', { name: 'Đã xong: Chốt điểm danh' })).toBeDisabled()

  await board.getByRole('button', { name: 'Thêm việc' }).click()
  const add = dialog('Thêm việc')
  await add.getByRole('button', { name: 'Thêm việc' }).click()
  await expect(add.getByText('Bạn ghi tên việc giúp tụi mình nhé.')).toBeVisible()
  await add.getByLabel('Tên việc').fill('Mượn loa')
  await add.getByRole('button', { name: 'Thêm việc' }).click()
  await expect(add).toHaveCount(0)

  const loa = board.getByRole('checkbox', { name: 'Đã xong: Mượn loa' })
  await loa.focus()
  await board.keyboard.press('Space')
  await expect(board.getByRole('heading', { name: 'Đã xong 1 trên 8 việc' })).toBeVisible()
  await expect(loa).toBeChecked()

  await board.getByRole('button', { name: 'Mượn loa' }).click()
  await dialog('Sửa việc').getByRole('button', { name: 'Bỏ việc này' }).click()
  await expect(loa).toHaveCount(0)
  await board.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(loa).toBeChecked()

  await board.getByRole('button', { name: /^Phiếu đăng ký phòng/ }).click()
  const paper = dialog('Phiếu đăng ký phòng')
  await paper.locator('input[type=file]').setInputFiles({ name: 'phieu-phong.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
  await expect(paper.getByText('phieu-phong.pdf')).toBeVisible()
  await expect(paper.getByRole('button', { name: 'Đã nộp' })).toHaveAttribute('aria-pressed', 'true')
  await paper.getByRole('button', { name: 'Đã duyệt' }).click()
  await paper.getByLabel('Phòng được cấp').fill('Phòng 502')
  await paper.getByRole('button', { name: 'Lưu' }).click()
  await expect(board.getByText('Đã được duyệt và cấp Phòng 502')).toBeVisible()
  const file = await board.request.get(`/api/admin/events/${id}/papers/ROOM/file`)
  expect(file.headers()['content-disposition']).toContain('phieu-phong.pdf')

  // Điện thoại không bị cuộn ngang.
  await board.setViewportSize({ width: 390, height: 844 })
  expect(await board.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await board.setViewportSize({ width: 1280, height: 720 })
})

test('tổng kết: lời dặn tự lưu, dán link, mở tin tổng kết gắn với buổi', async () => {
  const title = `Workshop tổng kết ${tag}`
  const id = await createEvent(title, -2)
  // Bản nháp thì chưa có gì để tổng kết, nên công bố trước.
  expect((await board.request.post(`/api/admin/events/${id}/publish`, { headers: { origin } })).ok()).toBe(true)
  await board.goto(`/admin/events/${id}/summary`)
  await expect(board.getByText('Buổi này chưa chốt điểm danh', { exact: false })).toBeVisible()
  await expect(board.getByText('Chưa ai trả lời khảo sát.', { exact: false })).toBeVisible()
  await expect(board.getByRole('button', { name: 'Tải danh sách có mặt' })).toBeDisabled()

  await board.getByRole('textbox', { name: 'Dặn lại người làm sau' }).fill('Mượn thêm hai ổ điện dài.')
  await expect(board.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()

  await board.getByRole('button', { name: 'Dán link ảnh và hồ sơ' }).click()
  const links = dialog('Dán link ảnh và hồ sơ')
  await links.getByLabel(/^Link ảnh/).fill('anh-buoi')
  await links.getByRole('button', { name: 'Lưu' }).click()
  await expect(links.getByText('Link ảnh cần bắt đầu bằng http:// hoặc https://.')).toBeVisible()
  await links.getByLabel(/^Link ảnh/).fill('https://example.com/anh')
  await links.getByRole('button', { name: 'Lưu' }).click()
  await expect(board.getByRole('link', { name: 'Ảnh buổi' })).toHaveAttribute('href', 'https://example.com/anh')
  await expect(board.getByRole('textbox', { name: 'Dặn lại người làm sau' })).toHaveValue('Mượn thêm hai ổ điện dài.')

  await board.getByRole('button', { name: 'Viết tin tổng kết' }).click()
  await expect(board).toHaveURL(/\/admin\/content\/posts\//)
  await board.goto(`/admin/events/${id}/summary`)
  await expect(board.getByRole('button', { name: 'Viết tiếp tin tổng kết' })).toBeVisible()
})
