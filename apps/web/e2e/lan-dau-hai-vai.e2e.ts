import { type APIResponse, expect, type Page, test } from '@playwright/test'

import { generateTotpCode, loginAsAdmin } from './helpers.js'

// Lần đăng nhập đầu của người giữ cả Ban Chủ nhiệm lẫn quyền kỹ thuật, cả hai vai còn chờ bật 2 bước.

const tag = Date.now().toString(36)
const email = `haivai.${tag}@example.com`
const PASSWORD = 'con mèo thích ngủ trưa'

let board: Page
let origin: string
let id: string
let temporaryPassword: string

async function call<T = { id: string }>(page: Page, path: string, data?: unknown): Promise<T> {
  const response: APIResponse = await page.request.fetch(`/api${path}`, { method: data ? 'POST' : 'GET', data, headers: { origin } })
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true)
  return (response.status() === 204 ? undefined : await response.json()) as T
}

const version = async () => (await call<{ updatedAt: string }>(board, `/admin/accounts/${id}`)).updatedAt

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  const open = async () => (await browser.newContext({ baseURL })).newPage()
  board = await open()
  await loginAsAdmin(board, 'board')

  // Vai chỉ giao được cho bạn đã đăng nhập: cho tài khoản đăng nhập một lần, giao đủ hai vai rồi cấp lại mật khẩu tạm.
  const created = await call<{ user: { id: string }; temporaryPassword: string }>(board, '/admin/accounts', { email, fullName: `Đỗ Hai Vai ${tag}` })
  id = created.user.id
  const self = await open()
  await call(self, '/auth/login', { username: email, password: created.temporaryPassword })
  await call(self, '/auth/activate', { newPassword: `${PASSWORD} cũ`, confirmPassword: `${PASSWORD} cũ` })
  await self.context().close()

  const { termEndsAt } = await call<{ termEndsAt: string }>(board, '/admin/access-control/roles')
  await call(board, `/admin/accounts/${id}/roles`, { role: 'BOARD', reason: 'Bạn chạy web', expiresAt: termEndsAt })
  const decision = await call(board, `/admin/accounts/${id}/roles`, { role: 'TECH_ADMIN', reason: 'Bạn chạy web', expiresAt: termEndsAt })
  const tech = await open()
  await loginAsAdmin(tech, 'techadmin')
  await call(tech, `/admin/access-control/${decision.id}/execute`, {})
  await tech.context().close()
  temporaryPassword = (await call<{ temporaryPassword: string }>(board, `/admin/accounts/${id}/reset-password`, { updatedAt: await version() })).temporaryPassword
})

test.afterAll(async () => {
  if (id) await call(board, `/admin/accounts/${id}/deactivate`, { reason: 'Dọn sau bài thử', updatedAt: await version() })
  await board.context().close()
})

test('mật khẩu tạm, mật khẩu riêng, 2 bước, mã dự phòng rồi vào khu quản trị với đủ hai vai', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(temporaryPassword)
  await page.locator('main').getByRole('button', { name: 'Đăng nhập' }).click()
  await page.getByLabel('Đặt mật khẩu').fill(PASSWORD)
  await page.getByRole('button', { name: 'Lưu và vào Portal' }).click()

  await page.getByLabel('Mật khẩu của bạn').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đã cài xong, tiếp tục' }).click()
  const key = (await page.locator('p.break-words.font-code').innerText()).replace(/\s/g, '')
  await page.getByRole('button', { name: 'Quét xong, tiếp tục' }).click()
  await page.getByLabel('Mã 6 số').fill(generateTotpCode(key))
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await page.getByLabel('Mình đã lưu mã ở chỗ an toàn').check()
  await page.getByRole('button', { name: 'Hoàn tất, vào Portal' }).click()
  await page.waitForURL(/\/portal/)

  const me = await call<{ roles: { role: string }[] }>(page, '/auth/me')
  expect(me.roles.map((grant) => grant.role)).toEqual(expect.arrayContaining(['BOARD', 'TECH_ADMIN']))
  // Vai Ban Chủ nhiệm đọc được tài liệu dù đang kiêm quyền kỹ thuật.
  await call(page, '/admin/documents')

  for (const [path, control] of [
    ['/admin/documents', 'Tải tài liệu lên'],
    ['/admin/access-control', 'Xem bảng quyền'],
    ['/admin/system', 'Kiểm tra lại'],
    ['/admin/audit-logs', 'Mọi hoạt động'],
    ['/admin/accounts', 'Tất cả'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole('button', { name: control }).or(page.getByRole('link', { name: control })).first(), path).toBeVisible()
  }
  await page.goto('/portal/announcements')
  await expect(page.getByRole('heading', { name: 'Thông báo nội bộ' })).toBeVisible()

  // Chỉ còn mình giữ quyền kỹ thuật thì gửi yêu cầu sẽ không ai duyệt được: hộp nói trước và khóa nút.
  await page.route('**/api/admin/access-control/roles', async (route) => {
    const response = await route.fetch()
    const json = (await response.json()) as { holders: { role: string; userId: string }[] }
    json.holders = json.holders.filter((holder) => holder.role !== 'TECH_ADMIN' || holder.userId === id)
    await route.fulfill({ response, json })
  })
  await page.goto('/admin/access-control?grant=TECH_ADMIN')
  const grant = page.getByRole('dialog', { name: 'Giao quyền kỹ thuật' })
  await expect(grant.getByText('Hiện chỉ mình bạn giữ quyền kỹ thuật')).toBeVisible()
  await expect(grant.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()
})
