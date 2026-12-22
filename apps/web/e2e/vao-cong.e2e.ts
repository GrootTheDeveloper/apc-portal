import { readFileSync } from 'node:fs'

import { expect, type Page, test } from '@playwright/test'

import { enterTwoFactorCode, generateTotpCode, loginAsAdmin, loginAsUser, SEED_PASSWORD } from './helpers.js'

// Đăng nhập, đặt mật khẩu lần đầu, xác minh 2 bước: bấm thật như người dùng.

const email = (page: Page) => page.getByLabel('Email', { exact: true })
const password = (page: Page) => page.getByLabel('Mật khẩu', { exact: true })
const submit = (page: Page) => page.locator('main').getByRole('button', { name: 'Đăng nhập' })

/** Dán như người dùng bấm Ctrl+V: đi qua đúng sự kiện nhập của trình duyệt. */
async function paste(page: Page, text: string) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(`navigator.clipboard.writeText(${JSON.stringify(text)})`)
  await page.keyboard.press('ControlOrMeta+V')
}

const confirmCode = (page: Page) => page.getByRole('button', { name: 'Xác nhận', exact: true })
const NEW_PASSWORD = 'con mèo thích ngủ trưa'

/** Người dùng của phiên này sau khi đã qua hết các bước, để trả lời giả cho API. */
async function verifiedMe(page: Page) {
  const me = (await (await page.request.get('/api/auth/me')).json()) as object
  return { ...me, twoFactor: null, twoFactorEnabled: true, twoFactorVerified: true }
}

test('đăng nhập: báo lỗi đúng ô, hiện/ẩn mật khẩu, sang trang quên mật khẩu', async ({ page }) => {
  await page.goto('/login')
  await submit(page).click()
  await expect(page.getByText('Bạn nhập email nhé.')).toBeVisible()
  await expect(email(page)).toBeFocused()

  await email(page).fill(`khong-co-${Date.now()}@example.com`)
  await password(page).fill('sai mat khau roi nhe')
  await page.getByRole('button', { name: 'Hiện mật khẩu' }).click()
  await expect(password(page)).toHaveAttribute('type', 'text')
  await page.keyboard.press('Enter') // đang đứng ở nút Hiện: chỉ ẩn lại, không gửi form
  await expect(password(page)).toHaveAttribute('type', 'password')
  await password(page).press('Enter')
  await expect(page.getByText('Email hoặc mật khẩu chưa khớp')).toBeVisible()
  await expect(password(page)).toBeFocused()
  await expect(password(page)).toHaveValue('sai mat khau roi nhe')

  // Lỗi được đọc lên cả khi con trỏ đã nằm sẵn ở ô sai.
  await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu chưa khớp')

  await page.route('**/api/auth/login', (route) => route.abort())
  await submit(page).click()
  await expect(page.getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await expect(submit(page)).toBeEnabled()
  await page.unroute('**/api/auth/login')

  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click()
  await expect(page.getByRole('heading', { name: 'Bạn quên mật khẩu?' })).toBeVisible()
  await expect(page.locator('main').getByRole('link', { name: /Nhắn fanpage/ })).toHaveAttribute('href', /^https:\/\//)
  await page.getByRole('link', { name: 'Về trang đăng nhập' }).click()
  await expect(submit(page)).toBeVisible()
})

test('đăng nhập bằng bàn phím: Tab từ email vào thẳng mật khẩu; quên mật khẩu rồi quay lại vẫn nhớ trang định vào', async ({ page }) => {
  await page.goto('/portal/events')
  await email(page).focus()
  await page.keyboard.type('member.a@example.com')
  await page.keyboard.press('Tab')
  await expect(password(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Hiện mật khẩu' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Quên mật khẩu?' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('link', { name: 'Về trang đăng nhập' }).click()
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fportal%2Fevents$/)

  await email(page).fill('member.a@example.com')
  await page.keyboard.press('Tab')
  await page.keyboard.type(SEED_PASSWORD)
  // Bấm hai lần thì cũng chỉ gửi một lượt.
  let sent = 0
  page.on('request', (request) => request.url().endsWith('/api/auth/login') && sent++)
  await submit(page).dblclick()
  await expect(page).toHaveURL(/\/portal\/events$/)
  expect(sent).toBe(1)
})

test('thành viên cũ được cấp mật khẩu tạm: lời chào khác người mới', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  const me = (await (await page.request.get('/api/auth/me')).json()) as object
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { ...me, status: 'ACTIVE', mustChangePassword: true } }))
  await page.goto('/portal/events')
  await expect(page).toHaveURL(/\/account\/activate$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Chào .+, bạn đặt mật khẩu mới nhé!$/)
  await expect(page.getByText('mừng bạn đến với CLB')).toHaveCount(0)
})

test('mật khẩu tạm quá hạn: nói rõ và chỉ cách xin mật khẩu mới', async ({ page }) => {
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({ status: 401, json: { error: 'temporary_password_expired', message: 'Mật khẩu tạm này đã quá 72 giờ nên hết hạn rồi.' } }),
  )
  await page.goto('/login')
  await email(page).fill('han.le@example.com')
  await password(page).fill('mat-khau-tam-cu')
  await submit(page).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Mật khẩu tạm này đã quá 72 giờ nên hết hạn rồi')
  await expect(alert.getByRole('link', { name: /Nhắn fanpage/ })).toBeVisible()
})

test('người mới đặt mật khẩu một lần rồi vào thẳng Bảng tin', async ({ page, browser, baseURL }) => {
  const board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board)
  const username = `e2e.${Date.now().toString(36)}`
  const created = await board.request.post('/api/admin/accounts', {
    data: { username, email: `${username}@example.com`, fullName: 'Lê Ngọc Hân' },
    headers: { origin: new URL(baseURL!).origin },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const { temporaryPassword } = (await created.json()) as { temporaryPassword: string }
  await board.context().close()

  await page.goto('/login')
  await email(page).fill(`${username}@example.com`)
  await password(page).fill(temporaryPassword)
  await submit(page).click()
  await expect(page.getByRole('heading', { name: 'Chào Hân, mừng bạn đến với CLB!' })).toBeVisible()
  await expect(page.getByText(`${username}@example.com`)).toBeVisible()

  const field = page.getByLabel('Đặt mật khẩu', { exact: true })
  await field.fill('ngắn quá')
  await expect(page.getByText('Được 8 ký tự, bạn thêm 7 ký tự nữa nhé')).toBeVisible()
  await page.getByRole('button', { name: 'Lưu và vào Portal' }).click()
  await expect(page.getByText('Mật khẩu cần ít nhất 15 ký tự')).toBeVisible()
  await field.fill(NEW_PASSWORD)
  await expect(page.getByText('Đủ dài rồi, 22 ký tự')).toBeVisible()

  // Để trang mở quá 72 giờ rồi mới bấm Lưu.
  await page.route('**/api/auth/activate', (route) =>
    route.fulfill({ status: 403, json: { error: 'temporary_password_expired', message: 'Mật khẩu tạm này đã quá 72 giờ nên hết hạn rồi.' } }),
  )
  await page.getByRole('button', { name: 'Lưu và vào Portal' }).click()
  await expect(page.getByRole('alert').getByRole('link', { name: /Nhắn fanpage/ })).toBeVisible()
  await page.unroute('**/api/auth/activate')

  // Mất mạng thì chưa đăng xuất được: ở lại trang và báo.
  await page.route('**/api/auth/logout', (route) => route.abort())
  await page.locator('main').getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page.getByText('Chưa đăng xuất được, bạn thử lại nhé.')).toBeVisible()
  await expect(page).toHaveURL(/\/account\/activate$/)

  await page.getByRole('button', { name: 'Lưu và vào Portal' }).click()
  await expect(page).toHaveURL(/\/portal\/feed$/)
})

test('xác minh 2 bước: bốn bước, dán mã 6 số, tải và chép mã dự phòng', async ({ page }) => {
  await loginAsUser(page, 'board.pending')
  await expect(page.getByRole('heading', { name: 'Thêm một lớp bảo vệ cho tài khoản Ban Chủ nhiệm' })).toBeVisible()
  await page.getByLabel('Mật khẩu của bạn').fill(SEED_PASSWORD)
  await page.getByRole('button', { name: 'Đã cài xong, tiếp tục' }).click()

  await expect(page.getByRole('heading', { name: 'Quét mã QR trên màn hình' })).toBeFocused()
  await expect(page.getByRole('img', { name: /Mã QR/ })).toBeVisible()
  await page.getByRole('button', { name: 'Quét xong, tiếp tục' }).click()

  // Trả lời giả để tài khoản mẫu không đổi: chạy lại lần nữa vẫn ở bước thiết lập.
  const codes = Array.from({ length: 10 }, (_, index) => `k4q${index}-zt2m`)
  let sent: unknown
  const me = await verifiedMe(page)
  await page.route('**/api/auth/two-factor/confirm', (route) => {
    sent = route.request().postDataJSON()
    return route.fulfill({ json: { recoveryCodes: codes, me } })
  })
  const code = page.getByLabel('Mã 6 số')
  await expect(code).toBeFocused()
  await paste(page, '123456')
  await expect(code).toHaveValue('123456')
  // Mã vừa đổi: dán mã mới thì thay hẳn mã cũ. Bấm vào ô đầu, phím xóa vẫn xóa số cuối.
  await paste(page, ' 482 917 ')
  await expect(code).toHaveValue('482917')
  await code.click({ position: { x: 5, y: 20 } })
  await page.keyboard.press('Backspace')
  await expect(code).toHaveValue('48291')
  await page.keyboard.type('7')
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Lưu mã dự phòng' })).toBeVisible()
  expect(sent).toEqual({ code: '482917' })
  await expect(page.getByText('K4Q9-ZT2M')).toBeVisible()
  const finish = page.getByRole('button', { name: 'Hoàn tất, vào Portal' })
  await expect(finish).toBeDisabled()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Tải về' }).click()
  const text = readFileSync(await (await download).path(), 'utf8')
  for (const item of codes) expect(text).toContain(item.toUpperCase())
  await page.getByRole('button', { name: 'Chép tất cả' }).click()
  await expect(page.getByText('Đã chép cả 10 mã')).toBeVisible()
  expect((await page.evaluate<string>('navigator.clipboard.readText()')).split(/\r?\n/)).toHaveLength(10)

  // Chưa đánh dấu đã cất mà rời trang thì được hỏi lại, vì mã không xem lại được.
  await page.getByRole('banner').getByRole('link', { name: 'Vào Portal' }).click()
  await page.getByRole('alertdialog', { name: 'Bạn đã cất mã dự phòng chưa?' }).getByRole('button', { name: 'Ở lại lưu mã' }).click()
  await expect(page.getByText('K4Q9-ZT2M')).toBeVisible()
  await page.getByLabel('Mình đã lưu mã ở chỗ an toàn').check()
  await finish.click()
  await expect(page).toHaveURL(/\/portal\/feed$/)
})

test('đã bật xong mà câu trả lời bị mất trên đường: gửi lại thì được đưa sang tạo bộ mã dự phòng', async ({ page }) => {
  await loginAsUser(page, 'board.pending')
  await page.getByLabel('Mật khẩu của bạn').fill(SEED_PASSWORD)
  await page.getByRole('button', { name: 'Đã cài xong, tiếp tục' }).click()
  await page.getByRole('button', { name: 'Quét xong, tiếp tục' }).click()
  const me = await verifiedMe(page)
  const code = page.getByLabel('Mã 6 số')

  await page.route('**/api/auth/two-factor/confirm', (route) => route.abort())
  await code.fill('482917')
  await confirmCode(page).click()
  await expect(page.getByRole('alert')).toContainText('Không kết nối được máy chủ')

  await page.route('**/api/auth/two-factor/confirm', (route) => route.fulfill({ status: 409, json: { error: 'conflict', message: 'Tài khoản này đã bật xác minh 2 bước rồi.' } }))
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: me }))
  await code.fill('482917')
  await confirmCode(page).click()
  await expect(page).toHaveURL(/\/account\/recovery-codes$/)
  await expect(page.getByText('Bạn đã bật xong xác minh 2 bước rồi, chỉ còn thiếu mã dự phòng.', { exact: false })).toBeVisible()
  await expect(page.getByLabel('Mật khẩu của bạn')).toBeVisible()
})

test('bật 2 bước thật, vào lại bằng mã dự phòng rồi tạo bộ mới; lần nào cũng về đúng trang định vào', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const headers = { origin: new URL(baseURL!).origin }
  const board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board)
  const address = `e2e.2b.${Date.now().toString(36)}@example.com`
  const created = await board.request.post('/api/admin/accounts', { data: { username: address.split('@')[0], email: address, fullName: 'Trần Gia Bảo' }, headers })
  expect(created.ok(), await created.text()).toBe(true)
  const { user, temporaryPassword } = (await created.json()) as { user: { id: string }; temporaryPassword: string }
  expect((await page.request.post('/api/auth/login', { data: { username: address, password: temporaryPassword }, headers })).ok()).toBe(true)
  expect((await page.request.post('/api/auth/activate', { data: { newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }, headers })).ok()).toBe(true)
  const granted = await board.request.post(`/api/admin/accounts/${user.id}/roles`, { data: { role: 'BOARD', reason: 'Thử xác minh 2 bước' }, headers })
  expect(granted.ok(), await granted.text()).toBe(true)
  const { id: roleId } = (await granted.json()) as { id: string }

  const login = async (target: string) => {
    await page.context().clearCookies()
    await page.goto(target)
    await email(page).fill(address)
    await password(page).fill(NEW_PASSWORD)
    await submit(page).click()
  }
  const finish = async () => {
    await page.getByLabel('Mình đã lưu mã ở chỗ an toàn').check()
    await page.getByRole('button', { name: 'Hoàn tất, vào Portal' }).click()
  }

  await login('/admin/events?q=e2e')
  await page.getByLabel('Mật khẩu của bạn').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Đã cài xong, tiếp tục' }).click()
  const key = (await page.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/).innerText()).replaceAll(' ', '')
  await page.getByRole('button', { name: 'Quét xong, tiếp tục' }).click()
  await page.getByLabel('Mã 6 số').fill(generateTotpCode(key))
  await confirmCode(page).click()
  await expect(page.getByRole('heading', { name: 'Lưu mã dự phòng' })).toBeFocused()
  const recovery = await page.locator('main li').first().innerText()
  await finish()
  await expect(page).toHaveURL(/\/admin\/events\?q=e2e$/)

  await login('/admin/events?q=lan-hai')
  await page.getByRole('button', { name: 'Không có điện thoại? Dùng mã dự phòng' }).click()
  await expect(page.getByText('Bạn mất cả mã dự phòng?')).toBeVisible()
  await page.getByLabel('Mã dự phòng').fill(recovery)
  await confirmCode(page).click()
  await expect(page.getByRole('heading', { name: 'Tạo mã dự phòng mới' })).toBeVisible()
  await page.getByLabel('Mật khẩu của bạn').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Tạo mã mới' }).click()
  await expect(page.getByRole('heading', { name: 'Lưu mã dự phòng' })).toBeVisible()
  await expect(page.getByText(recovery)).toHaveCount(0)
  await finish()
  await expect(page).toHaveURL(/\/admin\/events\?q=lan-hai$/)

  await board.request.post(`/api/admin/accounts/${user.id}/roles/${roleId}/revoke`, { data: { reason: 'Thử xong' }, headers })
  await board.context().close()
})

test('nhập mã khi đăng nhập: mã sai báo rõ, đổi sang mã dự phòng được, xong thì về đúng trang định vào', async ({ page }) => {
  await page.goto('/admin/audit-logs')
  await email(page).fill('techadmin@example.com')
  await password(page).fill(SEED_PASSWORD)
  await submit(page).click()

  const code = page.getByLabel('Mã 6 số')
  await expect(code).toBeFocused()
  await code.fill('000000')
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(page.getByText('Mã chưa đúng hoặc đã đổi')).toBeVisible()
  await expect(code).toHaveValue('') // nhập lại được ngay, không phải xóa

  await page.getByRole('button', { name: 'Không có điện thoại? Dùng mã dự phòng' }).click()
  await page.getByLabel('Mã dự phòng').fill('AAAA-AAAA')
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(page.getByText('Mã dự phòng chưa đúng hoặc đã dùng rồi')).toBeVisible()

  // Đang chờ nhập mã mà mở một link khác: nhập xong thì về link đó.
  await page.goto('/admin/system?tab=jobs')
  await expect(page).toHaveURL(/\/account\/two-factor$/)
  await enterTwoFactorCode(page)
  await expect(page).toHaveURL(/\/admin\/system\?tab=jobs$/)
})
