import { type BrowserContext, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, noOverflow } from './helpers.js'

// Một đợt riêng cho cả tệp: hẹn nhiều bạn, trùng giờ, đổi giờ, ghi phiếu, trên máy tính và điện thoại.
const tag = Date.now().toString(36)
const HOUR = 3_600_000
// Mỗi lượt chạy một ngày khác nhau, để không trùng giờ với ca đã hẹn trước đó cho cùng tài khoản.
const day = new Date(Date.now() + (3 + Math.floor(Math.random() * 1000)) * 24 * HOUR).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
let context: BrowserContext
let board: Page
let round: { id: string }

async function call<T>(page: Page, method: 'GET' | 'POST' | 'PATCH', path: string, data?: object, headers: Record<string, string> = {}) {
  const response = await page.request.fetch(`/api${path}`, { method, headers: { origin: new URL(test.info().project.use.baseURL!).origin, ...headers }, ...(data ? { data } : {}) })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000)
  context = await browser.newContext({ baseURL: test.info().project.use.baseURL!, permissions: ['clipboard-read', 'clipboard-write'] })
  // Không mở zalo.me thật khi chạy test.
  await context.route('https://zalo.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'Zalo' }))
  board = await context.newPage()
  await loginAsAdmin(board)
  const { departments } = await call<{ departments: { id: string }[] }>(board, 'GET', '/public/about')
  const slug = `phong-van-${tag}`
  round = await call(board, 'POST', '/admin/recruitment', {
    title: `Đợt phỏng vấn ${tag}`,
    slug,
    description: 'Mô tả đợt tuyển để thử',
    audience: 'Sinh viên UMT',
    requirements: 'Ham học hỏi',
    opensAt: new Date(Date.now() - HOUR).toISOString(),
    closesAt: new Date(Date.now() + 48 * HOUR).toISOString(),
    departmentIds: [departments[0]!.id],
    questions: [],
  })
  await call(board, 'POST', `/admin/recruitment/${round.id}/status`, { status: 'OPEN' })
  const guest = await browser.newPage({ baseURL: test.info().project.use.baseURL! })
  for (const [index, applicantName] of ['Lê Thử Ba', 'Lê Thử Hai', 'Lê Thử Một'].entries()) {
    await call(
      guest,
      'POST',
      `/public/recruitment-rounds/${slug}/applications`,
      { applicantName, applicantEmail: `pv${index}.${tag}@st.umt.edu.vn`, studentId: `V${index}${tag}`, cohort: 'Khóa 5', major: 'Công nghệ thông tin', phoneNumber: `090000021${index}`, desiredDepartmentId: departments[0]!.id, answers: {}, consent: true },
      { 'idempotency-key': crypto.randomUUID() },
    )
  }
  await guest.close()
})
test.afterAll(() => context.close())

const row = (name: string) => board.getByRole('article').filter({ hasText: name })

test('hẹn hai bạn, báo trùng phòng, dời một chạm, đổi giờ', async () => {
  await board.goto(`/admin/recruitment?tab=interviews&roundId=${round.id}`)
  await expect(board.getByText('Chưa có lịch phỏng vấn nào')).toBeVisible()

  // Chọn hai trong ba bạn; giờ tự cộng theo ca, tin xem trước điền đủ.
  await board.getByRole('button', { name: 'Hẹn phỏng vấn', exact: true }).click()
  const dialog = board.getByRole('dialog', { name: /phỏng vấn$/ })
  await dialog.getByRole('button', { name: 'Lưu lịch', exact: true }).click()
  await expect(dialog.getByText('Bạn chọn ít nhất một bạn để hẹn nhé.')).toBeVisible()
  await expect(dialog.getByRole('checkbox', { name: 'Lê Thử Một' })).toBeFocused()
  await dialog.getByRole('checkbox', { name: 'Lê Thử Một' }).check()
  await dialog.getByRole('checkbox', { name: 'Lê Thử Hai' }).check()
  await dialog.getByLabel('Ngày').fill(day)
  await dialog.getByLabel('Địa điểm').fill(`Phòng ${tag}`)
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Lê Thử Hai' })).toContainText('18:30')
  await expect(dialog.getByText(new RegExp(`Thân chào bạn Một,[\\s\\S]*18:00[\\s\\S]*Phòng ${tag}`)).last()).toBeVisible()
  await dialog.getByRole('button', { name: 'Lưu lịch cho 2 bạn' }).click()
  const invites = board.getByRole('dialog', { name: /^Đã lưu lịch/ })
  await expect(invites.getByRole('listitem')).toHaveCount(2)
  await invites.getByRole('button', { name: 'Đóng' }).last().click()
  await expect(row('Lê Thử Một')).toContainText('Chưa nhắn')

  // Hẹn bạn thứ ba đúng giờ đã có người: hỏi lại một lần, vẫn lưu thì lịch tô trùng và có nút dời.
  await board.getByRole('button', { name: 'Hẹn Lê Thử Ba phỏng vấn' }).click()
  const third = board.getByRole('dialog', { name: 'Hẹn Lê Thử Ba phỏng vấn' })
  await expect(third.getByLabel('Địa điểm')).toHaveValue(`Phòng ${tag}`)
  await third.getByLabel('Ngày').fill(day)
  await third.getByRole('button', { name: 'Lưu lịch cho Ba' }).click()
  await expect(third.getByRole('alert')).toContainText(`Phòng ${tag} đã có ca khác lúc 18:00`)
  await third.getByRole('button', { name: 'Vẫn lưu lịch này' }).click()
  await invites.getByRole('button', { name: 'Đóng' }).last().click()
  const clash = board.getByRole('region', { name: 'Trùng giờ: hai bạn cùng hẹn 18:00' })
  await expect(clash.getByRole('article')).toHaveCount(2)
  await clash.getByRole('button', { name: /^Dời Thử (Ba|Một) sang 19:00$/ }).click()
  await expect(clash).toHaveCount(0)

  await board.getByRole('button', { name: 'Đổi giờ của Lê Thử Hai' }).click()
  const change = board.getByRole('dialog', { name: 'Đổi giờ cho Lê Thử Hai' })
  await change.getByLabel('Giờ mới').fill('20:00')
  await change.getByRole('button', { name: 'Lưu giờ mới' }).click()
  await expect(row('Lê Thử Hai')).toContainText('Đổi từ 18:30, cần nhắn lại')
})

test('ghi phiếu trong đơn; điện thoại có khối ca của mình và nút Ghi phiếu', async () => {
  await row('Lê Thử Hai').getByRole('link', { name: 'Lê Thử Hai' }).click()
  const modal = board.getByRole('dialog', { name: 'Lê Thử Hai' })
  const sheet = modal.getByRole('region', { name: 'Phiếu của bạn' })
  await sheet.getByLabel('Một dòng nhận xét').fill('Nói chuyện vui')
  // Ghi chú chung tự lưu không làm phiếu đang gõ bị coi là đã lưu.
  await modal.getByLabel('Ghi chú chung').fill('Hẹn được rồi')
  await expect(modal.getByText('Đã tự lưu, bạn sửa lần cuối')).toBeVisible()
  // Nhắn xong đơn tải lại, phiếu đang gõ vẫn còn.
  const reloaded = board.waitForResponse((response) => response.request().method() === 'GET' && /\/applications\/[^/]+$/.test(response.url()))
  const chat = context.waitForEvent('page')
  await modal.getByRole('link', { name: /^Nhắn Zalo/ }).click()
  await (await chat).close()
  await reloaded
  await expect(modal.getByLabel('Ghi chú chung')).toHaveValue('Hẹn được rồi')
  await expect(sheet.getByLabel('Một dòng nhận xét')).toHaveValue('Nói chuyện vui')

  // Máy chủ lưu xong mà trả lời bị rớt: gõ tiếp vẫn lưu được, không báo nhầm có người khác sửa.
  const note = modal.getByLabel('Ghi chú chung')
  await board.route('**/review', async (route) => {
    await route.fetch()
    await route.abort()
  }, { times: 1 })
  await note.fill('Hẹn được rồi nhé')
  await expect(modal.getByRole('button', { name: 'Lưu lại' })).toBeVisible()
  await note.fill('Hẹn được rồi nha')
  await expect(modal.getByText('Đã tự lưu, bạn sửa lần cuối')).toBeVisible()

  // Bạn khác sửa ghi chú cùng lúc: dùng bản mới thì phiếu đang gõ vẫn còn.
  const path = `/admin/recruitment/${new URL(board.url()).pathname.split('/').slice(3).join('/')}`
  const { updatedAt } = await call<{ updatedAt: string }>(board, 'GET', path)
  await call(board, 'PATCH', `${path}/review`, { internalNote: 'Bản của bạn khác', updatedAt })
  await note.fill('Bản của mình')
  await modal.getByRole('button', { name: 'Dùng bản mới' }).click()
  await expect(note).toHaveValue('Bản của bạn khác')
  await expect(sheet.getByLabel('Một dòng nhận xét')).toHaveValue('Nói chuyện vui')
  await board.keyboard.press('Escape')
  await board.getByRole('alertdialog', { name: 'Bạn chưa lưu phần này' }).getByRole('button', { name: 'Viết tiếp' }).click()
  await sheet.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(sheet.getByText(/Bạn chọn một mức/)).toBeVisible()
  await sheet.getByText('Nên nhận').click()
  await sheet.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(modal.getByRole('region', { name: 'Phiếu phỏng vấn' })).toContainText('Nói chuyện vui')
  await expect(modal.getByRole('button', { name: 'Đổi giờ hẹn' })).toHaveCount(0)
  await board.keyboard.press('Escape')

  await board.setViewportSize({ width: 390, height: 780 })
  await expect(board.getByRole('heading', { name: /có 2 bạn$/ })).toBeVisible()
  await noOverflow(board)
  await board.getByRole('link', { name: /^Mở đơn của/ }).click()
  await board.getByRole('button', { name: 'Ghi phiếu' }).click()
  const form = board.getByRole('dialog', { name: 'Phiếu của bạn' })
  await form.getByText('Phân vân').click()
  await form.getByRole('button', { name: 'Lưu phiếu' }).click()
  await expect(form).toHaveCount(0)
  await expect(board.getByRole('region', { name: 'Phiếu phỏng vấn' })).toContainText('Phân vân')
  await noOverflow(board)
  await board.setViewportSize({ width: 1280, height: 720 })
})

test('sửa mốc của bản nháp rồi đổi thứ tự câu hỏi thì tự lưu được', async () => {
  const { departments } = await call<{ departments: { id: string }[] }>(board, 'GET', '/public/about')
  const draft = await call<{ id: string }>(board, 'POST', '/admin/recruitment', {
    title: `Đợt nháp ${tag}`,
    opensAt: new Date(Date.now() + HOUR).toISOString(),
    closesAt: new Date(Date.now() + 48 * HOUR).toISOString(),
    departmentIds: [departments[0]!.id],
    questions: ['Câu một', 'Câu hai'].map((label, index) => ({ id: `cau-${index}`, type: 'short_text', label })),
  })
  // Mạng chậm: câu hỏi chỉ hiện khi bản vừa lưu đã về, nếu không lần dời đầu tiên bị mất hoặc báo nhầm có người khác sửa.
  const path = `**/api/admin/recruitment/${draft.id}`
  await board.route(path, async (route) => {
    if (route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await board.goto(`/admin/recruitment?edit=${draft.id}`)
  const dialog = board.getByRole('dialog', { name: 'Mở đợt tuyển mới' })
  await dialog.getByLabel('Dự kiến nhận').fill('12')
  await dialog.getByRole('button', { name: 'Tiếp: câu hỏi' }).click()
  await expect(dialog.getByText('Đơn: 2 câu chung')).toBeVisible()
  const saved = board.waitForResponse((response) => response.url().endsWith(`/${draft.id}/questions-draft`))
  await dialog.getByRole('button', { name: /^Dời câu 1,/ }).press('ArrowDown')
  expect((await saved).status()).toBe(200)
  await expect(dialog.getByRole('listitem').first()).toContainText('Câu hai')
  await board.unroute(path)
})
