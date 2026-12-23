import { readFile } from 'node:fs/promises'

import { type APIResponse, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, noOverflow } from './helpers.js'

// Các lỗi nền dùng chung: bấm thật như người dùng. Cả tệp đăng nhập `board` một lần vì mã 2 lớp không dùng lại được.

const tag = Date.now().toString(36)
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
/** giá trị ô ngày giờ, theo giờ Việt Nam */
const vnInput = (hours: number) => inHours(hours + 7).slice(0, 16)
const COVER = 'public/assets/home/photos/award.jpg'

let board: Page
let member: Page
let origin: string

/** Chuẩn bị dữ liệu qua API bằng phiên đang đăng nhập của trang. */
async function call<T = { id: string }>(page: Page, method: string, path: string, data?: unknown, headers = {}): Promise<T> {
  const response: APIResponse = await page.request.fetch(`/api${path}`, { method, data, headers: { origin, ...headers } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json().catch(() => undefined)) as T
}

async function createEvent(startsInHours: number, extra = {}) {
  const event = await call<{ id: string; slug: string; title: string }>(board, 'POST', '/admin/events', {
    title: `Nền chung ${tag} ${Math.random().toString(36).slice(2, 7)}`,
    description: 'Dòng một\nDòng hai',
    eventType: 'Workshop',
    audience: 'PUBLIC',
    startAt: inHours(startsInHours),
    endAt: inHours(startsInHours + 2),
    location: 'Phòng B202',
    allowGuestRegistration: true,
    ...extra,
  })
  await call(board, 'POST', `/admin/events/${event.id}/publish`)
  return event
}

const leaveDialog = (page: Page) => page.getByRole('alertdialog', { name: 'Bạn chưa lưu phần này' })

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL, permissions: ['clipboard-read', 'clipboard-write'] })).newPage()
  await loginAsAdmin(board, 'board')
  member = await (await browser.newContext({ baseURL })).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)
})
test.afterAll(async () => {
  await board.context().close()
  await member.context().close()
})

test('Rời CLB: hộp xác nhận gửi được yêu cầu và hồ sơ báo đã xong', async () => {
  const username = `roi.${tag}`
  const { user } = await call<{ user: { id: string } }>(board, 'POST', '/admin/accounts', {
    username,
    email: `${username}@example.com`,
    fullName: `Người Rời ${tag}`,
    departmentId: null,
  })
  await board.goto(`/admin/members/${user.id}`)
  await expect(board).toHaveTitle(`Người Rời ${tag} — CLB APC`)
  await board.locator('.record-menu summary').click()
  await board.locator('.record-menu').getByRole('button', { name: 'Rời CLB' }).click()
  const leave = board.getByRole('dialog', { name: 'Rời CLB' })
  const submit = leave.getByRole('button', { name: 'Xác nhận 1 bạn rời CLB' })
  // Chưa chọn lý do: báo ngay ở nhóm lý do, chưa có gì đổi.
  await submit.click()
  await expect(leave.getByText('Bạn chọn một lý do giúp nhé.')).toBeVisible()
  await leave.getByText('Chuyển trường').click()
  await submit.click()

  await expect(leave).toBeHidden()
  await expect(board.getByRole('status').getByText(`Rời ${tag} đã rời CLB`)).toBeVisible()
  const detail = await call<{ organization: { memberStatus: string } }>(board, 'GET', `/admin/members/${user.id}`)
  expect(detail.organization.memberStatus).toBe('LEFT')
})

test('MSSV trùng: lỗi nằm ở ô MSSV, sửa ô thì lỗi biến mất', async () => {
  const make = (n: number) =>
    call<{ user: { id: string } }>(board, 'POST', '/admin/accounts', { username: `mssv${n}.${tag}`, email: `mssv${n}.${tag}@example.com`, fullName: `Trùng Mã ${n}`, departmentId: null })
  const [first, second] = [await make(1), await make(2)]
  const { profile } = await call<{ profile: { updatedAt: string } }>(board, 'GET', `/admin/members/${first.user.id}`)
  await call(board, 'PATCH', `/admin/members/${first.user.id}`, { studentId: `T${tag}`, reason: 'Gán MSSV để thử', updatedAt: profile.updatedAt })

  await board.goto(`/admin/members/${second.user.id}`)
  await board.getByRole('button', { name: 'Sửa hồ sơ' }).click()
  const form = board.getByRole('dialog', { name: 'Sửa hồ sơ Trùng Mã 2' })
  // Mở form thì gõ được ngay, không nằm ở nút Đóng.
  await expect(form.getByLabel('Họ và tên')).toBeFocused()
  const studentId = form.getByLabel('MSSV')
  await studentId.fill(`T${tag}`)
  await form.getByLabel('Lý do sửa').fill('Thử trùng mã')
  await form.getByRole('button', { name: 'Lưu' }).click()
  await expect(studentId).toHaveAttribute('aria-invalid', 'true')
  await expect(studentId).toBeFocused()
  await studentId.fill(`T${tag}2`)
  await expect(studentId).toHaveAttribute('aria-invalid', 'false')
  await expect(form.getByRole('alert')).toHaveCount(0)
  await form.getByRole('button', { name: 'Lưu' }).click()
  await expect(form).toHaveCount(0)
  await expect(board.getByRole('status').getByText('Đã lưu hồ sơ Trùng Mã 2')).toBeVisible()
})

test('hủy giữ chỗ xong thì hộp hỏi đóng lại', async () => {
  const event = await createEvent(72)
  await member.goto(`/portal/events/${event.id}`)
  await expect(member).toHaveTitle(`${event.title} — CLB APC`)
  await member.getByRole('button', { name: 'Giữ chỗ', exact: true }).click()
  await expect(member.getByRole('status').filter({ hasText: 'Giữ chỗ thành công' })).toBeVisible()
  await member.getByRole('button', { name: 'Hủy giữ chỗ' }).click()
  const confirm = member.getByRole('alertdialog', { name: 'Hủy giữ chỗ?' })
  await expect(confirm.getByRole('button', { name: 'Giữ lại' })).toBeVisible()
  await confirm.getByRole('button', { name: 'Hủy giữ chỗ' }).click()
  await expect(confirm).toBeHidden()
  await expect(member.getByRole('button', { name: 'Giữ chỗ', exact: true })).toBeVisible()
})

test('trang sự kiện mở từ Bảng tin: Lùi thì về Bảng tin, nút quay lại thì về lịch', async () => {
  await member.goto('/portal/feed')
  await member.waitForLoadState('networkidle')
  const link = member.locator('section', { hasText: 'Sự kiện sắp tới' }).locator('li a').first()
  const href = await link.getAttribute('href')
  await link.click()
  await expect(member).toHaveURL(new RegExp(`${href}$`))
  await expect(member.getByRole('heading', { level: 1 })).toBeVisible()
  await member.goBack()
  await expect(member).toHaveURL(/\/portal\/feed$/)
  await expect(member).toHaveTitle(/^Bảng tin/)

  await member.goto(href!)
  await member.getByRole('main').getByRole('link', { name: 'Sự kiện', exact: true }).click()
  await expect(member).toHaveURL(/\/portal\/events$/)
})

test('điện thoại: giữ chỗ buổi online, link họp chỉ hiện khi tới giờ, tệp lịch đúng giờ', async () => {
  const onlineUrl = `https://meet.example.com/${tag}-mot-dia-chi-rat-dai-de-thu-tran-ngang-man-hinh`
  const later = await createEvent(48, { location: null, onlineUrl })
  const soon = await createEvent(0.2, { location: null, onlineUrl })
  await member.setViewportSize({ width: 390, height: 844 })

  await member.goto(`/portal/events/${later.id}`)
  await member.getByRole('button', { name: 'Giữ chỗ', exact: true }).click()
  await expect(member.getByRole('heading', { name: /^Link họp mở lúc/ })).toBeVisible()
  await expect(member.getByRole('link', { name: 'Vào họp' })).toHaveCount(0)
  const { startAt, ...detail } = await call<{ startAt: string }>(member, 'GET', `/portal/events/${later.id}`)
  expect(JSON.stringify(detail)).not.toContain(onlineUrl)
  const [download] = await Promise.all([member.waitForEvent('download'), member.getByRole('button', { name: 'Thêm vào lịch' }).click()])
  expect(await readFile(await download.path(), 'utf8')).toContain(`DTSTART:${startAt.replace(/[-:]|\.\d{3}/g, '')}`)
  await noOverflow(member)

  await member.goto(`/portal/events/${soon.id}`)
  await member.getByRole('button', { name: 'Giữ chỗ', exact: true }).click()
  await expect(member.getByRole('link', { name: 'Vào họp' })).toHaveAttribute('href', onlineUrl)
  await noOverflow(member)
  await member.setViewportSize({ width: 1280, height: 800 })
})

test('lịch: chọn buổi trên lưới thì thẻ bên cạnh đổi theo, đổi tháng rồi về Hôm nay, tab Đã qua', async () => {
  const event = await createEvent(1)
  await member.goto('/portal/events')
  await member.getByRole('button', { name: new RegExp(event.title) }).click()
  await expect(member.getByRole('heading', { name: event.title })).toBeVisible()
  const month = member.getByRole('heading', { level: 2, name: /^Tháng/ })
  const current = await month.textContent()
  await member.getByRole('button', { name: 'Tháng sau' }).click()
  await expect(month).not.toHaveText(current!)
  await member.getByRole('button', { name: 'Hôm nay' }).click()
  await expect(month).toHaveText(current!)
  await member.getByRole('link', { name: 'Đã qua' }).click()
  await expect(member).toHaveURL(/tab=past$/)
  await expect(member.getByRole('link', { name: new RegExp(event.title) })).toHaveCount(0)
})

test('Esc sau khi tải ảnh, nút Đóng và nút Lùi đều hỏi, không mất chữ đang gõ', async () => {
  await board.goto('/admin/events?status=DRAFT')
  await board.getByRole('link', { name: 'Tạo sự kiện' }).click()
  const modal = board.getByRole('dialog', { name: 'Tạo sự kiện' })
  const title = modal.getByLabel('Tên sự kiện')
  await expect(title).toBeFocused()
  // Mở form thì chưa ô nào đỏ.
  await expect(modal.locator('[aria-invalid="true"]')).toHaveCount(0)
  await title.fill('Sự kiện gõ dở')
  await modal.getByRole('button', { name: /^Thêm tùy chọn/ }).click()
  const options = board.getByRole('dialog', { name: 'Thêm tùy chọn' })
  await options.locator('summary', { hasText: 'Ảnh bìa' }).click()
  await options.locator('details', { hasText: 'Ảnh bìa' }).first().locator('input[type=file]').setInputFiles(COVER)
  await board.getByRole('dialog', { name: 'Chỉnh khung ảnh bìa' }).getByRole('button', { name: 'Dùng khung này' }).click()
  await expect(options.getByText('Đã tải lên', { exact: false })).toBeVisible()
  await board.keyboard.press('Escape')
  await leaveDialog(board).getByRole('button', { name: 'Viết tiếp' }).click()
  await options.getByRole('button', { name: 'Lưu' }).click()
  await expect(modal.getByText('đã có ảnh bìa', { exact: false })).toBeVisible()

  for (let i = 0; i < 2; i++) {
    await board.keyboard.press('Escape')
    await expect(leaveDialog(board)).toBeVisible()
    await board.keyboard.press('Escape')
    await expect(leaveDialog(board)).toBeHidden()
    await expect(title).toHaveValue('Sự kiện gõ dở')
  }
  await modal.getByRole('button', { name: 'Đóng' }).click()
  await leaveDialog(board).getByRole('button', { name: 'Viết tiếp' }).click()
  await board.goBack()
  await leaveDialog(board).getByRole('button', { name: 'Viết tiếp' }).click()
  await expect(board).toHaveURL(/\/admin\/events\/new$/)
  await expect(title).toHaveValue('Sự kiện gõ dở')

  // Gửi khi còn thiếu: con trỏ tới ô sai đầu tiên.
  await modal.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(modal.getByLabel('Ngày')).toBeFocused()

  await modal.getByRole('button', { name: 'Đóng' }).click()
  await leaveDialog(board).getByRole('button', { name: 'Bỏ đi' }).click()
  await expect(modal).toHaveCount(0)
  await expect(board).toHaveURL(/\/admin\/events\?status=DRAFT$/)
  // Đóng xong con trỏ về đúng nút đã mở, trang nền cuộn được.
  await expect(board.getByRole('link', { name: 'Tạo sự kiện' })).toBeFocused()
  expect(await board.evaluate('getComputedStyle(document.documentElement).overflow')).not.toBe('hidden')
})

test('viết bài: tự lưu nháp, chèn ảnh, đăng bản vừa gõ rồi cập nhật', async () => {
  const title = `Bài nền chung ${tag}`
  await board.goto('/admin/content/posts/new')
  await expect(board.getByText('Bạn đặt tiêu đề trước')).toBeVisible()
  await board.getByLabel('Tiêu đề bài viết').fill(title)
  await board.getByLabel('Tiêu đề bài viết').press('Enter')
  await board.keyboard.type('Mở đầu ')
  await board.keyboard.press('Control+b')
  await board.keyboard.type('chữ đậm')
  await expect(board.getByRole('button', { name: 'In đậm (Ctrl B)' })).toHaveAttribute('aria-pressed', 'true')
  await expect(board.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  await expect(board).toHaveURL(/\/admin\/content\/posts\/(?!new)[\w-]+$/)
  const id = board.url().split('/').at(-1)!

  await board.getByLabel('Chọn ảnh để chèn vào bài').setInputFiles(COVER)
  await board.getByLabel('Chú thích ảnh').fill('Đội mình nhận giải')
  await expect(board.getByLabel('Nội dung bài viết, đoạn 2')).toBeVisible()

  // Bấm đăng ngay, chưa chờ tự lưu: bản lên trang vẫn có câu mở đầu vừa gõ.
  await board.getByLabel('Câu mở đầu').fill('Câu vừa gõ')
  await board.getByRole('button', { name: 'Đăng bài' }).click()
  const confirm = board.getByRole('dialog', { name: 'Đăng bài' })
  await confirm.getByRole('button', { name: 'Đăng bài' }).click()
  await expect(confirm).toBeHidden()
  const saved = await call<{ slug: string; status: string; summary: string; content: string }>(board, 'GET', `/admin/content/posts/${id}`)
  expect(saved).toMatchObject({ status: 'PUBLISHED', summary: 'Câu vừa gõ' })
  expect(saved.content).toContain('Mở đầu **chữ đậm**')

  await member.goto(`/news/${saved.slug}`)
  await expect(member.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(member.locator('strong', { hasText: 'chữ đậm' })).toBeVisible()
  await expect(member.getByText('Đội mình nhận giải')).toBeVisible()

  // Sửa bài đã đăng: khách vẫn đọc bản cũ tới khi bấm cập nhật.
  const update = board.getByRole('button', { name: 'Cập nhật bài' })
  await expect(update).toBeDisabled()
  await board.getByLabel('Câu mở đầu').fill('Câu sửa tiếp')
  await expect(update).toBeEnabled()
  await expect.poll(async () => (await call<{ summary: string }>(board, 'GET', `/admin/content/posts/${id}`)).summary).toBe('Câu sửa tiếp')
  expect((await call<{ summary: string }>(board, 'GET', `/public/news/${saved.slug}`)).summary).toBe('Câu vừa gõ')
  await update.click()
  await board.getByRole('dialog', { name: 'Cập nhật bài' }).getByRole('button', { name: 'Cập nhật bài' }).click()
  await expect(board.getByText('Khách đang đọc đúng bản này rồi.')).toBeVisible()
  expect((await call<{ summary: string }>(board, 'GET', `/public/news/${saved.slug}`)).summary).toBe('Câu sửa tiếp')
  // Cất đi để trang tin còn nguyên bài mẫu cho các tệp test khác.
  await call(board, 'PATCH', `/admin/content/posts/${id}/status`, { action: 'ARCHIVE' })
})

test('hai người cùng soạn: người lưu sau được báo và tải lại', async () => {
  const post = await call<{ id: string; updatedAt: string }>(board, 'POST', '/admin/content/posts', { title: `Bài chung ${tag}`, category: 'Tin CLB', scope: 'PUBLIC' })
  await board.goto(`/admin/content/posts/${post.id}`)
  const summary = board.getByLabel('Câu mở đầu')
  await expect(summary).toBeVisible()
  await call(board, 'PATCH', `/admin/content/posts/${post.id}`, { summary: 'Người kia viết', updatedAt: post.updatedAt })
  await summary.fill('Mình viết')
  await expect(board.getByRole('alert')).toContainText('Có người vừa sửa bản này, bạn tải lại để xem bản mới nhé.')
  board.once('dialog', (dialog) => void dialog.accept())
  await board.getByRole('button', { name: 'Tải lại' }).click()
  await expect(summary).toHaveValue('Người kia viết')
})

test('mất mạng ngay sau khi máy chủ lưu xong: viết tiếp là lưu tiếp, không báo nhầm có người khác sửa', async () => {
  const post = await call<{ id: string }>(board, 'POST', '/admin/content/posts', { title: `Bài rớt mạng ${tag}`, category: 'Tin CLB', scope: 'PUBLIC' })
  await board.goto(`/admin/content/posts/${post.id}`)
  const summary = board.getByLabel('Câu mở đầu')
  let dropped = false
  await board.route(`**/api/admin/content/posts/${post.id}`, async (route) => {
    if (dropped || route.request().method() !== 'PATCH') return route.fallback()
    dropped = true
    await route.fetch()
    await route.abort()
  })
  await summary.fill('Câu bị rớt')
  await expect(board.getByRole('alert')).toContainText('mất mạng')
  await summary.fill('Câu viết tiếp')
  await expect(board.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  expect((await call<{ summary: string }>(board, 'GET', `/admin/content/posts/${post.id}`)).summary).toBe('Câu viết tiếp')
  await board.unroute(`**/api/admin/content/posts/${post.id}`)
})

test('danh sách bài (KB-06-01): đăng thì khách thấy ở trang Tin tức, ghim, cất thì khách hết thấy, rồi khôi phục', async () => {
  const title = `Bài cất ${tag}`
  const post = await call<{ id: string; updatedAt: string }>(board, 'POST', '/admin/content/posts', { title, summary: 'Tóm tắt', content: 'Nội dung', category: 'Chia sẻ', scope: 'PUBLIC' })
  await call(board, 'PATCH', `/admin/content/posts/${post.id}/status`, { action: 'PUBLISH', updatedAt: post.updatedAt })
  await board.goto(`/admin/content/posts?q=${encodeURIComponent(title)}`)
  const row = board.getByRole('listitem').filter({ hasText: title })
  const more = row.getByRole('button', { name: `Việc khác với ${title}` })
  await member.goto('/news')
  await expect(member.getByRole('link', { name: title }).first()).toBeVisible()
  await more.click()
  await board.getByRole('button', { name: 'Ghim đầu trang tin' }).click()
  await expect(row.getByText('Đang ghim')).toBeVisible()
  await more.click()
  await board.getByRole('button', { name: 'Cất bài', exact: true }).click()
  await board.getByRole('alertdialog', { name: 'Cất bài này?' }).getByRole('button', { name: 'Cất bài' }).click()
  await expect(row).toHaveCount(0)
  await board.getByRole('button', { name: 'Đã cất 1' }).click()
  await expect(row.getByText('Còn 30 ngày')).toBeVisible()
  await member.goto('/news')
  await expect(member.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  await expect(member.getByText(title)).toHaveCount(0)
  await row.getByRole('button', { name: 'Khôi phục' }).click()
  await expect(row).toHaveCount(0)
  await board.getByRole('button', { name: 'Nháp 1' }).click()
  await expect(row.getByRole('link', { name: 'Viết tiếp' })).toBeVisible()
})

test('đợt tuyển: mở đợt hai bước, sửa câu hỏi rồi quay lại hộp, đóng sớm và mở lại', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `Đợt nền chung ${tag}`
  // Đợt mới chép câu của đợt trước, nên câu hỏi phải khác nhau giữa các lần chạy.
  const question = `Bạn học năm mấy ${tag}?`
  await board.goto('/admin/recruitment?edit=new')
  const modal = board.getByRole('dialog', { name: 'Mở đợt tuyển mới' })
  await modal.getByLabel('Tên đợt').fill('ab')
  await modal.getByRole('button', { name: 'Tiếp: câu hỏi' }).click()
  await expect(modal.getByLabel('Tên đợt')).toBeFocused()
  await expect(modal.getByText('Tên đợt cần ít nhất 3 ký tự.')).toBeVisible()

  await modal.getByLabel('Tên đợt').fill(title)
  await modal.getByRole('button', { name: 'Tiếp: câu hỏi' }).click()
  await expect(modal.getByText('2. Câu hỏi')).toBeVisible()

  await modal.getByRole('button', { name: 'Sửa câu hỏi' }).click()
  await expect(board.getByRole('heading', { name: 'Sửa câu hỏi' })).toBeVisible()
  await board.getByRole('button', { name: 'Chọn một', exact: true }).click()
  const label = board.getByRole('textbox', { name: /^Nội dung câu/ })
  await expect(label).toBeFocused()
  await label.fill(question)
  await board.getByLabel(/, lựa chọn 1$/).fill('Năm nhất')
  await board.getByLabel(/, lựa chọn 1$/).press('Enter')
  await expect(board.getByLabel(/, lựa chọn 2$/)).toBeFocused()
  await board.getByLabel(/, lựa chọn 2$/).fill('Năm hai')
  // Đổi chỗ bằng bàn phím.
  await board.getByRole('button', { name: /^Dời lựa chọn 2/ }).press('ArrowUp')
  await expect(board.getByLabel(/, lựa chọn 1$/)).toHaveValue('Năm hai')
  await board.getByRole('button', { name: 'Quay lại mở đợt' }).click()

  await expect(modal.getByText(question)).toBeVisible()
  await modal.getByRole('button', { name: 'Mở nhận đơn' }).click()
  const opened = board.getByRole('dialog', { name: 'Đợt tuyển đã mở' })
  await expect(opened.getByRole('button', { name: 'Chép link' })).toBeVisible()
  const link = (await opened.getByText(/\/recruitment\/.+\/apply/).innerText()).replace(/^[^/]+/, '')
  await opened.getByRole('button', { name: 'Đã xong' }).click()
  await expect(opened).toHaveCount(0)
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Đơn gia nhập APC' })).toBeVisible()

  // Trang Tuyển đang xem chính đợt vừa mở.
  await board.getByRole('region', { name: title }).getByRole('link', { name: 'Sửa đợt tuyển' }).click()
  const edit = board.getByRole('dialog', { name: `Sửa đợt nền chung ${tag}` })
  // Bấm Lùi khi đang gõ dở thì được hỏi lại, không mất chữ.
  await edit.getByLabel('Dự kiến nhận').fill('12')
  await board.goBack()
  await leaveDialog(board).getByRole('button', { name: 'Viết tiếp' }).click()
  await expect(edit.getByLabel('Dự kiến nhận')).toHaveValue('12')
  await edit.getByRole('button', { name: 'Đóng nhận đơn sớm' }).click()
  const ask = board.getByRole('alertdialog', { name: 'Đóng nhận đơn sớm?' })
  await expect(ask).toContainText('0 đơn đã nhận vẫn được giữ nguyên')
  const editUrl = board.url()
  await ask.getByRole('button', { name: 'Đóng nhận đơn' }).click()
  await expect(edit).toHaveCount(0)

  await board.goto(editUrl)
  await edit.getByLabel('Nhận đơn tới').fill(inHours(24 * 5).slice(0, 10))
  await edit.getByRole('button', { name: 'Lưu và mở lại đợt' }).click()
  await expect(edit).toHaveCount(0)
  await expect(board.getByRole('region', { name: title })).toContainText('còn')
})

test('xét đơn: ghi chú tự lưu, hẹn phỏng vấn không làm mất chữ đang gõ, sang đơn kế bên, chốt rồi báo kết quả', async ({ page }) => {
  test.setTimeout(90_000)
  const { departments } = await call<{ departments: { id: string }[] }>(board, 'GET', '/public/about')
  const slug = `xet-don-${tag}`
  const round = await call<{ id: string }>(board, 'POST', '/admin/recruitment', {
    title: `Đợt xét đơn ${tag}`,
    slug,
    description: 'Mô tả đợt tuyển để thử',
    audience: 'Sinh viên UMT',
    requirements: 'Ham học hỏi',
    opensAt: inHours(-1),
    closesAt: inHours(48),
    departmentIds: [departments[0]!.id],
    questions: [],
  })
  await call(board, 'POST', `/admin/recruitment/${round.id}/status`, { status: 'OPEN' })
  for (const [index, applicantName] of ['Ứng Viên Hai', 'Ứng Viên Một'].entries()) {
    await call(
      page, // khách: người đã đăng nhập không nộp đơn được
      'POST',
      `/public/recruitment-rounds/${slug}/applications`,
      { applicantName, applicantEmail: `uv${index}.${tag}@st.umt.edu.vn`, studentId: `U${index}${tag}`, cohort: 'Khóa 5', major: 'Công nghệ thông tin', phoneNumber: `090000020${index}`, desiredDepartmentId: departments[0]!.id, answers: {}, consent: true },
      { 'idempotency-key': crypto.randomUUID() },
    )
  }

  await board.goto(`/admin/recruitment?roundId=${round.id}`)
  const column = (name: string) => board.getByRole('region', { name: new RegExp(`^${name}`) })
  await expect(column('Đơn mới').getByRole('listitem')).toHaveCount(2)

  // Tên hộp là tên ứng viên; mở đơn mới là đơn sang Đang xem.
  await column('Đơn mới').getByRole('link', { name: 'Ứng Viên Một' }).click()
  const modal = board.getByRole('dialog', { name: 'Ứng Viên Một' })
  const note = modal.getByLabel('Ghi chú chung')
  await note.fill('Nói chuyện tốt')
  await expect(modal.getByText('Đã tự lưu, bạn sửa lần cuối')).toBeVisible()

  // Người khác vừa sửa ghi chú: hai bản đều còn, mình chọn bản nào thì giữ bản đó.
  const path = `/admin/recruitment/${round.id}/applications`
  const id = new URL(board.url()).pathname.split('/').at(-1)
  const { updatedAt } = await call<{ updatedAt: string }>(board, 'GET', `${path}/${id}`)
  await call(board, 'PATCH', `${path}/${id}/review`, { internalNote: 'Bản của người khác', updatedAt })
  await note.fill('Nói chuyện tốt, hợp ban')
  await expect(modal.getByRole('alert')).toContainText('Bản của người khác')
  await expect(note).toHaveValue('Nói chuyện tốt, hợp ban')
  // Chưa chọn bản nào thì nút khác cũng không đè được lên bản của người kia.
  await modal.getByRole('button', { name: 'Hẹn phỏng vấn' }).click()
  await expect(modal.getByRole('button', { name: 'Giữ bản của mình' })).toBeEnabled()
  expect((await call<{ internalNote: string }>(board, 'GET', `${path}/${id}`)).internalNote).toBe('Bản của người khác')
  await modal.getByRole('button', { name: 'Giữ bản của mình' }).click()
  await expect(modal.getByText('Đã tự lưu, bạn sửa lần cuối')).toBeVisible()

  // Bấm Hẹn phỏng vấn ngay khi chưa kịp tự lưu.
  await note.fill('Nói chuyện tốt, hợp ban, nên gặp')
  await modal.getByRole('button', { name: 'Hẹn phỏng vấn' }).click()
  const schedule = board.getByRole('dialog', { name: 'Hẹn Ứng Viên Một phỏng vấn' })
  // Ngày ngẫu nhiên, để không trùng giờ với ca đã hẹn trước đó cho cùng tài khoản.
  await schedule.getByLabel('Ngày').fill(inHours(24 * (3 + Math.floor(Math.random() * 1000))).slice(0, 10))
  await schedule.getByLabel('Địa điểm').fill(`Phòng ${tag}`)
  await schedule.getByRole('button', { name: 'Lưu lịch cho Một' }).click()
  await board.getByRole('dialog', { name: /^Đã lưu lịch/ }).getByRole('button', { name: 'Đóng' }).last().click()
  await expect(modal.getByRole('button', { name: 'Nhận', exact: true })).toBeVisible()
  await expect(note).toHaveValue('Nói chuyện tốt, hợp ban, nên gặp')

  const opened = board.waitForResponse((response) => response.url().endsWith('/status') && response.request().method() === 'POST')
  await modal.getByRole('button', { name: 'Đơn sau' }).click()
  await expect(board.getByRole('dialog', { name: 'Ứng Viên Hai' }).getByText('2/2')).toBeVisible()
  await expect(board.getByRole('button', { name: 'Đơn trước' })).toBeFocused()
  await opened
  await board.keyboard.press('Escape')
  await expect(board).toHaveURL(new RegExp(`/admin/recruitment\\?roundId=${round.id}$`))
  await expect(column('Phỏng vấn').getByRole('link', { name: 'Ứng Viên Một' })).toBeVisible()
  await expect(column('Đang xem').getByRole('link', { name: 'Ứng Viên Hai' })).toBeVisible()

  // Đánh dấu rồi làm một lượt.
  await column('Đang xem').getByLabel('Chọn Ứng Viên Hai').check()
  await board.getByRole('region', { name: 'Việc với các dòng đang chọn' }).getByRole('button', { name: 'Không nhận' }).click()
  await board.getByRole('dialog', { name: 'Chốt kết quả cho Ứng Viên Hai' }).getByRole('button', { name: 'Chốt kết quả' }).click()
  await board.getByRole('dialog', { name: 'Đã ghi kết quả 1 bạn' }).getByRole('button', { name: 'Tiếp tục xét đơn' }).click()
  await expect(column('Đang xem').getByRole('listitem')).toHaveCount(0)
  // Đơn đã ra khỏi bảng vẫn tìm được, gõ không dấu cũng ra.
  await board.getByLabel('Tìm theo tên, MSSV').fill('ung vien hai')
  await expect(board.getByText('Có 1 đơn khớp mà không nằm trên bảng:')).toBeVisible()
  await expect(board.getByRole('link', { name: 'Ứng Viên Hai' })).toBeVisible()
  await board.getByLabel('Tìm theo tên, MSSV').fill('')

  // Điện thoại: một cột một lúc, không tràn ngang.
  await board.setViewportSize({ width: 390, height: 780 })
  await expect(column('Đơn mới')).toBeHidden()
  await board.getByLabel('Bước của đơn').selectOption({ label: 'Đơn mới 0' })
  await expect(column('Phỏng vấn')).toBeHidden()
  await noOverflow(board)
  await board.setViewportSize({ width: 1280, height: 720 })

  // Chốt nhận: chưa có ngày hẹn thì máy chủ nhắc đúng ô, điền xong mới chốt được.
  await column('Phỏng vấn').getByRole('link', { name: 'Ứng Viên Một' }).click()
  await modal.getByRole('button', { name: 'Nhận', exact: true }).click()
  const decide = board.getByRole('dialog', { name: 'Chốt kết quả cho Ứng Viên Một' })
  await decide.getByRole('button', { name: 'Chốt kết quả' }).click()
  await expect(decide.getByLabel('Buổi đầu tiên')).toHaveAttribute('aria-invalid', 'true')
  await decide.getByLabel('Buổi đầu tiên').fill(vnInput(96))
  await decide.getByLabel('Trả lời trước').fill(vnInput(72).slice(0, 10))
  await decide.getByRole('button', { name: 'Chốt kết quả' }).click()
  await board.getByRole('dialog', { name: 'Đã ghi kết quả 1 bạn' }).getByRole('link', { name: 'Sang Báo kết quả' }).click()

  // Báo rồi thì kết quả khóa lại; bạn ấy đồng ý mới tạo được tài khoản.
  const row = (name: string) => board.getByRole('row').filter({ hasText: name })
  await expect(row('Ứng Viên Một').getByLabel('Kết quả của Ứng Viên Một')).toBeVisible()
  const markNotified = async (name: string) => {
    await board.getByRole('button', { name: `Đánh dấu đã báo cho ${name}` }).click()
    await board.getByRole('dialog', { name: `Đánh dấu đã báo cho ${name}?` }).getByRole('button', { name: 'Đánh dấu đã báo' }).click()
    await expect(row(name).getByLabel(`Kết quả của ${name}`)).toHaveCount(0)
  }
  await markNotified('Ứng Viên Một')
  await expect(row('Ứng Viên Một').getByRole('button', { name: 'Tạo tài khoản' })).toHaveCount(0)
  await row('Ứng Viên Một').getByLabel('Trả lời của Ứng Viên Một').selectOption({ label: 'Đồng ý' })
  await row('Ứng Viên Một').getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(board.getByText('Mật khẩu tạm, dùng trong 72 giờ')).toBeVisible()
  await board.getByRole('button', { name: 'Chép tin' }).click()
  await expect(board.getByRole('button', { name: 'Đã chép tin' })).toBeVisible()
  await expect(row('Ứng Viên Một').getByText('Vừa tạo tài khoản')).toBeVisible()

  // Báo nhầm: chọn kết quả đúng, ghi lý do rồi mới có tin đính chính.
  await markNotified('Ứng Viên Hai')
  await board.getByRole('button', { name: 'Việc khác với Ứng Viên Hai' }).click()
  await board.getByRole('button', { name: 'Sửa kết quả đã báo' }).click()
  const correct = board.getByRole('dialog', { name: 'Sửa kết quả đã báo' })
  await expect(correct.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled()
  await correct.getByRole('button', { name: 'Dự bị' }).click()
  await correct.getByLabel('Lý do sửa').fill('Ghi nhầm dòng')
  await correct.getByRole('button', { name: 'Lưu thay đổi' }).click()
  const saved = board.getByRole('dialog', { name: 'Đã lưu kết quả mới' })
  await expect(saved.getByText('Tin đính chính', { exact: true })).toBeVisible()
  await saved.getByRole('button', { name: 'Đóng' }).last().click()
  await board.getByRole('alertdialog', { name: 'Bạn chưa nhắn cho Hai' }).getByRole('button', { name: 'Để sau' }).click()
  await board.getByRole('button', { name: 'Việc khác với Ứng Viên Hai' }).click()
  await board.getByRole('button', { name: 'Nhắn lại kết quả' }).click()
  const again = board.getByRole('dialog', { name: /^Nhắn .*cho Ứng Viên Hai$/ })
  await expect(again.getByText('nhắn nhầm, xin lỗi bạn', { exact: false })).toBeVisible()
  await again.getByRole('button', { name: 'Đóng' }).last().click()
  await expect(board.getByRole('heading', { name: 'Dự bị 1' })).toBeVisible()
})

test('hồ sơ quản trị: nút về giữ bộ lọc; đổi bộ lọc không xóa trắng danh sách', async () => {
  await board.goto('/admin/members')
  await expect(board.locator('.admin-table')).toBeVisible()
  await board.route('**/api/admin/members/search', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600))
    await route.continue()
  })
  // Gõ xong là tự lọc, không có nút Tìm.
  await board.getByLabel('Tên hoặc MSSV').fill('member.a')
  await expect(board.locator('[data-list][aria-busy="true"] .admin-table')).toBeVisible()
  await expect(board.locator('[data-list][aria-busy="false"]')).toBeVisible()
  await board.unrouteAll()
  await board.locator('.admin-table').getByRole('link', { name: 'User member.a', exact: true }).click()
  await board.getByRole('link', { name: 'Về Thành viên' }).click()
  // Từ khóa có thể là MSSV nên không nằm trên URL.
  await expect(board).toHaveURL(/\/admin\/members$/)
  await expect(board.getByLabel('Tên hoặc MSSV')).toHaveValue('member.a')
})

test('đổi ban nhiều bạn: mất mạng thì bấm lại chỉ chạy tiếp; bạn vừa được người khác sửa thì bỏ dấu, phải xem lại', async () => {
  const make = (n: number) =>
    call<{ user: { id: string } }>(board, 'POST', '/admin/accounts', { username: `doiban${n}.${tag}`, email: `doiban${n}.${tag}@example.com`, fullName: `Đổi Ban ${tag} ${n}`, departmentId: null })
  const [first, second] = [await make(1), await make(2)]
  const departmentOf = async (id: string) => (await call<{ organization: { department: { name: string } | null } }>(board, 'GET', `/admin/members/${id}`)).organization.department?.name

  await board.goto('/admin/members')
  await board.getByLabel('Tên hoặc MSSV').fill(`Đổi Ban ${tag}`)
  await expect(board.locator('.admin-table tbody tr')).toHaveCount(2)
  await board.getByLabel(`Chọn Đổi Ban ${tag} 1`).check()
  await board.getByLabel(`Chọn Đổi Ban ${tag} 2`).check()
  await board.getByRole('button', { name: 'Đổi ban', exact: true }).click()
  const dialog = board.getByRole('dialog', { name: /^Đổi ban cho/ })
  const submit = dialog.getByRole('button', { name: /^Đổi ban cho/ })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Ban mới').selectOption({ label: 'Ban A' })
  await dialog.getByLabel('Lý do').fill('Xếp lại ban')

  // Lý do ngắn quá: dừng ngay ở bạn đầu tiên, lỗi nằm đúng ô.
  await dialog.getByLabel('Lý do').fill('ok')
  await submit.click()
  await expect(dialog.getByLabel('Lý do')).toHaveAttribute('aria-invalid', 'true')
  await dialog.getByLabel('Lý do').fill('Xếp lại ban')

  // Bảng xếp người mới tạo lên trước nên bạn 2 chạy trước. Mất mạng ở bạn 1 thì hộp còn mở, chỉ còn bạn 1.
  await board.route(`**/api/admin/members/${first.user.id}`, (route) => route.abort())
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('đã đổi xong 1 bạn')
  await expect(submit).toHaveText('Đổi ban cho 1 bạn')
  expect(await departmentOf(second.user.id)).toBe('Ban A')
  await board.unrouteAll()

  // Trong lúc đó người khác đã chuyển bạn 1 sang Ban B: bấm lại không được ghi đè.
  const { profile } = await call<{ profile: { updatedAt: string } }>(board, 'GET', `/admin/members/${first.user.id}`)
  const about = await call<{ departments: { id: string; name: string }[] }>(board, 'GET', '/public/about')
  await call(board, 'PATCH', `/admin/members/${first.user.id}`, { departmentId: about.departments.find(({ name }) => name === 'Ban B')!.id, reason: 'Người khác chuyển trước', updatedAt: profile.updatedAt })
  await submit.click()
  await expect(dialog).toBeHidden()
  const note = board.getByRole('alert').filter({ hasText: 'chưa đổi ban được cho 1 bạn' })
  await expect(note).toContainText(`Đổi Ban ${tag} 1, đang ở Ban B`)
  await expect(board.getByRole('region', { name: 'Việc với các dòng đang chọn' })).toHaveCount(0)
  expect(await departmentOf(first.user.id)).toBe('Ban B')

  // Xem lại rồi chọn lại thì đổi được.
  await board.getByLabel(`Chọn Đổi Ban ${tag} 1`).check()
  await board.getByRole('button', { name: 'Đổi ban', exact: true }).click()
  await dialog.getByLabel('Ban mới').selectOption({ label: 'Ban A' })
  await dialog.getByLabel('Lý do').fill('Đã hỏi lại hai ban')
  await submit.click()
  await expect(board.getByRole('status').filter({ hasText: 'Đã đổi ban cho 1 bạn' })).toBeAttached()
  await expect(note).toHaveCount(0)
  expect(await departmentOf(first.user.id)).toBe('Ban A')
})

test('danh sách thành viên lọc theo vai trò, giữ trên URL', async () => {
  // Từ khóa của lượt tìm trước đi theo lịch sử của tab: ghé trang khác để bắt đầu từ danh sách đầy đủ.
  await board.goto('/admin')
  await board.goto('/admin/members')
  // Danh sách nhớ từ khóa của lần tìm trước.
  await board.getByLabel('Tên hoặc MSSV').fill('')
  await board.getByLabel('Vai trò').selectOption({ label: 'Ban Chủ nhiệm' })
  await expect(board).toHaveURL(/role=BOARD/)
  await expect(board.locator('.admin-table').getByRole('link', { name: 'User board', exact: true })).toBeVisible()
  await expect(board.locator('.admin-table').getByRole('link', { name: 'User member.a', exact: true })).toHaveCount(0)
})

test('đổi bộ lọc mà lỗi thì hiện màn lỗi kèm Thử lại, không để danh sách cũ khớp nhầm bộ lọc mới', async () => {
  await member.goto('/portal/members')
  await expect(member.getByRole('list', { name: 'Danh sách thành viên' })).toBeVisible()
  await member.route('**/api/portal/members?**', (route) => route.fulfill({ status: 500, json: { error: 'internal', message: 'Lỗi hệ thống. Mã tham chiếu: thu' } }))
  await member.getByRole('group', { name: 'Lọc theo ban' }).getByRole('button').nth(1).click()
  await expect(member.getByRole('alert')).toContainText('Lỗi này do tụi mình')
  await member.unrouteAll()
  await member.getByRole('button', { name: 'Thử lại' }).click()
  await expect(member.getByRole('alert')).toHaveCount(0)
})

test('khách giữ chỗ: lỗi đúng ô, chính sách mở tab mới, giữ xong ra vé ngay, thành viên thì một chạm', async ({ page }) => {
  const event = await createEvent(40, { capacity: 5 })
  await page.goto(`/events/${event.slug}`)
  await expect(page.getByText('Dòng một')).toHaveCSS('white-space', 'pre-line')
  await page.goto(`/events/${event.slug}/register`)
  const submit = page.getByRole('main').getByRole('button', { name: 'Giữ chỗ', exact: true })
  const email = page.getByLabel('Email')
  const studentId = page.getByLabel('Mã số sinh viên')
  await page.getByLabel('Họ và tên').fill('Khách Thử')
  await email.fill('sai')
  await studentId.fill('24')
  await expect(submit).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Mình đồng ý' }).check()
  await submit.click()
  await expect(email).toBeFocused()
  await expect(page.getByText('Email này chưa đúng', { exact: false })).toBeVisible()
  await email.fill(`giu-cho.${tag}@example.com`)
  await expect(page.getByText('Email này chưa đúng', { exact: false })).toHaveCount(0)
  await expect(studentId).toHaveAttribute('aria-invalid', 'true')

  const [policy] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Đọc đầy đủ' }).click()])
  await expect(policy).toHaveURL(/\/privacy$/)
  await expect(page.getByLabel('Họ và tên')).toHaveValue('Khách Thử')

  // MSSV chỉ hỏi sinh viên UMT.
  await page.getByRole('button', { name: 'Trường khác' }).click()
  await expect(studentId).toHaveCount(0)
  // Câu đồng ý vừa đổi nên phải đánh dấu lại.
  await expect(submit).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Mình đồng ý' }).check()
  await submit.click()
  await expect(page.getByRole('heading', { name: 'Bạn đã giữ được chỗ rồi!' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hủy giữ chỗ' })).toBeVisible()
  // Mã và email không lên địa chỉ trang.
  await expect(page).toHaveURL(new RegExp(`/events/${event.slug}/register$`))

  await member.goto(`/events/${event.slug}`)
  await member.getByRole('main').getByRole('button', { name: 'Giữ chỗ một chạm' }).click()
  await expect(member.getByRole('heading', { name: 'Bạn có chỗ rồi' })).toBeVisible()
})

test('chỗ cuối vừa có người giữ: khách bấm sau được báo rõ, chữ đã gõ còn nguyên', async ({ page }) => {
  const event = await createEvent(40, { capacity: 1 })
  await page.goto(`/events/${event.slug}/register`)
  await page.getByLabel('Họ và tên').fill('Khách Đến Sau')
  await page.getByLabel('Email').fill(`den-sau.${tag}@example.com`)
  await page.getByRole('button', { name: 'Đã đi làm' }).click()
  await page.getByRole('checkbox', { name: 'Mình đồng ý' }).check()
  const first = await page.request.post(`/api/public/events/${event.slug}/registrations`, { headers: { origin }, data: { fullName: 'Khách Đến Trước', email: `den-truoc.${tag}@example.com`, guestKind: 'WORKING', consent: true } })
  expect(first.status()).toBe(201)

  await page.getByRole('main').getByRole('button', { name: 'Giữ chỗ', exact: true }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Buổi này có thể vừa hết chỗ')
  await expect(page.getByLabel('Họ và tên')).toHaveValue('Khách Đến Sau')
  await page.goto(`/events/${event.slug}`)
  await expect(page.getByRole('heading', { name: 'Đủ 1 bạn rồi' })).toBeVisible()
})

test('tra cứu trống: chỉ đúng ô thiếu; link Bỏ qua menu và favicon', async ({ page }) => {
  for (const path of ['/events/registration-lookup', '/recruitment/application-lookup']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/lookup$/)
    await page.locator('main form').getByRole('button', { name: 'Xem' }).click()
    await expect(page.locator('main input[name=code]')).toBeFocused()
    await expect(page.locator('main input[name=email]')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('main')).not.toContainText('Dữ liệu không hợp lệ')
  }

  const titles = new Set<string>()
  for (const path of ['/', '/news', '/events', '/projects', '/recruitment', '/login', '/khong-co-trang-nay']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    titles.add(await page.title())
  }
  expect(titles.size).toBe(7)

  await page.goto('/news')
  expect((await page.request.get('/favicon.png')).headers()['content-type']).toContain('image/png')
  // Mã của trang tải sau sự kiện load: chờ trang vẽ xong rồi mới bấm Tab.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Bỏ qua menu' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#noi-dung')).toBeFocused()
})
