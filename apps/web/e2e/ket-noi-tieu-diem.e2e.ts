import { expect, type Page, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

/** Đợt tuyển giả lập để không phụ thuộc đợt nào đang mở trong dữ liệu mẫu. */
async function openRound(page: Page, more: { closesAt?: string } = {}) {
  const round = {
    id: 'r1',
    title: 'Đợt thử',
    slug: 'dot-thu',
    description: 'Mô tả',
    audience: 'Sinh viên UMT',
    requirements: 'Ham học',
    status: 'OPEN',
    opensAt: inDays(-1),
    closesAt: inDays(5),
    questions: [],
    allowUndecided: true,
    departments: [{ id: 'd1', name: 'Ban Kỹ thuật', code: 'ky-thuat' }],
    createdAt: inDays(-2),
    updatedAt: inDays(-2),
    ...more,
  }
  await page.route('**/api/public/recruitment-rounds/dot-thu', (route) => route.fulfill({ json: round }))
  // Danh sách đợt: dải nhắc nộp đơn dưới menu lấy từ đây.
  await page.route('**/api/public/recruitment-rounds', (route) => route.fulfill({ json: { items: [round], total: 1, page: 1, pageSize: 20 } }))
}

test('mất mạng lúc mở trang: báo lỗi và thử lại được, không bị đẩy ra trang đăng nhập', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)

  await page.route('**/api/auth/me', (route) => route.abort())
  await page.goto('/portal/feed')
  await expect(page.getByRole('alert')).toContainText('Rớt mạng rồi')
  await expect(page).toHaveURL(/\/portal\/feed/)

  await page.unroute('**/api/auth/me')
  await page.getByRole('button', { name: 'Thử lại ngay' }).click()
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached()
  await expect(page.getByText('Rớt mạng rồi')).toHaveCount(0)
})

test('sang trang khác thì tiêu điểm tới tiêu đề trang mới, kể cả lúc nội dung còn chờ dải đợt tuyển', async ({ page }) => {
  await page.route('**/api/public/recruitment-rounds*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900))
    await route.continue()
  })
  await page.goto('/news')
  await page.getByRole('navigation').getByRole('link', { name: 'Dự án' }).first().click()
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.locator('main h1')).toBeFocused()
})

test('đơn ứng tuyển: bỏ trống thì con trỏ tới ô sai đầu tiên, lỡ bấm Lùi thì được hỏi và giữ nguyên chữ', async ({ page }) => {
  await openRound(page)
  await page.goto('/recruitment/dot-thu')
  await page.locator('main a[href="/recruitment/dot-thu/apply"]').first().click()

  const name = page.getByLabel('Họ và tên')
  await page.getByRole('button', { name: /Tiếp tục/ }).click()
  await expect(name).toBeFocused()
  await expect(name).toHaveAccessibleDescription('Bạn ghi đủ họ và tên giúp tụi mình nhé.')

  await name.fill('Nguyễn Văn Thử')
  await expect(name).not.toHaveAttribute('aria-invalid', 'true')
  await page.getByRole('link', { name: 'Về trang chủ' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Đơn của bạn chưa gửi' })
  await dialog.getByRole('button', { name: 'Điền tiếp' }).click()
  await expect(name).toHaveValue('Nguyễn Văn Thử')

  await page.goBack()
  await dialog.getByRole('button', { name: 'Điền tiếp' }).click()
  await expect(page).toHaveURL(/\/dot-thu\/apply$/)
  await expect(name).toHaveValue('Nguyễn Văn Thử')
})

test('đơn ứng tuyển: chưa chọn ban thì ô ban đọc được lỗi; máy chủ báo sai ở phần 1 thì mở lại phần 1, đúng ô', async ({ page }) => {
  await openRound(page)
  await page.route('**/api/public/recruitment-rounds/dot-thu/applications', (route) =>
    route.fulfill({ status: 422, json: { error: 'validation', message: 'Có phần chưa đúng, bạn xem lại giúp tụi mình nhé.', issues: [{ path: ['studentId'], message: 'MSSV này chưa đúng.' }] } }),
  )
  await page.goto('/recruitment/dot-thu')
  await page.locator('main a[href="/recruitment/dot-thu/apply"]').first().click()
  await page.getByLabel('Họ và tên').fill('Nguyễn Văn Thử')
  await page.getByLabel('Email sinh viên UMT').fill('thu.2401010999@st.umt.edu.vn')
  await page.getByLabel('Mã số sinh viên').fill('2401010999')
  await page.locator('select[name="cohort"]').selectOption({ index: 1 })
  await page.locator('select[name="major"]').selectOption({ index: 1 })
  await page.getByLabel('Số Zalo').fill('0900000199')
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  const department = page.getByRole('radio', { name: /Kỹ thuật/ })
  await expect(department).toBeFocused()
  await expect(department).toHaveAccessibleDescription(/ban/)

  await department.check()
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Gửi đơn' }).click()
  await expect(page.getByLabel('Mã số sinh viên')).toBeFocused()
  await expect(page.getByLabel('Mã số sinh viên')).toHaveAccessibleDescription(/MSSV này chưa đúng/)

  // Đang gửi mà lỡ bấm Lùi thì vẫn được hỏi, vì lần gửi có thể hỏng.
  let answer = () => {}
  const answered = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/api/public/recruitment-rounds/dot-thu/applications', async (route) => {
    await answered
    await route.fulfill({ status: 201, json: { profileCode: 'THU12345', applicantEmail: 'thu@example.com', phoneNumber: '0900000000', resultsBy: null } })
  })
  await page.getByLabel('Mã số sinh viên').fill('2401010998')
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await page.getByRole('button', { name: 'Gửi đơn' }).click()
  await page.evaluate(() => history.back())
  const dialog = page.getByRole('alertdialog', { name: 'Đơn của bạn đang gửi' })
  await dialog.getByRole('button', { name: 'Chờ gửi xong' }).click()
  await expect(page).toHaveURL(/\/dot-thu\/apply$/)

  // Vẫn chọn rời trang rồi đơn mới tới nơi: chỉ báo, không kéo ngược về.
  await page.getByRole('link', { name: 'Về trang chủ' }).click()
  await dialog.getByRole('button', { name: 'Rời trang' }).click()
  await expect(page).toHaveURL(/:\d+\/$/)
  answer()
  await expect(page.getByText('Tụi mình đã nhận đơn của bạn rồi nhé.').first()).toBeVisible()
  await expect(page).toHaveURL(/:\d+\/$/)
  await page.getByRole('button', { name: 'Xem đơn' }).click()
  await expect(page).toHaveURL(/\/dot-thu\/apply$/)
  await expect(page.getByText('thu@example.com')).toBeVisible()
})

test('đợt vừa được gia hạn: quay lại trang nộp đơn thì thấy biểu mẫu, không kẹt ở màn đã đóng', async ({ page }) => {
  await openRound(page, { closesAt: inDays(-1) })
  await page.goto('/recruitment/dot-thu/apply')
  await expect(page.getByRole('heading', { name: 'Đợt tuyển này đã đóng rồi' })).toBeVisible()
  await page.getByRole('link', { name: 'Tham gia thử một buổi' }).click()
  await expect(page).toHaveURL(/\/events$/)
  await openRound(page)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Đơn gia nhập APC' })).toBeVisible()
})

test('trang chờ dữ liệu: tiêu đề hiện ra sau thì tiêu điểm vẫn tới đó', async ({ page }) => {
  await openRound(page)
  // Đi từ trang chưa tải đợt này, vì đợt đã tải thì mở lại hiện ngay.
  await page.goto('/about')
  const apply = page.locator('a[href="/recruitment/dot-thu/apply"]:visible').first()
  await expect(apply).toBeVisible()
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/public/recruitment-rounds/dot-thu', async (route) => {
    await held
    await route.fallback()
  })
  await apply.click()
  await expect(page).toHaveURL(/\/apply$/)
  await expect(page.locator('main h1')).toHaveCount(0)
  release()
  await expect(page.locator('main h1')).toBeFocused()
})

test('đang mở trang khác mà mạng chậm thì có vạch báo', async ({ page }) => {
  await page.goto('/')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/NewsListPage*', async (route) => {
    await held
    await route.continue()
  })
  await page.getByRole('navigation').getByRole('link', { name: 'Tin tức' }).first().click()
  await expect(page.getByRole('status').filter({ hasText: 'Đang mở trang' })).toBeAttached()
  release()
  await expect(page.locator('main h1')).toBeFocused()
  await expect(page.locator('.route-progress')).toHaveCount(0)
})
