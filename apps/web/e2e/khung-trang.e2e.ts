import { expect, type Locator, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, noOverflow } from './helpers.js'

const PHONE = { width: 390, height: 844 }
/** Các lượt gọi early.js mở sẵn mà chưa trang nào dùng. */
const EARLY_LEFT = "Object.keys(window.earlyCalls ?? { 'chưa chạy early.js': 0 })"

test('web khách trên điện thoại: mở menu, Esc đóng, tìm từ menu, trang không có thật', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await page.goto('/events')
  const toggle = page.getByRole('button', { name: 'Menu', exact: true })
  await toggle.click()
  const menu = page.locator('#mobile-menu')
  await expect(menu.getByRole('link', { name: 'Đăng nhập' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Xem lại đơn, vé' })).toHaveAttribute('href', '/lookup')
  await noOverflow(page)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(toggle).toBeFocused()

  await toggle.click()
  await menu.getByRole('searchbox').fill('olympic')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/search\?q=olympic$/)
  await expect(menu).toHaveCount(0)

  await page.goto('/khong-co-trang-nay')
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang bạn cần tìm.' })).toBeVisible()
  await expect(page.locator('.round-banner')).toBeHidden()
  await noOverflow(page)
  await page.getByRole('main').getByRole('link', { name: 'Về trang chủ' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('chưa có buổi sắp tới: chờ các buổi vừa qua thì giữ chỗ, và early.js đã hỏi sẵn đúng địa chỉ', async ({ page }) => {
  await page.route(/\/public\/events\?when=upcoming/, (route) => route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 100 } }))
  await page.route(/\/public\/events\?when=past&pageSize=6$/, async (route) => {
    await new Promise((done) => setTimeout(done, 1500))
    await route.continue()
  })
  await page.goto('/events')
  await expect(page.getByText('Tụi mình đang chuẩn bị buổi mới')).toBeVisible()
  await expect(page.locator('main .loading')).toBeAttached()
  await expect(page.getByRole('contentinfo')).not.toBeInViewport()
  await expect(page.getByRole('heading', { name: 'Tụi mình vừa làm' })).toBeVisible()
  expect(await page.evaluate(EARLY_LEFT)).toEqual([])
})

test('mọi lượt gọi early.js mở sẵn đều được trang dùng: đổi địa chỉ API ở trang thì phải sửa cả early.js', async ({ page }) => {
  const unused = () => page.evaluate(EARLY_LEFT)
  for (const path of ['/', '/people', '/news', '/events']) {
    await page.goto(path)
    await expect.poll(unused, path).toEqual([])
  }
  await loginAsUser(page, 'member.a')
  await expect(page).toHaveURL(/\/portal/)
  for (const path of ['/portal/feed', '/portal/notifications', '/portal/journey/summary']) {
    const missing: string[] = []
    page.on('response', (response) => response.status() === 404 && missing.push(response.url()))
    await page.goto(path)
    await expect.poll(unused, path).toEqual([])
    expect(missing).toEqual([])
  }
})

test('lịch tháng trên điện thoại: chạm ngày thì hiện buổi của ngày đó, đổi tháng', async ({ page }) => {
  const event = (day: number, title: string) => ({
    slug: `buoi-${day}`, title, coverImageUrl: null, eventType: 'Workshop', status: 'ENDED', isPostponed: false, isOnline: false, location: 'Phòng 502',
    startAt: `2026-10-${day}T11:30:00.000Z`, endAt: `2026-10-${day}T13:30:00.000Z`, capacity: null, registeredCount: 0,
  })
  await page.route(/\/public\/events\?month=/, (route) => {
    const items = route.request().url().includes('month=2026-10') ? [event(12, 'Buổi đầu tháng'), event(20, 'Buổi cuối tháng')] : []
    return route.fulfill({ json: { items, total: items.length, page: 1, pageSize: 100 } })
  })
  await page.setViewportSize(PHONE)
  await page.goto('/events?view=calendar&month=2026-10&day=12')
  const last = page.getByRole('button', { name: '20/10: Buổi cuối tháng' })
  await expect(page.getByRole('link', { name: /Buổi đầu tháng/ })).toBeVisible()
  await expect(last).toHaveAttribute('aria-pressed', 'false')
  await last.click()
  await expect(last).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('link', { name: /Buổi cuối tháng/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Buổi đầu tháng/ })).toBeHidden()
  await noOverflow(page)
  await page.getByRole('button', { name: 'Tháng sau' }).click()
  await expect(page.getByText('Tháng này chưa có buổi nào')).toBeVisible()
})

test('chân trang chỉ còn một link xem lại đơn và vé, dẫn tới trang tra cứu', async ({ page }) => {
  await page.goto('/privacy')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Xem lại đơn, vé' }).click()
  await expect(page).toHaveURL(/lookup/)
  await expect(page.getByRole('textbox').first()).toBeVisible()
})

test('thành viên: menu dưới tên trên máy tính, trang Tôi trên điện thoại', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  // /portal còn chuyển tiếp sang Bảng tin; mở menu trước lúc đó thì tiêu điểm về tiêu đề trang mới và menu tự đóng.
  await page.waitForURL(/\/portal\/feed$/)
  // Người không có vai quản trị thì không thấy nút chuyển khu.
  await expect(page.getByRole('group', { name: 'Chuyển khu' })).toHaveCount(0)
  const account = page.locator('.account-menu')
  await account.locator('summary').click()
  await expect(account.getByRole('link')).toHaveText([/Hồ sơ của tôi/, /Hành trình/, /Thẻ của tôi/, /Tài liệu/, /Quyền riêng tư/, /Mật khẩu và bảo mật/, /Trang chủ CLB/])
  await page.keyboard.press('Escape')
  await expect(account.getByRole('link')).toHaveCount(0)
  await expect(account.locator('summary')).toBeFocused()

  await page.setViewportSize(PHONE)
  const bottom = page.getByRole('navigation', { name: 'Menu dưới' })
  await expect(bottom.getByRole('link')).toHaveText([/Trang chủ/, /Bảng tin/, /Sự kiện/, /Ban/, /Tôi/])
  await bottom.getByRole('link', { name: 'Tôi' }).click()
  await expect(page).toHaveURL(/\/portal\/me$/)
  await expect(page.getByRole('link', { name: 'Vào khu quản trị' })).toHaveCount(0)
  await noOverflow(page)
  await page.getByRole('main').getByRole('link', { name: 'Quyền riêng tư' }).click()
  await expect(bottom.getByRole('link', { name: 'Tôi' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'Tôi', exact: true }).first().click()
  await expect(page).toHaveURL(/\/portal\/me$/)

  // Đã đăng nhập thì trang công khai chỉ có nút vào Portal; đăng xuất ở trang Tôi.
  await page.getByRole('main').getByRole('button', { name: 'Đăng xuất' }).click()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(page.locator('#mobile-menu').getByRole('link', { name: 'Đăng nhập' })).toBeVisible()
})

test('quản trị: chuyển khu, menu điện thoại xổ mục đang mở và đóng bằng Esc', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/portal/feed')
  await page.getByRole('group', { name: 'Chuyển khu' }).getByRole('link', { name: 'Quản trị' }).click()
  await expect(page).toHaveURL(/\/admin$/)
  const rail = page.getByRole('navigation', { name: 'Menu quản trị' })
  await expect(rail.getByRole('link')).toHaveText([/^$/, /Tổng quan/, /Thành viên/, /Sự kiện/, /Website/, /Email/, /Tài liệu/, /Tài khoản/])

  await page.setViewportSize(PHONE)
  await page.goto('/admin/members')
  const open = page.getByRole('button', { name: 'Mở menu quản trị' })
  await open.click()
  const drawer = page.getByRole('dialog', { name: 'Menu quản trị' })
  await expect(drawer.getByRole('link', { name: 'Danh sách' })).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(open).toBeFocused()
  await open.click()
  await drawer.getByRole('link', { name: 'Tuyển' }).click()
  await expect(page).toHaveURL(/\/admin\/recruitment$/)
  await expect(drawer).toBeHidden()
  await noOverflow(page)

  // Thanh dưới: nút chính nằm ngay trên nó, chọn dòng thì nhường chỗ, nút Thêm mở menu.
  const bottom = page.getByRole('navigation', { name: 'Menu dưới' })
  await bottom.getByRole('link', { name: 'Thành viên' }).click()
  await expect(bottom.getByRole('link')).toHaveText([/Hôm nay/, /Thành viên/, /Sự kiện/, /Bài viết/])
  const action = page.locator('.sticky-action')
  await expect.poll(async () => { const box = await action.boundingBox(); return box && box.y + box.height }).toBe((await bottom.boundingBox())!.y)
  await page.locator('.admin-table tbody').getByRole('checkbox').first().check()
  await expect(page.locator('.select-bar')).toBeVisible()
  await expect(bottom).toBeHidden()
  await page.getByRole('button', { name: 'Bỏ chọn' }).click()
  await bottom.getByRole('button', { name: 'Thêm' }).click()
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')

  // Máy tính bảng: mở menu rồi xoay ngang thì menu tự đóng, thanh trái bấm được ngay.
  await page.setViewportSize({ width: 820, height: 1180 })
  await open.click()
  await expect(drawer).toBeVisible()
  await page.setViewportSize({ width: 1180, height: 820 })
  await expect(drawer).toBeHidden()
  await rail.getByRole('link', { name: 'Thành viên' }).click()
  await expect(page).toHaveURL(/\/admin\/members$/)

  // Điện thoại: sang tab nằm ngoài tầm nhìn thì hàng tab tự cuộn tới.
  await page.setViewportSize(PHONE)
  await page.goto('/admin/members')
  await page.getByLabel('Tên hoặc MSSV').fill('member.a')
  const href = await page.locator('.admin-table').getByRole('link', { name: 'User member.a', exact: true }).getAttribute('href')
  await page.goto(`${href}?tab=logs`)
  await expect(page.locator('.area-tabs').getByRole('link', { name: 'Nhật ký' })).toBeInViewport({ ratio: 0.95 })

  await page.goto('/')
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(page.locator('#mobile-menu').getByRole('link', { name: 'Vào Portal' })).toBeVisible()
  await expect(page.locator('#mobile-menu').getByRole('link', { name: 'Đăng nhập' })).toHaveCount(0)
})

test('web khách: bấm Lùi hoặc mở rộng cửa sổ thì menu tự đóng, trang cuộn lại được', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await page.goto('/news')
  const toggle = page.getByRole('button', { name: 'Menu', exact: true })
  const menu = page.locator('#mobile-menu')
  await toggle.click()
  await menu.getByRole('link', { name: 'Sự kiện' }).click()
  await expect(page).toHaveURL(/\/events$/)
  await toggle.click()
  await expect(menu).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/news$/)
  await expect(menu).toHaveCount(0)

  await toggle.click()
  await page.setViewportSize({ width: 1366, height: 1024 })
  await expect(menu).toHaveCount(0)
  expect(await page.evaluate('document.body.style.overflow')).not.toBe('hidden')
})

test('Gương mặt mở được trang riêng dù chưa ai bật công khai; trang gia nhập không gọi lại danh sách đợt tuyển', async ({ page }) => {
  await page.route('**/api/public/members/featured', (route) => route.fulfill({ json: { items: [] } }))
  await page.route('**/api/public/members', (route) => route.fulfill({ json: { memberCount: 0, board: [], departments: [], alumni: [] } }))
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Menu chính' }).getByRole('link', { name: 'Gương mặt' }).click()
  await expect(page).toHaveURL(/\/people$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Thành viên\s*CLB APC$/)
  await expect(page.getByText(/^Hiện có 0 bạn/)).toBeVisible()

  let calls = 0
  page.on('request', (request) => request.url().endsWith('/api/public/recruitment-rounds') && calls++)
  await page.getByRole('navigation', { name: 'Menu chính' }).getByRole('link', { name: 'Gia nhập APC' }).click()
  await expect(page).toHaveURL(/\/recruitment$/)
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(calls).toBe(0)
})

test('đổi ảnh đại diện xong thì ảnh trên thanh đầu đổi theo, không phải tải lại trang', async ({ page }) => {
  await loginAsUser(page, 'member.b')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/profile/edit')
  // Chỉ xét địa chỉ ảnh, không phụ thuộc kho tệp trả ảnh nhanh hay chậm.
  await page.route('**/api/portal/files/*?*', (route) => route.fulfill({ path: 'public/favicon.png' }))
  const answer = (method: string, path: string) => page.waitForResponse((response) => response.request().method() === method && response.url().endsWith(path))
  // Đã có ảnh từ trước thì nút Bỏ ảnh hiện sẵn, nên chờ chính lượt tải lên.
  const uploaded = answer('POST', '/api/portal/files')
  await page.getByLabel('Tải ảnh lên').setInputFiles('public/assets/home/photos/award.jpg')
  await page.getByRole('dialog', { name: 'Chỉnh ảnh đại diện' }).getByRole('button', { name: 'Dùng khung này' }).click()
  await uploaded
  const saved = answer('PATCH', '/api/portal/me/profile')
  await page.getByRole('button', { name: /^Lưu/ }).first().click()
  const { avatarUrl } = (await (await saved).json()) as { avatarUrl: string }
  await expect(page).toHaveURL(/\/portal\/profile$/)
  await expect(page.locator('.account-menu summary img')).toHaveAttribute('src', new RegExp(`^${avatarUrl}`))
})

for (const [who, start] of [['member.a', '/portal/feed'], ['manager.a', '/admin/events']] as const) {
  test(`đăng xuất ở ${start} thì về trang chủ và ở yên đó`, async ({ page }) => {
    await loginAsUser(page, who)
    await page.waitForURL(/\/(portal|admin)/)
    await page.goto(start)
    const account = page.locator('.account-menu')
    await account.locator('summary').click()
    await account.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(page.getByRole('link', { name: 'Đăng nhập' }).first()).toBeVisible()
    // Trang vừa rời không kịp đẩy sang /login.
    await page.waitForTimeout(500)
    await expect(page).toHaveURL(/\/$/)
  })
}

/** Lệnh đang chạy dở có thể báo hết phiên trước cả cú bấm, khi đó nút không còn để bấm nữa. */
const clickOrGone = (target: Locator) => target.click({ timeout: 5000 }).catch(() => undefined)

test('hết phiên lúc đang viết: trang ở yên, đăng nhập lại ở thẻ khác rồi lưu tiếp được', async ({ page, context }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/profile/edit')
  const about = page.getByLabel('Một câu về bạn')
  const text = `Viết dở ${Date.now()}`
  await about.fill(text)
  await context.clearCookies()
  await clickOrGone(page.getByRole('button', { name: 'Lưu', exact: true }).first())
  const dialog = page.getByRole('alertdialog', { name: 'Bạn cần đăng nhập lại' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Mình đăng nhập rồi' }).click()
  await expect(dialog.getByRole('status')).toContainText('chưa thấy bạn đăng nhập')

  const [tab] = await Promise.all([context.waitForEvent('page'), dialog.getByRole('link', { name: /^Đăng nhập lại/ }).click()])
  await expect(tab).toHaveURL(/\/login$/)
  await loginAsUser(tab, 'member.a')
  await tab.waitForURL(/\/portal/)
  await tab.close()
  await dialog.getByRole('button', { name: 'Mình đăng nhập rồi' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(about).toHaveValue(text)
  await page.getByRole('button', { name: 'Lưu', exact: true }).first().click()
  await expect.poll(async () => (await (await page.request.get('/api/portal/me/profile')).json()).tagline).toBe(text)
})

test('người khác đăng nhập ở thẻ khác: quay lại thẻ cũ thì không còn thấy hồ sơ của người trước', async ({ page, context }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/profile/edit')
  await page.getByLabel('Một câu về bạn').fill('Chữ của người trước')
  await context.clearCookies()
  const tab = await context.newPage()
  await loginAsUser(tab, 'member.b')
  await tab.waitForURL(/\/portal/)
  await tab.close()
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  await expect(page).toHaveURL('/')
  await page.goBack()
  await expect(page.getByLabel('Một câu về bạn')).not.toHaveValue('Chữ của người trước')
})

test('hết phiên mà không viết gì dở thì sang trang đăng nhập, xong về đúng chỗ', async ({ page, context }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/events')
  await context.clearCookies()
  await clickOrGone(page.locator('a[href="/portal/feed"]:visible').first())
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fportal%2F(events|feed)$/)
})

test('vừa được giao Ban Chủ nhiệm khi đang mở web: bấm sang trang khác là tới bước bật 2 lớp, không vào ngõ cụt', async ({ page }) => {
  await loginAsUser(page, 'manager.a')
  await page.waitForURL(/\/(portal|admin)/)
  await page.goto('/admin/events')
  await expect(page.getByRole('heading', { name: 'Sự kiện của CLB' })).toBeAttached()
  // Trả lời giả để tài khoản mẫu không đổi vai.
  const me = await (await page.request.get('/api/auth/me')).json()
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { ...me, privilegedRole: 'BOARD', twoFactor: 'setup' } }))
  await page.route('**/api/admin/today', (route) => route.fulfill({ status: 403, json: { error: 'forbidden', message: 'Bạn chưa mở được phần này.' } }))
  await page.getByRole('navigation', { name: 'Menu quản trị' }).getByRole('link', { name: 'Tổng quan' }).click()
  await expect(page).toHaveURL(/\/account\/setup-two-factor$/)
})

test('vai vừa đổi lúc đang viết dở: quay lại thẻ thì trang ở yên và báo, lưu xong mới tới bước bật 2 lớp', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/profile/edit')
  const about = page.getByLabel('Một câu về bạn')
  const text = `Viết dở lúc đổi vai ${Date.now()}`
  await about.fill(text)
  const me = await (await page.request.get('/api/auth/me')).json()
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { ...me, privilegedRole: 'BOARD', twoFactor: 'setup' } }))
  const comeBack = () => page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  await comeBack()
  await expect(page.getByRole('status').getByText('Vai của bạn vừa đổi.', { exact: false })).toBeVisible()
  await expect(about).toHaveValue(text)
  await page.getByRole('button', { name: 'Lưu', exact: true }).first().click()
  await expect(page).toHaveURL(/\/portal\/profile$/)
  await comeBack()
  await expect(page).toHaveURL(/\/account\/setup-two-factor$/)
})

test('đăng xuất: còn phần chưa lưu thì hỏi trước, máy chủ lỗi thì ở lại và báo', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  // Trang có nút Lưu, không tự lưu.
  await page.goto('/portal/profile/edit')
  const mission = page.getByLabel('Một câu về bạn')
  await mission.fill('Đang gõ dở')
  const account = page.locator('.account-menu')
  const logout = async () => {
    await account.locator('summary').click()
    await account.getByRole('button', { name: 'Đăng xuất' }).click()
  }
  const ask = page.getByRole('alertdialog', { name: 'Bạn chưa lưu phần này' })
  await logout()
  await ask.getByRole('button', { name: 'Viết tiếp' }).click()
  await expect(mission).toHaveValue('Đang gõ dở')
  expect((await page.request.get('/api/auth/me')).ok()).toBe(true)

  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 500, json: { error: 'internal', message: 'Lỗi hệ thống.' } }))
  await logout()
  await ask.getByRole('button', { name: 'Bỏ đi' }).click()
  await expect(page.locator('.toast').getByText('Tụi mình chưa đăng xuất được, bạn thử lại nhé.').last()).toBeVisible()
  await expect(mission).toHaveValue('Đang gõ dở')

  await page.unrouteAll()
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page).toHaveURL(/\/$/)
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)
})

test('để web mở lâu mà đã có bản mới thì lần sang trang kế tiếp tải lại cả trang', async ({ page }) => {
  await page.goto('/news')
  await expect(page.getByRole('link', { name: 'Dự án', exact: true }).first()).toBeVisible()
  await page.evaluate("window.oldPage = true; const later = Date.now() + 3600000; Date.now = () => later")
  await page.route('**/index.html', (route) => route.fulfill({ contentType: 'text/html', body: '<script type="module" src="/assets/index-banmoi00.js"></script>' }))
  const asked = page.waitForResponse('**/index.html')
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  await asked
  // Hỏi thêm một lượt nữa: lượt này đọc xong thì lượt trước chắc chắn cũng xong.
  await page.evaluate("fetch('/index.html').then((response) => response.text())")
  expect(await page.evaluate('window.oldPage')).toBe(true)
  await page.getByRole('link', { name: 'Dự án', exact: true }).first().click()
  await expect(page).toHaveURL(/\/projects$/)
  await page.waitForFunction('!window.oldPage')
})

test('trang Tôi trên điện thoại có mục cài ứng dụng, chỉ cách cài theo từng bước', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/me')
  await page.getByRole('button', { name: 'Cài APC lên điện thoại' }).click()
  const guide = page.getByRole('dialog', { name: 'Cài APC lên điện thoại' })
  await expect(guide.getByRole('listitem')).toHaveCount(3)
  await noOverflow(page)
  await guide.getByRole('button', { name: 'Đóng', exact: true }).last().click()
  await expect(guide).toHaveCount(0)
})

test('từ portal về trang chủ bằng thanh dưới; hết phiên rồi bấm Lùi về trang portal cũ thì phải đăng nhập lại', async ({ page, context }) => {
  await page.setViewportSize(PHONE)
  await loginAsUser(page, 'member.a')
  await expect(page).toHaveURL(/\/portal/)
  const bottom = page.getByRole('navigation', { name: 'Menu dưới' })
  await bottom.getByRole('link', { name: 'Trang chủ' }).click()
  await expect(page).toHaveURL('/')
  await bottom.getByRole('link', { name: 'Portal' }).click()
  await expect(page).toHaveURL(/\/portal/)

  // Mở hẳn trang khác rồi bấm Lùi: trình duyệt có thể lấy nguyên trang portal cũ trong bộ nhớ ra.
  await page.goto('/news')
  await context.clearCookies()
  await page.goBack()
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible()
})

test('hàng gương mặt ở trang chủ: kéo mãi về một phía vẫn đầy thẻ, kéo xong không mở nhầm trang', async ({ page }) => {
  await page.setViewportSize(PHONE)
  const items = Array.from({ length: 8 }, (_, index) => ({ fullName: `Bạn ${index}`, title: null, isBoard: false, cohort: null, major: null, quote: null, shareCode: `ban-${index}`, avatarUrl: null }))
  await page.route('**/api/public/members/featured', (route) => route.fulfill({ json: { items } }))
  await page.goto('/')
  const row = page.locator('.faces-window')
  await row.scrollIntoViewIfNeeded()
  await expect(row).toHaveClass(/is-endless/)
  /** Dọc bề ngang, chỗ nào cũng phải có thẻ (khe giữa hai thẻ rộng 14px). */
  const gaps = () => row.evaluate((element: HTMLElement) => {
    const box = element.getBoundingClientRect()
    const cards = [...element.querySelectorAll('li')].map((card) => card.getBoundingClientRect())
    return [5, 100, 200, 300, box.width - 5].filter((x) => !cards.some((card) => card.left <= box.left + x && card.right >= box.left + x))
  })
  for (const way of [-1, 1]) {
    for (let turn = 0; turn < 7; turn += 1) {
      const box = (await row.boundingBox())!
      const from = way < 0 ? box.width - 20 : 20
      await page.mouse.move(box.x + from, box.y + 60)
      await page.mouse.down()
      await page.mouse.move(box.x + from + way * 320, box.y + 60, { steps: 6 })
      await page.mouse.up()
      expect(await gaps()).toEqual([])
    }
  }
  await expect(page).toHaveURL('/')
})
