import { type APIResponse, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

// Các lỗi nền dùng chung: bấm thật như người dùng. Cả tệp đăng nhập `board` một lần vì mã 2 lớp không dùng lại được.

const tag = Date.now().toString(36)
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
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
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
  member = await (await browser.newContext({ baseURL })).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)
})
test.afterAll(async () => {
  await board.context().close()
  await member.context().close()
})

test('Ngừng tham gia: hộp xác nhận gửi được yêu cầu và hồ sơ báo đã cập nhật', async () => {
  const username = `roi.${tag}`
  const { user } = await call<{ user: { id: string } }>(board, 'POST', '/admin/accounts', {
    username,
    email: `${username}@example.com`,
    fullName: `Người Rời ${tag}`,
    departmentId: null,
  })
  await board.goto(`/admin/members/${user.id}`)
  await expect(board).toHaveTitle(`Người Rời ${tag} — CLB APC`)
  await board.getByRole('button', { name: 'Sửa hồ sơ' }).click()
  const form = board.getByRole('dialog', { name: 'Thông tin thành viên' })
  // Mở form thì gõ được ngay, không nằm ở nút Đóng.
  await expect(form.getByLabel('Mã số sinh viên')).toBeFocused()
  await form.getByRole('button', { name: 'Ngừng tham gia' }).click()
  const confirm = board.getByRole('alertdialog', { name: /Ngừng tham gia/ })
  await confirm.getByLabel('lý do').fill('Đã rời câu lạc bộ')
  await confirm.getByRole('button', { name: 'Xác nhận Ngừng tham gia' }).click()

  await expect(form).toHaveCount(0)
  await expect(board.getByRole('status').filter({ hasText: 'Cập nhật thông tin thành viên thành công.' })).toBeVisible()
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
  const form = board.getByRole('dialog', { name: 'Thông tin thành viên' })
  const studentId = form.getByLabel('Mã số sinh viên')
  await studentId.fill(`T${tag}`)
  await form.getByLabel('Lý do thay đổi').fill('Thử trùng mã')
  await form.getByRole('button', { name: 'Lưu thành viên' }).click()
  await expect(studentId).toHaveAttribute('aria-invalid', 'true')
  await expect(studentId).toBeFocused()
  await studentId.fill(`T${tag}2`)
  await expect(studentId).toHaveAttribute('aria-invalid', 'false')
  await expect(form.getByRole('alert')).toHaveCount(0)
})

test('hủy đăng ký xong thì hộp hỏi đóng lại', async () => {
  const event = await createEvent(72)
  await member.goto(`/portal/events/${event.id}`)
  await expect(member).toHaveTitle(`${event.title} — CLB APC`)
  await member.getByRole('dialog').getByRole('button', { name: /^Đăng ký/ }).click()
  await member.getByRole('button', { name: 'Hủy đăng ký', exact: true }).click()
  const confirm = member.getByRole('alertdialog', { name: 'Hủy đăng ký sự kiện?' })
  await expect(confirm.getByRole('button', { name: 'Quay lại' })).toBeVisible()
  await confirm.getByRole('button', { name: 'Xác nhận hủy đăng ký' }).click()
  await expect(confirm).toBeHidden()
  await expect(member.getByText('Đã hủy đăng ký.', { exact: false })).toBeVisible()
})

test('đóng chi tiết mở từ Bảng tin thì về Bảng tin; mở thẳng bằng link thì về danh sách', async () => {
  await member.goto('/portal/feed')
  await member.waitForLoadState('networkidle')
  const link = member.locator('section', { hasText: 'Sự kiện sắp tới' }).locator('li a').first()
  const href = await link.getAttribute('href')
  await link.click()
  await expect(member).toHaveURL(new RegExp(`${href}$`))
  await member.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click()
  await expect(member).toHaveURL(/\/portal\/feed$/)
  await expect(member).toHaveTitle(/^Bảng tin/)

  await member.goto(href!)
  await member.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click()
  await expect(member).toHaveURL(/\/portal\/events$/)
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
  expect(await board.evaluate('document.documentElement.style.overflow')).toBe('')
})

test('công bố bài khi chưa lưu thì bản lên trang là bản vừa sửa', async () => {
  const post = await call<{ id: string }>(board, 'POST', '/admin/content/posts', {
    title: `Bài nền chung ${tag}`,
    summary: 'Tóm tắt gốc',
    content: 'Nội dung',
    category: 'Tin tức',
    scope: 'PUBLIC',
  })
  await board.goto(`/admin/content/posts/${post.id}`)
  const modal = board.getByRole('dialog', { name: 'Sửa bài viết' })
  await modal.getByLabel('tóm tắt').fill('Tóm tắt vừa sửa')
  await modal.getByRole('button', { name: 'Công bố', exact: true }).click()
  const confirm = board.getByRole('dialog', { name: 'Công bố bài viết' })
  await confirm.getByRole('button', { name: 'Công bố', exact: true }).click()
  await expect(confirm).toBeHidden()
  await expect(modal.getByText('Đã công bố', { exact: true })).toBeVisible()
  const saved = await call<{ status: string; summary: string }>(board, 'GET', `/admin/content/posts/${post.id}`)
  expect(saved).toMatchObject({ status: 'PUBLISHED', summary: 'Tóm tắt vừa sửa' })

  // Đang sửa dở mà gỡ bài: chữ đang gõ còn nguyên, đóng thì hỏi.
  await modal.getByLabel('tóm tắt').fill('Tóm tắt sửa tiếp')
  await modal.getByRole('button', { name: 'Gỡ để sửa' }).click()
  await board.getByRole('alertdialog', { name: 'Gỡ bài về bản nháp' }).getByRole('button', { name: 'Gỡ để sửa' }).click()
  await expect(modal.getByText('Bản nháp', { exact: true })).toBeVisible()
  await expect(modal.getByLabel('tóm tắt')).toHaveValue('Tóm tắt sửa tiếp')
  await board.keyboard.press('Escape')
  await leaveDialog(board).getByRole('button', { name: 'Bỏ đi' }).click()
  await expect(modal).toHaveCount(0)
})

test('bài viết gửi trống: lỗi tiếng Việt ở từng ô', async () => {
  await board.goto('/admin/content/posts/new')
  const modal = board.getByRole('dialog', { name: 'Viết bài mới' })
  await modal.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await expect(modal.getByLabel('tiêu đề')).toBeFocused()
  await expect(modal.getByText('Không được để trống.').first()).toBeVisible()
  expect(await modal.innerText()).not.toMatch(/Too small|Invalid|expected/)
})

test('dự án: gõ công nghệ có dấu phẩy là được thêm', async () => {
  await board.goto('/admin/content/projects/new')
  const modal = board.getByRole('dialog', { name: 'Thêm dự án' })
  await modal.getByLabel('tiêu đề').fill(`Dự án ${tag}`)
  await modal.getByLabel('mô tả').fill('Mô tả dự án')
  await modal.getByLabel('thêm công nghệ').pressSequentially('React, TypeScript')
  await modal.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(modal).toHaveCount(0)
  const { items } = await call<{ items: { id: string; title: string }[] }>(board, 'GET', '/admin/content/projects?pageSize=20')
  const project = await call<{ technologies: string[] }>(board, 'GET', `/admin/content/projects/${items.find((item) => item.title === `Dự án ${tag}`)!.id}`)
  expect(project.technologies).toEqual(['React', 'TypeScript'])
})

test('đợt tuyển: Enter thêm lựa chọn, lỗi chỉ đúng câu hỏi sai', async () => {
  await board.goto('/admin/recruitment/new')
  const modal = board.getByRole('dialog', { name: 'Tạo đợt tuyển' })
  await modal.getByLabel('Tiêu đề đợt tuyển').fill(`Đợt nền chung ${tag}`)
  await modal.getByLabel('Thời gian mở').fill('2027-01-05T08:00')
  await modal.getByLabel('Thời gian đóng').fill('2027-01-20T23:59')
  await modal.getByLabel('Mô tả ngắn').fill('Mô tả đợt tuyển để thử')
  await modal.getByLabel('Đối tượng').fill('Sinh viên UMT')
  await modal.getByLabel('Yêu cầu').fill('Ham học hỏi')
  await modal.getByRole('checkbox').first().check()
  await modal.getByRole('button', { name: '+ Đoạn ngắn' }).click()
  await modal.getByRole('button', { name: '+ 1 Lựa chọn' }).click()
  await modal.getByLabel('Câu 1: đoạn ngắn').fill('Vì sao bạn muốn vào APC?')
  await modal.getByLabel('Câu 2, lựa chọn 1').fill('Năm nhất')
  await modal.getByLabel('Câu 2, lựa chọn 1').press('Enter')
  await expect(modal.getByLabel('Câu 2, lựa chọn 2')).toBeFocused()
  await expect(board).toHaveURL(/\/admin\/recruitment\/new$/)

  await modal.getByRole('button', { name: 'Lưu bản nháp' }).click()
  const label = modal.getByLabel('Câu 2: một lựa chọn')
  await expect(label).toBeFocused()
  await expect(label).toHaveAttribute('aria-invalid', 'true')
  await expect(modal.getByLabel('Câu 2, lựa chọn 2')).toHaveAttribute('aria-invalid', 'true')
  await expect(modal.getByLabel('Câu 1: đoạn ngắn')).toHaveAttribute('aria-invalid', 'false')
  await expect(modal.getByLabel('Tiêu đề đợt tuyển')).toHaveAttribute('aria-invalid', 'false')

  await label.fill('Bạn học năm mấy?')
  await expect(label).toHaveAttribute('aria-invalid', 'false')
  await expect(modal.getByLabel('Câu 2, lựa chọn 2')).toHaveAttribute('aria-invalid', 'true')
  await modal.getByLabel('Câu 2, lựa chọn 2').fill('Năm hai')
  await modal.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await expect(board).toHaveURL(/\/admin\/recruitment\/[^/]+$/)
  await expect(board).toHaveTitle(`Đợt nền chung ${tag} — CLB APC`)
})

test('xét đơn: ghi chú tự lưu, hẹn phỏng vấn không làm mất chữ đang gõ, sang đơn kế bên', async ({ page }) => {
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
      { applicantName, applicantEmail: `uv${index}.${tag}@st.umt.edu.vn`, studentId: `U${index}${tag}`, desiredDepartmentId: departments[0]!.id, answers: {}, consent: true },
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
  await modal.getByRole('button', { name: 'Giữ bản của mình' }).click()
  await expect(modal.getByText('Đã tự lưu, bạn sửa lần cuối')).toBeVisible()

  // Bấm Hẹn phỏng vấn ngay khi chưa kịp tự lưu.
  await note.fill('Nói chuyện tốt, hợp ban, nên gặp')
  await modal.getByRole('button', { name: 'Hẹn phỏng vấn' }).click()
  await board.getByRole('dialog', { name: 'Mời Ứng Viên Một phỏng vấn?' }).getByRole('button', { name: 'Mời phỏng vấn' }).click()
  await expect(modal.getByRole('button', { name: 'Nhận', exact: true })).toBeVisible()
  await expect(note).toHaveValue('Nói chuyện tốt, hợp ban, nên gặp')

  await modal.getByRole('button', { name: 'Đơn sau' }).click()
  await expect(board.getByRole('dialog', { name: 'Ứng Viên Hai' }).getByText('2/2')).toBeVisible()
  await board.keyboard.press('Escape')
  await expect(board).toHaveURL(new RegExp(`/admin/recruitment\\?roundId=${round.id}$`))
  await expect(column('Phỏng vấn').getByRole('link', { name: 'Ứng Viên Một' })).toBeVisible()
  await expect(column('Đang xem').getByRole('link', { name: 'Ứng Viên Hai' })).toBeVisible()

  // Đánh dấu rồi làm một lượt.
  await column('Đang xem').getByLabel('Chọn Ứng Viên Hai').check()
  await board.getByRole('region', { name: 'Việc với các dòng đang chọn' }).getByRole('button', { name: 'Không nhận' }).click()
  await board.getByRole('alertdialog', { name: 'Không nhận Ứng Viên Hai?' }).getByRole('button', { name: 'Không nhận và báo ngay' }).click()
  await expect(column('Đang xem').getByRole('listitem')).toHaveCount(0)

  // Điện thoại: một cột một lúc, không tràn ngang.
  await board.setViewportSize({ width: 390, height: 780 })
  await expect(column('Đơn mới')).toBeHidden()
  await board.getByLabel('Bước của đơn').selectOption({ label: 'Đơn mới 0' })
  await expect(column('Phỏng vấn')).toBeHidden()
  expect(await board.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
  await board.setViewportSize({ width: 1280, height: 720 })
})

test('hồ sơ quản trị: nút về giữ bộ lọc; đổi bộ lọc không xóa trắng danh sách', async () => {
  await board.goto('/admin/members')
  await expect(board.locator('.admin-table')).toBeVisible()
  await board.route('**/api/admin/members?**', async (route) => {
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
  await expect(board).toHaveURL(/\/admin\/members\?q=member\.a$/)
  await expect(board.getByLabel('Tên hoặc MSSV')).toHaveValue('member.a')
})

test('đổi ban nhiều bạn: bạn nào chưa đổi được thì giữ dấu, bấm lại chỉ chạy tiếp bạn đó', async () => {
  const make = (n: number) =>
    call<{ user: { id: string } }>(board, 'POST', '/admin/accounts', { username: `doiban${n}.${tag}`, email: `doiban${n}.${tag}@example.com`, fullName: `Đổi Ban ${tag} ${n}`, departmentId: null })
  const [first, second] = [await make(1), await make(2)]
  const departmentOf = async (id: string) => (await call<{ organization: { department: { name: string } | null } }>(board, 'GET', `/admin/members/${id}`)).organization.department?.name

  await board.goto(`/admin/members?q=${encodeURIComponent(`Đổi Ban ${tag}`)}`)
  await board.getByLabel(`Chọn Đổi Ban ${tag} 1`).check()
  await board.getByLabel(`Chọn Đổi Ban ${tag} 2`).check()
  await board.getByRole('button', { name: 'Đổi ban', exact: true }).click()
  const dialog = board.getByRole('dialog', { name: /^Đổi ban cho/ })
  const submit = dialog.getByRole('button', { name: /^Đổi ban cho/ })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Ban mới').selectOption({ label: 'Ban A' })
  await dialog.getByLabel('Lý do').fill('Xếp lại ban')

  await board.route(`**/api/admin/members/${second.user.id}`, (route) => route.fulfill({ status: 409, json: { error: 'conflict', message: 'Thành viên vừa được người khác cập nhật.' } }))
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('Đã đổi ban cho 1 trên 2 bạn')
  await board.unrouteAll()
  await expect(submit).toHaveText('Đổi ban cho 1 bạn')
  await submit.click()
  await expect(dialog).toBeHidden()
  await expect(board.getByRole('status').filter({ hasText: 'Đã đổi ban cho 1 bạn' })).toBeAttached()
  await expect(board.getByRole('region', { name: 'Việc với các dòng đang chọn' })).toHaveCount(0)
  expect([await departmentOf(first.user.id), await departmentOf(second.user.id)]).toEqual(['Ban A', 'Ban A'])
})

test('đổi bộ lọc mà lỗi thì hiện màn lỗi kèm Thử lại, không để danh sách cũ khớp nhầm bộ lọc mới', async () => {
  await member.goto('/portal/members')
  await expect(member.getByRole('list', { name: 'Danh sách thành viên' })).toBeVisible()
  await member.route('**/api/portal/members?**', (route) => route.fulfill({ status: 500, json: { error: 'internal', message: 'Lỗi hệ thống. Mã tham chiếu: thu' } }))
  await member.getByRole('group', { name: 'Lọc theo ban' }).getByRole('button').nth(1).click()
  await expect(member.getByRole('alert')).toContainText('Mã tham chiếu: thu')
  await member.unrouteAll()
  await member.getByRole('button', { name: 'Thử lại' }).click()
  await expect(member.getByRole('alert')).toHaveCount(0)
})

test('Thông tin APC: xem trước không mất phần đang sửa, liên kết thiếu tên thì báo đúng ô', async () => {
  await board.goto('/admin/organization/profile')
  const description = board.getByLabel('Mô tả')
  const original = await description.inputValue()
  await description.fill(`${original} (đang sửa ${tag})`)
  await board.getByRole('button', { name: 'Xem trước trang Về APC' }).click()
  await expect(board.getByText(`(đang sửa ${tag})`, { exact: false }).first()).toBeVisible()
  await board.getByRole('link', { name: '← Quay lại chỉnh sửa' }).click()
  await expect(description).toHaveValue(`${original} (đang sửa ${tag})`)
  await board.getByRole('button', { name: 'Xem trước trang Về APC' }).click()
  await expect(board).toHaveURL(/\/about$/)
  await board.goBack()
  await expect(description).toHaveValue(`${original} (đang sửa ${tag})`)

  // Sang tab khác khi chưa lưu thì hỏi.
  await board.getByRole('navigation', { name: 'Website' }).getByRole('link', { name: 'Bài viết' }).click()
  await leaveDialog(board).getByRole('button', { name: 'Viết tiếp' }).click()

  await board.getByRole('button', { name: '+ Thêm liên kết' }).click()
  const count = await board.getByLabel(/^Tên liên kết/).count()
  await board.getByLabel(`Đường dẫn của liên kết ${count}`).fill('https://example.com')
  await board.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(board.getByLabel(`Tên liên kết ${count}`, { exact: true })).toBeFocused()
  await expect(board.getByText('Tên liên kết không được để trống')).toBeVisible()

  await board.getByRole('navigation', { name: 'Website' }).getByRole('link', { name: 'Bài viết' }).click()
  await leaveDialog(board).getByRole('button', { name: 'Bỏ đi' }).click()
  await expect(board).toHaveURL(/\/content\/posts$/)
})

test('chưa tới giờ bắt đầu thì điểm danh được mà chưa chốt được; tổng đếm cả buổi', async ({ page }) => {
  const future = await createEvent(30)
  await call(page, 'POST', `/public/events/${future.slug}/registrations`, { fullName: 'Khách tới sớm', email: `som.${tag}@example.com`, studentId: `S${tag}`, consent: true })
  const total = (label: string, value: number) => expect(board.locator('.admin-toolbar span', { hasText: `${label} ${value}` }).first()).toBeVisible()
  await board.goto(`/admin/events/${future.id}/attendance`)
  await expect(board.getByText('tới giờ đó mới chốt được', { exact: false })).toBeVisible()
  await expect(board.getByRole('button', { name: 'Chốt điểm danh' })).toBeDisabled()
  await board.getByRole('row', { name: /Khách tới sớm/ }).getByRole('button', { name: 'Có mặt' }).click()
  await total('Có mặt', 1)

  const live = await createEvent(-1)
  for (let i = 0; i < 21; i++) {
    await call(page, 'POST', `/public/events/${live.slug}/registrations`, { fullName: `Khách ${i}`, email: `khach${i}.${tag}@example.com`, studentId: `K${tag}${i}`, consent: true })
  }
  await board.goto(`/admin/events/${live.id}/attendance`)
  await total('Chưa điểm danh', 21)
  await board.getByRole('row', { name: /Khách 0/ }).getByRole('button', { name: 'Có mặt' }).click()
  await total('Có mặt', 1)
  await board.getByRole('button', { name: 'Trang sau' }).click()
  await expect(board.getByText('Khách 20')).toBeVisible()
  await total('Có mặt', 1)
  await total('Chưa điểm danh', 20)
})

test('khách đăng ký sự kiện: lỗi đúng ô bằng tiếng Việt, chính sách mở tab mới, mô tả giữ xuống dòng', async ({ page }) => {
  const event = await createEvent(40)
  await page.goto(`/events/${event.slug}`)
  await expect(page.getByText('Dòng một')).toHaveCSS('white-space', 'pre-line')
  await page.goto(`/events/${event.slug}/register`)
  await page.getByLabel('họ và tên').fill('Khách Thử')
  await page.getByLabel('email').fill('sai')
  await page.getByLabel('mã số sinh viên').fill('24')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Đăng ký tham gia →' }).click()
  await expect(page.getByLabel('email')).toBeFocused()
  await expect(page.getByText('Email chưa đúng, ví dụ ten@gmail.com.')).toBeVisible()
  await page.getByLabel('email').fill('khach@example.com')
  await expect(page.getByText('Email chưa đúng', { exact: false })).toHaveCount(0)
  await expect(page.getByLabel('mã số sinh viên')).toHaveAttribute('aria-invalid', 'true')

  const [policy] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'chính sách quyền riêng tư', exact: true }).click()])
  await expect(policy).toHaveURL(/\/privacy$/)
  await expect(page.getByLabel('họ và tên')).toHaveValue('Khách Thử')
})

test('tra cứu trống: chỉ đúng ô thiếu; link Bỏ qua menu và favicon', async ({ page }) => {
  for (const path of ['/events/registration-lookup', '/recruitment/application-lookup']) {
    await page.goto(path)
    await page.locator('main form').getByRole('button', { name: /^Tra cứu/ }).click()
    await expect(page.locator('main input[name=email]')).toBeFocused()
    await expect(page.locator('main input[name=code]')).toHaveAttribute('aria-invalid', 'true')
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
