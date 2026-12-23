import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, noOverflow } from './helpers.js'

// Hỗ trợ tài khoản và giao vai, đi từng bước như người dùng thật. Chạy lần lượt vì dùng chung hai phiên quản trị.
test.describe.configure({ mode: 'serial' })

const tag = Date.now().toString(36)
let board: Page
let tech: Page
let origin: string

const post = async <T>(page: Page, url: string, data: object) => {
  const response = await page.request.post(`/api${url}`, { data, headers: { origin } })
  expect(response.ok(), await response.text()).toBe(true)
  return (response.status() === 204 ? undefined : await response.json()) as T
}

/** Tạo một tài khoản mới; `active` thì đăng nhập và đặt mật khẩu luôn để nhận vai được. */
async function createAccount(name: string, { active = false } = {}) {
  const username = `${name}.${tag}`
  const fullName = `Lê ${tag} ${name}`
  const { user, temporaryPassword } = await post<{ user: { id: string }; temporaryPassword: string }>(board, '/admin/accounts', {
    username,
    email: `${username}@example.com`,
    fullName,
  })
  if (active) {
    const own = await (await board.context().browser()!.newContext({ baseURL: origin })).newPage()
    await post(own, '/auth/login', { username, password: temporaryPassword })
    await post(own, '/auth/activate', { newPassword: 'con mèo thích ngủ trưa', confirmPassword: 'con mèo thích ngủ trưa' })
    await own.context().close()
  }
  return { id: user.id, fullName, email: `${username}@example.com` }
}

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(240_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
  tech = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(tech, 'techadmin')
})
test.afterAll(async () => {
  await board.context().close()
  await tech.context().close()
})

test('cấp lại mật khẩu ngay trong dòng, mật khẩu chỉ hiện một lần', async () => {
  const account = await createAccount('han')
  await board.goto('/admin/accounts')
  await board.getByRole('searchbox', { name: 'Tên hoặc email' }).fill(account.email)
  await expect(board.getByRole('row')).toHaveCount(2)
  // Email đang tìm không nằm trên địa chỉ trang.
  expect(board.url()).not.toContain('example.com')

  await board.getByRole('button', { name: `Cấp lại mật khẩu của ${account.fullName}` }).click()
  await board.getByRole('dialog', { name: /Bạn muốn cấp lại mật khẩu cho/ }).getByRole('button', { name: 'Cấp lại cho 1 bạn' }).click()
  const box = board.getByRole('dialog', { name: /Mật khẩu tạm của/ })
  await expect(box.locator('code')).toHaveText(/^\w{5}(-\w{5}){3}$/)
  await box.getByRole('button', { name: 'Đã xong' }).click()
  await board.getByRole('alertdialog', { name: 'Bạn chưa nhắn mật khẩu tạm' }).getByRole('button', { name: 'Đóng luôn' }).click()
  await expect(box).toHaveCount(0)
})

test('khóa rồi mở khóa: phải ghi lý do, hộp nói ai khóa và vì sao', async () => {
  const account = await createAccount('dat', { active: true })
  await board.goto(`/admin/accounts/${account.id}`)
  const box = board.getByRole('dialog', { name: `Tài khoản của ${account.fullName}` })
  await expect(box.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled() // chưa bật 2 bước
  await box.getByRole('button', { name: 'Khóa', exact: true }).click()

  const ask = board.getByRole('alertdialog', { name: /Bạn muốn khóa tài khoản/ })
  await expect(ask.getByRole('button', { name: 'Khóa 1 tài khoản' })).toBeDisabled()
  await ask.getByLabel('Lý do').fill('Bạn ấy báo mất máy và nhờ khóa tạm')
  await ask.getByRole('button', { name: 'Khóa 1 tài khoản' }).click()
  await expect(box.getByText(/Bạn ấy báo mất máy và nhờ khóa tạm\. .+ đã khóa hôm nay \d{2}:\d{2}/)).toBeVisible()

  await box.getByRole('button', { name: 'Mở khóa' }).click()
  await board.getByRole('dialog', { name: /Bạn muốn mở khóa/ }).getByRole('button', { name: 'Mở khóa cho 1 bạn' }).click()
  await expect(box.getByText('Lý do khóa')).toHaveCount(0)
  await expect(box.getByText('Đang dùng')).toBeVisible()
})

test('giao vai Trưởng ban thay người đang giữ, rồi gỡ ngay tại chỗ', async () => {
  const [first, second] = [await createAccount('minh', { active: true }), await createAccount('ngoc', { active: true })]
  const { id: departmentId } = await post<{ id: string }>(board, '/admin/organization/departments', { name: `Ban thử ${tag}` })
  await post(board, `/admin/accounts/${first.id}/roles`, { role: 'DEPARTMENT_MANAGER', departmentId, reason: 'Trưởng ban đầu tiên' })

  await board.goto('/admin/access-control')
  await board.getByRole('button', { name: 'Giao vai Trưởng ban' }).click()
  const grant = board.getByRole('dialog', { name: 'Giao vai Trưởng ban' })
  await grant.getByRole('button', { name: 'Giao vai' }).click()
  await expect(grant.getByRole('alert')).toHaveText('Còn 2 ô cần sửa')
  await grant.getByText(`thử ${tag}`).click()
  await expect(grant.getByText(/đang giữ vai này\. Khi việc giao vai hoàn tất/)).toBeVisible()
  await grant.getByLabel('Giao cho ai').selectOption(second.id)
  await grant.getByRole('button', { name: 'Giao vai' }).click()
  await expect(grant).toHaveCount(0)

  const chip = (id: string) => board.locator(`a[href="/admin/access-control/${id}"]`)
  await expect(chip(second.id)).toBeVisible()
  await expect(chip(first.id)).toHaveCount(0)

  await chip(second.id).click()
  const box = board.getByRole('dialog', { name: 'Sửa vai' })
  await box.getByRole('button', { name: 'Gỡ vai' }).click()
  await expect(box.getByText(/sẽ tạm thời chưa có trưởng ban/)).toBeVisible()
  await box.getByLabel('Lý do').fill('Bận đi thực tập')
  await box.getByRole('button', { name: 'Gỡ vai' }).click()
  await expect(box.getByText('Bạn này chỉ có vai Thành viên.')).toBeVisible()
  // Chưa giữ vai nào thì từ đây giao được luôn, hộp chọn sẵn đúng bạn đó.
  await box.getByRole('link', { name: 'Giao vai Trưởng ban' }).click()
  await expect(grant.getByLabel('Giao cho ai')).toHaveValue(second.id)
  await grant.getByRole('button', { name: 'Đóng' }).first().click()
  await expect(chip(second.id)).toHaveCount(0)
})

test('quyền kỹ thuật cần hai người: Ban Chủ nhiệm gửi, người giữ quyền kỹ thuật duyệt', async () => {
  const account = await createAccount('nam', { active: true })
  await board.goto('/admin/access-control?grant=TECH_ADMIN')
  const grant = board.getByRole('dialog', { name: 'Giao quyền kỹ thuật' })
  await grant.getByLabel('Giao cho ai').selectOption(account.id)
  await expect(grant.getByText(/chưa bật xác minh 2 bước/)).toBeVisible()
  await grant.getByRole('button', { name: 'Gửi duyệt' }).click()
  const strip = board.locator('section').filter({ hasText: account.fullName })
  await expect(strip.getByRole('heading', { name: 'Đang chờ người thứ hai duyệt' })).toBeVisible()

  await tech.goto('/admin/access-control')
  await tech.locator('section').filter({ hasText: account.fullName }).getByRole('button', { name: 'Xem và duyệt' }).click()
  const review = tech.getByRole('dialog', { name: 'Chờ bạn duyệt' })
  await expect(review.getByText('nam sẽ không đọc được đơn tuyển')).toBeVisible()
  await review.getByRole('button', { name: 'Duyệt' }).click()
  await expect(review).toHaveCount(0)
  await expect(tech.locator(`a[href="/admin/access-control/${account.id}"]`)).toContainText('chờ bật 2 bước')

  // Dọn: vai còn chờ, ngừng tài khoản để không tính vào số người giữ quyền kỹ thuật.
  const detail = await (await board.request.get(`/api/admin/accounts/${account.id}`)).json()
  await post(board, `/admin/accounts/${account.id}/deactivate`, { reason: 'Dọn dữ liệu test', updatedAt: detail.updatedAt })
})

test('gửi thư mời cho bạn chưa vào lần nào: bỏ dấu người chưa muốn gửi, thư chỉ tới người còn dấu', async () => {
  const [first, second] = [await createAccount('moi-mot'), await createAccount('moi-hai')]
  const about = (await (await board.request.get('/api/public/about')).json()) as object
  await board.route('**/api/public/about', (route) => route.fulfill({ json: { ...about, canSendEmail: true } }))
  let ids: string[] = []
  await board.route('**/api/admin/accounts/invitations', (route) => {
    ids = (route.request().postDataJSON() as { ids: string[] }).ids
    return route.fulfill({ json: { sent: ids.length } })
  })
  await board.goto('/admin/accounts')
  await board.getByRole('button', { name: 'Gửi thư mời' }).click()
  const box = board.getByRole('dialog', { name: 'Gửi thư mời vào Portal' })
  await expect(box.getByRole('checkbox', { name: first.fullName })).toBeChecked()
  await box.getByRole('checkbox', { name: second.fullName }).uncheck()
  await box.getByRole('button', { name: /^Gửi cho \d+ bạn$/ }).click()
  await expect(box).toHaveCount(0)
  expect(ids).toContain(first.id)
  expect(ids).not.toContain(second.id)
  await board.unroute('**/api/public/about')
  await board.unroute('**/api/admin/accounts/invitations')
})

test('điện thoại: danh sách và bảng quyền không tràn ngang, bảng quyền xem từng vai', async () => {
  await board.setViewportSize({ width: 390, height: 844 })
  await board.goto('/admin/accounts')
  await expect(board.getByRole('link', { name: /User/ }).first()).toBeVisible()
  await noOverflow(board)

  await board.goto('/admin/access-control')
  await board.getByRole('button', { name: 'Xem bảng quyền' }).click()
  const lock = board.getByRole('row', { name: /^Khóa tài khoản/ })
  await expect(lock.getByText('Được')).toBeVisible()
  await board.getByRole('group', { name: 'Xem quyền của vai' }).getByRole('button', { name: 'Quyền kỹ thuật' }).click()
  await expect(lock.getByText('Khi có sự cố')).toBeVisible()
  await expect(lock.getByText('Được')).toBeHidden()
  await noOverflow(board)
})
