import { readFileSync } from 'node:fs'

import { type Browser, expect, type Page, test } from '@playwright/test'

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
const PASSWORD = 'con mèo thích ngủ trưa'

/** Cờ gửi được email phụ thuộc cấu hình máy chạy, nên test nào đụng trang Quên mật khẩu thì tự đặt. */
async function setCanSendEmail(page: Page, canSendEmail: boolean) {
  const about = (await (await page.request.get('/api/public/about')).json()) as object
  await page.route('**/api/public/about', (route) => route.fulfill({ json: { ...about, canSendEmail } }))
}

/** Người dùng của phiên này sau khi đã qua hết các bước, để trả lời giả cho API. */
async function verifiedMe(page: Page) {
  const me = (await (await page.request.get('/api/auth/me')).json()) as object
  return { ...me, twoFactor: null, twoFactorEnabled: true, twoFactorVerified: true }
}

/** Ban Chủ nhiệm mẫu gọi API để chuẩn bị tài khoản riêng cho test, không đụng tài khoản mẫu. */
async function openBoard(browser: Browser, baseURL: string) {
  const page = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(page)
  async function call<T>(method: 'GET' | 'POST', path: string, data?: object): Promise<T> {
    const response = await page.request.fetch(`/api${path}`, { method, data, headers: { origin: new URL(baseURL).origin } })
    expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
    return (await response.json()) as T
  }
  async function createAccount() {
    const username = `e2e.${Date.now().toString(36)}`
    const { user, temporaryPassword } = await call<{ user: { id: string }; temporaryPassword: string }>('POST', '/admin/accounts', {
      username,
      email: `${username}@example.com`,
      fullName: 'Lê Ngọc Hân',
    })
    return { id: user.id, email: `${username}@example.com`, temporaryPassword }
  }
  return { page, call, createAccount }
}

async function signIn(page: Page, account: { email: string }, secret: string) {
  await email(page).fill(account.email)
  await password(page).fill(secret)
  await submit(page).click()
}

test('đăng nhập: báo lỗi đúng ô, hiện/ẩn mật khẩu, sang trang quên mật khẩu', async ({ page }) => {
  await setCanSendEmail(page, false)
  await page.goto('/login?returnTo=%2Fportal%2Fcard')
  await submit(page).click()
  await expect(page.getByText('Bạn nhập email nhé.')).toBeVisible()
  await expect(email(page)).toBeFocused()

  await email(page).fill(`khong-co-${Date.now()}@example.com`)
  await page.keyboard.press('Tab') // gõ email xong bấm Tab là vào ô mật khẩu, không vướng link nào
  await expect(password(page)).toBeFocused()
  await password(page).fill('sai mat khau roi nhe')
  await page.getByRole('button', { name: 'Hiện mật khẩu' }).click()
  await expect(password(page)).toHaveAttribute('type', 'text')
  await page.keyboard.press('Enter') // đang đứng ở nút Hiện: chỉ ẩn lại, không gửi form
  await expect(password(page)).toHaveAttribute('type', 'password')
  await password(page).press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: 'Email hoặc mật khẩu chưa khớp' })).toBeVisible()
  await expect(password(page)).toBeFocused()
  await expect(password(page)).toHaveValue('sai mat khau roi nhe')

  // Lỗi được đọc lên cả khi con trỏ đã nằm sẵn ở ô sai.
  await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu chưa khớp')

  await page.route('**/api/auth/login', (route) => route.abort())
  await submit(page).click()
  await expect(page.getByRole('alert')).toContainText('chưa kết nối được máy chủ')
  await expect(submit(page)).toBeEnabled()
  await page.unroute('**/api/auth/login')

  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click()
  await expect(page.getByRole('heading', { name: 'Bạn quên mật khẩu?' })).toBeVisible()
  await expect(page.locator('main').getByRole('link', { name: /Nhắn fanpage/ })).toHaveAttribute('href', /^https:\/\//)
  await page.getByRole('link', { name: 'Về trang đăng nhập' }).click()
  await expect(submit(page)).toBeVisible()
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fportal%2Fcard$/)
})

test('đăng nhập bằng bàn phím: Tab từ email vào thẳng mật khẩu; quên mật khẩu rồi quay lại vẫn nhớ trang định vào', async ({ page }) => {
  await setCanSendEmail(page, false)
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

test('quên mật khẩu bằng link: xin link, chờ gửi lại, link hết hạn thì xin link mới, đặt xong thì đăng nhập lại', async ({ page }) => {
  // Máy chạy test không gửi thư thật nên trả lời thay API; luật của API có test riêng ở passwordLink.test.ts.
  await setCanSendEmail(page, true)
  const address = 'han.le+apc@example.com'
  const asked: string[] = []
  await page.route('**/api/auth/password-link', (route) => {
    asked.push((route.request().postDataJSON() as { email: string }).email)
    return route.fulfill({ json: { message: 'ok' } })
  })
  await page.route('**/api/auth/password-link/check', (route) =>
    (route.request().postDataJSON() as { token: string }).token === 'link.con-han'
      ? route.fulfill({ status: 204 })
      : route.fulfill({ status: 409, json: { error: 'link_expired', message: 'Link này đã hết hạn.' } }),
  )
  const saved: object[] = []
  await page.route('**/api/auth/password-link/use', (route) => {
    const body = route.request().postDataJSON() as { newPassword: string }
    saved.push(body)
    return body.newPassword.length < 8
      ? route.fulfill({ status: 422, json: { error: 'validation', message: 'Có phần chưa đúng.', issues: [{ code: 'custom', path: ['newPassword'], message: 'Mật khẩu cần ít nhất 8 ký tự, bạn thêm vài chữ nữa nhé.' }] } })
      : route.fulfill({ status: 204 })
  })
  const heading = (name: string) => page.getByRole('heading', { name })

  await page.clock.install()
  await page.goto('/login')
  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click()
  const send = page.getByRole('button', { name: 'Gửi link cho mình' })
  await send.click()
  await expect(page.getByText('Bạn nhập email nhé.')).toBeVisible()
  await expect(email(page)).toBeFocused()
  await email(page).fill(address)
  await send.dblclick()

  // Vừa gửi link
  await expect(heading('Bạn kiểm tra hộp thư nhé')).toBeFocused()
  await expect(page.locator('main')).toContainText(`Nếu ${address} có trong hệ thống APC`)
  expect(asked).toEqual([address])
  await expect(page.getByRole('button', { name: /^Gửi lại sau (1:00|0:5\d)$/ })).toBeDisabled()
  await page.clock.runFor(61_000)
  await page.getByRole('button', { name: 'Gửi lại', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Gửi lại sau/ })).toBeDisabled()
  expect(asked).toHaveLength(2)
  await page.getByRole('button', { name: 'Sửa lại địa chỉ email' }).click()
  await expect(email(page)).toHaveValue(address)

  // Link đã hết hạn: mã không nằm lại trên thanh địa chỉ, xin link mới về đúng email ban đầu
  await page.goto(`/reset-password#token=link.het-han&email=${encodeURIComponent(address)}`)
  await expect(heading('Link này đã hết hạn rồi')).toBeVisible()
  await expect(page).toHaveURL(/\/reset-password$/)
  await page.getByRole('button', { name: 'Gửi link mới' }).click()
  await expect(heading('Bạn kiểm tra hộp thư nhé')).toBeVisible()
  expect(asked).toEqual([address, address, address])

  // Link còn hạn
  await page.goto(`/reset-password#token=link.con-han&email=${encodeURIComponent(address)}`)
  await expect(page).toHaveURL(/\/reset-password$/)
  // Tải lại trang thì mã không còn: chỉ đường về thư, không báo nhầm là link hết hạn.
  await page.reload()
  await expect(heading('Bạn mở lại link trong thư nhé')).toBeVisible()
  await page.goto(`/reset-password#token=link.con-han&email=${encodeURIComponent(address)}`)
  const field = page.getByLabel('Mật khẩu mới', { exact: true })
  await field.fill('ngắn')
  await field.press('Enter')
  await expect(page.getByText('Mật khẩu cần ít nhất 8 ký tự, bạn thêm vài chữ nữa nhé.')).toBeVisible()
  await expect(field).toBeFocused()
  await field.fill(PASSWORD)
  await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click()
  await expect(heading('Bạn đăng nhập lại được rồi!')).toBeVisible()
  expect(saved.at(-1)).toEqual({ token: 'link.con-han', newPassword: PASSWORD, confirmPassword: PASSWORD })
  // Link không cấp phiên: vào Bảng tin thì đăng nhập bằng mật khẩu mới.
  await page.getByRole('link', { name: 'Vào Bảng tin' }).click()
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fportal$/)
})

test('mật khẩu tạm quá hạn: nói rõ và chỉ cách xin Mật khẩu mới', async ({ page }) => {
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

test('đặt mật khẩu: người mới vào thẳng Bảng tin, người cũ được cấp lại mật khẩu tạm không bị chào như người mới', async ({ page, browser, baseURL }) => {
  const board = await openBoard(browser, baseURL!)
  const account = await board.createAccount()

  await page.goto('/login')
  // Zalo trên điện thoại chỉ chép được cả tin: dán vào ô mật khẩu là đủ, email tự điền theo.
  await password(page).focus()
  await paste(page, `Bạn đăng nhập bằng email ${account.email} và mật khẩu tạm ${account.temporaryPassword}.\nMật khẩu dùng được trong 72 giờ nhé.`)
  await expect(email(page)).toHaveValue(account.email)
  await expect(password(page)).toHaveValue(account.temporaryPassword)
  await submit(page).click()
  await expect(page.getByRole('heading', { name: 'Chào Hân, mừng bạn đến với APC Portal!' })).toBeVisible()
  await expect(page.getByText(account.email)).toBeVisible()

  const field = page.getByLabel('Đặt mật khẩu', { exact: true })
  const save = page.getByRole('button', { name: 'Lưu và vào Portal' })
  await field.fill('ngắn')
  await expect(page.getByText('Được 4 ký tự, bạn thêm 4 ký tự nữa nhé')).toBeVisible()
  await save.click()
  await expect(page.getByText('Mật khẩu cần ít nhất 8 ký tự')).toBeVisible()
  await field.fill(PASSWORD)
  await expect(page.getByText('Đủ dài rồi, 22 ký tự')).toBeVisible()

  // Để tab mở tới lúc mật khẩu tạm quá hạn mới bấm lưu.
  await page.route('**/api/auth/activate', (route) => route.fulfill({ status: 403, json: { error: 'temporary_password_expired', message: 'Mật khẩu tạm đã hết hạn.' } }))
  await save.click()
  await expect(page.getByRole('alert').getByRole('link', { name: /Nhắn fanpage/ })).toBeVisible()
  await page.unroute('**/api/auth/activate')
  await save.click()
  await expect(page).toHaveURL(/\/portal\/feed$/)

  const { updatedAt } = await board.call<{ updatedAt: string }>('GET', `/admin/accounts/${account.id}`)
  const again = await board.call<{ temporaryPassword: string }>('POST', `/admin/accounts/${account.id}/reset-password`, { reason: 'Bạn ấy quên mật khẩu', updatedAt })
  await page.context().clearCookies()
  await page.goto('/login')
  await signIn(page, account, again.temporaryPassword)
  await expect(page.getByRole('heading', { name: 'Chào Hân, bạn đặt Mật khẩu mới nhé!' })).toBeVisible()
  await board.page.context().close()
})

test('xác minh 2 bước thật: bật xong vào đúng trang định vào, hôm sau vào bằng mã dự phòng rồi tạo bộ mới', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const board = await openBoard(browser, baseURL!)
  const account = await board.createAccount()
  await page.goto('/login')
  await signIn(page, account, account.temporaryPassword)
  await page.getByLabel('Đặt mật khẩu', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Lưu và vào Portal' }).click()
  await expect(page).toHaveURL(/\/portal\/feed$/)
  const role = await board.call<{ id: string }>('POST', `/admin/accounts/${account.id}/roles`, {
    role: 'BOARD',
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    reason: 'Kiểm tra tự động',
  })

  await page.context().clearCookies()
  await page.goto('/admin/events?q=e2e')
  await signIn(page, account, PASSWORD)
  await page.getByLabel('Mật khẩu của bạn').fill(PASSWORD)
  await page.getByRole('button', { name: 'Đã cài xong, tiếp tục' }).click()
  const key = (await page.getByText(/^([A-Z2-7]{4} )+[A-Z2-7]{1,4}$/).innerText()).replace(/\s/g, '')
  await page.getByRole('button', { name: 'Quét xong, tiếp tục' }).click()
  await page.getByLabel('Mã 6 số').fill(generateTotpCode(key))
  await confirmCode(page).click()

  const codeList = page.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
  const finish = async (target: RegExp) => {
    await expect(codeList).toHaveCount(10)
    const first = await codeList.first().innerText()
    await page.getByLabel('Mình đã lưu mã ở chỗ an toàn').check()
    await page.getByRole('button', { name: 'Hoàn tất, vào Portal' }).click()
    await expect(page).toHaveURL(target)
    return first
  }
  await expect(page.getByRole('heading', { name: 'Lưu mã dự phòng' })).toBeFocused()
  const recoveryCode = await finish(/\/admin\/events\?q=e2e$/)

  await page.context().clearCookies()
  await page.goto('/portal/members')
  await signIn(page, account, PASSWORD)
  await page.getByRole('button', { name: 'Không có điện thoại? Dùng mã dự phòng' }).click()
  await page.getByLabel('Mã dự phòng').fill(recoveryCode)
  await confirmCode(page).click()
  await expect(page.getByText('nên bộ mã cũ không dùng được nữa')).toBeVisible()
  await page.getByLabel('Mật khẩu của bạn').fill(PASSWORD)
  await page.getByRole('button', { name: 'Tạo mã mới' }).click()
  expect(await finish(/\/portal\/members$/)).not.toBe(recoveryCode)

  await board.call('POST', `/admin/accounts/${account.id}/roles/${role.id}/revoke`, { reason: 'Xong kiểm tra tự động' })
  await board.page.context().close()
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
  await page.getByRole('link', { name: 'Về trang chủ' }).click()
  const leave = page.getByRole('alertdialog', { name: 'Bạn đã cất mã dự phòng chưa?' })
  await expect(leave).toContainText('Xác minh 2 bước vẫn đang bật')
  await leave.getByRole('button', { name: 'Ở lại lưu mã' }).click()
  await expect(page.getByText('K4Q9-ZT2M')).toBeVisible()
  await page.getByLabel('Mình đã lưu mã ở chỗ an toàn').check()
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: me }))
  await finish.click()
  await expect(page).toHaveURL(/\/portal\/feed$/)
})

test('bật 2 bước xong mà mạng rớt lúc trả lời: bấm lại thì sang tạo mã dự phòng, không kẹt ở bước 3', async ({ page }) => {
  await loginAsUser(page, 'board.pending')
  await page.getByLabel('Mật khẩu của bạn').fill(SEED_PASSWORD)
  await page.getByRole('button', { name: 'Đã cài xong, tiếp tục' }).click()
  await page.getByRole('button', { name: 'Quét xong, tiếp tục' }).click()

  const me = await verifiedMe(page)
  let attempts = 0
  await page.route('**/api/auth/two-factor/confirm', (route) => {
    attempts += 1
    return attempts === 1 ? route.abort() : route.fulfill({ status: 409, json: { error: 'conflict', message: 'Tài khoản này đã bật xác minh 2 bước rồi.' } })
  })
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: me }))
  await page.getByLabel('Mã 6 số').fill('482917')
  const confirm = confirmCode(page)
  await confirm.click()
  await expect(page.getByRole('alert')).toContainText('chưa kết nối được máy chủ')
  await expect(page.getByLabel('Mã 6 số')).toHaveValue('482917')
  await confirm.click()
  await expect(page).toHaveURL(/\/account\/recovery-codes$/)
  await expect(page.getByText('Bạn đã bật xong xác minh 2 bước rồi')).toBeVisible()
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

  await expect(page.getByText('Bạn mất cả mã dự phòng?')).toBeVisible()

  // Rớt mạng lúc đăng xuất: nói rõ là chưa thoát, cho thử lại, phiên vẫn còn.
  await page.route('**/api/auth/logout', (route) => route.abort())
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page.getByText('Chưa đăng xuất được').last()).toBeVisible()
  await page.unroute('**/api/auth/logout')

  // Đang chờ nhập mã mà mở một link khác: nhập xong thì về link đó.
  await page.goto('/admin/system?tab=jobs')
  await expect(page).toHaveURL(/\/account\/two-factor$/)
  await enterTwoFactorCode(page)
  await expect(page).toHaveURL(/\/admin\/system\?tab=jobs$/)
})
