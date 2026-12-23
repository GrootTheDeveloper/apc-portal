import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, SEED_PASSWORD } from './helpers.js'

/** Đăng nhập ở một máy riêng: mỗi context có cookie riêng. */
async function openAs(page: Page, username: string) {
  await loginAsUser(page, username)
  await page.waitForURL(/\/portal/)
}

test('cựu thành viên trả lời khi ra trường, chỉ thấy trang của mình', async ({ page }) => {
  await openAs(page, 'alumni')
  await expect(page).toHaveURL(/\/portal\/alumni$/)
  // Đã trả lời ở lượt chạy trước thì sửa lại từ đầu, đi cùng các bước.
  const change = page.getByRole('button', { name: /^Đổi ý/ })
  const next = page.getByRole('button', { name: 'Tiếp tục' })
  await expect(change.or(next)).toBeVisible()
  if (await change.isVisible()) await change.click()

  await page.getByRole('button', { name: 'Giữ liên lạc' }).click()
  await page.getByLabel('Kèm dự án').check()
  await next.click()
  await expect(page.getByRole('heading', { name: 'Tụi mình tìm bạn ở đâu?' })).toBeFocused()

  // Email chưa đúng: báo đúng ô, giữ nguyên chữ đã gõ.
  await page.getByLabel('Email cá nhân').fill('chua-dung')
  await page.getByLabel('Hiện tại bạn đang làm gì?').fill('Lập trình viên')
  await page.getByRole('button', { name: 'Đã xong' }).click()
  await expect(page.getByLabel('Email cá nhân')).toBeFocused()
  await expect(page.getByLabel('Email cá nhân')).toHaveAttribute('aria-invalid', 'true')
  await page.getByLabel('Email cá nhân').fill('alumni.moi@example.com')
  await page.getByRole('button', { name: 'Đã xong' }).click()
  await expect(page.getByRole('heading', { name: /^Hẹn gặp lại/ })).toBeVisible()
  await expect(page.getByText('Bạn hẹn về:')).toContainText('Kèm dự án')

  // Không có chuông hay lối vào Bảng tin; gõ thẳng địa chỉ thì được chỉ về trang của mình.
  await expect(page.getByRole('link', { name: 'Bảng tin' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Thông báo/ })).toHaveCount(0)
  for (const path of ['/portal/feed', '/portal/members', '/portal/documents', '/admin']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: /^Trang này của / }), path).toBeVisible()
  }
  await page.getByRole('link', { name: 'Về trang của bạn' }).click()
  await page.getByRole('link', { name: 'Xem giấy của mình' }).click()
  await expect(page.getByRole('heading', { name: 'Hành trình', level: 1 })).toBeVisible()

  // Tự tải dữ liệu của mình.
  await page.goto('/portal/privacy')
  await page.getByRole('button', { name: 'Tải dữ liệu của tôi' }).click()
  await page.getByRole('dialog').getByLabel(/Mật khẩu/).fill(SEED_PASSWORD)
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Tải về' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.csv$/)
})

test('bảo mật: thấy máy khác, đăng xuất từng máy rồi mọi máy', async ({ page, browser, baseURL }) => {
  const elsewhere = async () => {
    const other = await (await browser.newContext({ baseURL })).newPage()
    await openAs(other, 'alumni')
    return other
  }
  const first = await elsewhere()
  await openAs(page, 'alumni')
  await page.goto('/portal/account/security')
  await expect(page.getByText('Máy này', { exact: true })).toHaveCount(1)

  const signOut = page.getByRole('button', { name: /^Đăng xuất .+ trên / })
  const before = await signOut.count()
  expect(before).toBeGreaterThan(0)
  await signOut.first().click() // máy dùng gần nhất đứng đầu
  await expect(signOut).toHaveCount(before - 1)
  await expect(page.getByRole('heading', { name: 'Máy đang đăng nhập' })).toBeFocused()
  await first.goto('/portal/profile')
  await expect(first).toHaveURL(/\/login/)

  const second = await elsewhere()
  await page.reload()
  await page.getByRole('button', { name: 'Đăng xuất mọi máy khác' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: /^Đăng xuất \d+ máy$/ }).click()
  await expect(signOut).toHaveCount(0)
  await second.goto('/portal/profile')
  await expect(second).toHaveURL(/\/login/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Mật khẩu và bảo mật' })).toBeVisible()
})

test('bảo mật: Mật khẩu mới quá ngắn báo đúng ô, Ban Chủ nhiệm thấy số mã dự phòng', async ({ page }) => {
  await loginAsAdmin(page)
  await page.goto('/portal/account/security')
  await expect(page.getByText(/Còn \d+ mã chưa dùng/)).toBeVisible()
  await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill(SEED_PASSWORD)
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('ngắn')
  await page.locator('main').getByRole('button', { name: 'Đổi mật khẩu' }).click()
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toBeFocused()
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toHaveValue('ngắn')

  await page.getByRole('link', { name: 'Tạo mã dự phòng mới' }).click()
  await expect(page).toHaveURL(/recovery/)
})
