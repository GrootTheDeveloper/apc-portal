import { readFileSync } from 'node:fs'

import { expect, type Page, test } from '@playwright/test'

import { enterTwoFactorCode, loginAsAdmin, loginAsUser, SEED_PASSWORD } from './helpers.js'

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

  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click()
  await expect(page.getByRole('heading', { name: 'Bạn quên mật khẩu?' })).toBeVisible()
  await expect(page.locator('main').getByRole('link', { name: /Nhắn fanpage/ })).toHaveAttribute('href', /^https:\/\//)
  await page.getByRole('link', { name: 'Về trang đăng nhập' }).click()
  await expect(submit(page)).toBeVisible()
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
  await field.fill('con mèo thích ngủ trưa')
  await expect(page.getByText('Đủ dài rồi, 22 ký tự')).toBeVisible()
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
  await page.route('**/api/auth/two-factor/confirm', (route) => {
    sent = route.request().postDataJSON()
    return route.fulfill({ json: { recoveryCodes: codes } })
  })
  const code = page.getByLabel('Mã 6 số')
  await expect(code).toBeFocused()
  await paste(page, ' 482 917 ')
  await expect(code).toHaveValue('482917')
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
  await page.getByRole('link', { name: 'Tin tức' }).first().click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Viết tiếp' }).click()
  await page.getByLabel('Mình đã lưu mã ở chỗ an toàn').check()
  await expect(finish).toBeEnabled()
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

  await page.getByRole('button', { name: 'Quay lại nhập 6 số' }).click()
  await enterTwoFactorCode(page)
  await expect(page).toHaveURL(/\/admin\/audit-logs/)
})
