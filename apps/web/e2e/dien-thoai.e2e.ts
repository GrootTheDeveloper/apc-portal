import { expect, type Page, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

const scrollY = (page: Page) => page.evaluate<number>('Math.round(window.scrollY)')
const scrollTo = async (page: Page, top: number) => {
  await page.evaluate(`window.scrollTo(0, ${top})`)
  await expect.poll(() => scrollY(page)).toBe(top)
}

/** Danh bạ 30 bạn, mỗi lần gọi chậm như mạng thật. */
async function directory(page: Page, name = 'Bạn') {
  const items = Array.from({ length: 30 }, (_, i) => ({ id: `ban-${i}`, fullName: `${name} ${i}`, avatarUrl: null, cohort: null, department: null, roles: [], skills: [], newSince: null, zaloPhone: null }))
  const answer = (json: unknown) => async (route: { fulfill: (options: { json: unknown }) => Promise<void> }) => {
    await new Promise((resolve) => setTimeout(resolve, 200))
    await route.fulfill({ json })
  }
  await page.route('**/api/portal/members?*', answer({ items, total: 30, page: 1, pageSize: 100 }))
  await page.route('**/api/portal/members/skills', answer({ total: 30, board: 0, departments: [], items: [{ name: 'Figma', count: 3 }] }))
  await page.route('**/api/portal/members/ban-*', answer({ ...items[12], className: null, tagline: null, jobDescriptionUrl: null, projects: [], teammates: { total: 0, items: [] } }))
}

test('quay lại bằng nút Lùi hay mũi tên trên trang đều về đúng chỗ đang đọc, đúng bộ lọc, không hiện màn chờ', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal\/feed$/)
  await directory(page)
  await page.goto('/portal/members?more=1&skill=Figma')
  const person = page.getByRole('link', { name: 'Bạn 12' })
  await expect(person).toBeVisible()
  for (const back of [() => page.goBack(), () => page.getByRole('banner').getByRole('link', { name: 'Cả CLB' }).tap()]) {
    await scrollTo(page, 640)
    await person.tap()
    await expect(page).toHaveURL(/\/ban-12$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Bạn 12' })).toBeVisible()
    await expect.poll(() => scrollY(page)).toBe(0)
    await page.evaluate(`window.waited = false; new MutationObserver(() => { window.waited ||= !!document.querySelector('.loading') }).observe(document.body, { childList: true, subtree: true })`)
    await back()
    await expect(page).toHaveURL(/\?more=1&skill=Figma$/)
    await expect.poll(() => scrollY(page)).toBe(640)
    expect(await page.evaluate('window.waited')).toBe(false)
  }

  // Trang có form luôn chờ bản mới: tải xong vẫn về chỗ cũ.
  await page.route('**/api/portal/privacy/consents', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.continue()
  })
  await page.goto('/portal/privacy')
  await expect(page.getByRole('switch').first()).toBeVisible()
  await scrollTo(page, 100)
  await page.getByRole('navigation', { name: 'Menu dưới' }).getByRole('link', { name: 'Tôi' }).tap()
  await expect(page).toHaveURL(/\/portal\/me$/)
  await page.goBack()
  await expect(page.getByRole('switch').first()).toBeVisible()
  await expect.poll(() => scrollY(page)).toBe(100)
})

test('đang mở tấm trượt thì nút Lùi chỉ đóng tấm, Lùi lần nữa mới rời trang', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal\/feed$/)
  await directory(page)
  await page.getByRole('navigation', { name: 'Menu dưới' }).getByRole('link', { name: 'Ban' }).tap()
  await page.getByRole('link', { name: /^Cả CLB/ }).tap()
  await expect(page.getByRole('link', { name: 'Bạn 3', exact: true })).toBeVisible()
  await scrollTo(page, 90)
  await page.getByRole('button', { name: 'Kỹ năng' }).tap()
  const sheet = page.getByRole('dialog', { name: 'Kỹ năng' })
  await expect(sheet).toBeVisible()
  await page.goBack()
  await expect(sheet).toHaveCount(0)
  await expect(page).toHaveURL(/\/portal\/members$/)
  await expect.poll(() => scrollY(page)).toBe(90)
  await page.goBack()
  await expect(page).toHaveURL(/\/portal\/department$/)
})

test('người khác đăng nhập trên cùng máy không thấy dữ liệu của người trước', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal\/feed$/)
  await directory(page, 'Riêng')
  const bottom = page.getByRole('navigation', { name: 'Menu dưới' })
  await bottom.getByRole('link', { name: 'Ban' }).tap()
  await page.getByRole('link', { name: /^Cả CLB/ }).tap()
  await expect(page.getByText('Riêng 3', { exact: true })).toBeVisible()
  await bottom.getByRole('link', { name: 'Tôi' }).tap()
  await page.getByRole('main').getByRole('button', { name: 'Đăng xuất' }).tap()
  await page.locator('.site-tabs').getByRole('link', { name: 'Gia nhập' }).waitFor()

  await page.route('**/api/portal/members?*', (route) => route.abort())
  await page.getByRole('button', { name: 'Menu', exact: true }).tap()
  await page.locator('#mobile-menu').getByRole('link', { name: 'Đăng nhập' }).tap()
  await page.getByLabel('Email', { exact: true }).fill('member.b@example.com')
  await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.SEED_PASSWORD || 'e2e_ci_only')
  await page.locator('main').getByRole('button', { name: 'Đăng nhập' }).tap()
  await bottom.getByRole('link', { name: 'Ban' }).tap()
  await page.getByRole('link', { name: /^Cả CLB/ }).tap()
  await expect(page.getByText('Rớt mạng rồi')).toBeVisible()
  await expect(page.getByText('Riêng 3', { exact: true })).toHaveCount(0)
})

test('danh sách đang xổ thì quay lại vẫn còn xổ', async ({ page }) => {
  const items = Array.from({ length: 9 }, (_, i) => ({ shareCode: `ma-${i}`, fullName: `Gương mặt ${i}`, title: null, cohort: null, major: null, quote: null, work: null, avatarUrl: null }))
  const look = { code: 'chuyen-mon', name: 'Ban Chuyên môn', description: '', memberCount: 9 }
  await page.route('**/api/public/members', (route) => route.fulfill({ json: { memberCount: 18, board: [], departments: [{ ...look, items }, { ...look, code: 'nhan-su', name: 'Ban Nhân sự', items: [] }], alumni: [] } }))
  await page.goto('/people')
  await page.getByRole('button', { name: 'Xem cả 9 bạn' }).tap()
  await page.getByRole('link', { name: /Gương mặt 8/ }).tap()
  await expect(page).toHaveURL(/\/people\/ma-8$/)
  await page.goBack()
  await expect(page.getByRole('link', { name: /Gương mặt 8/ })).toBeVisible()
})

test.describe('máy tính', () => {
  test.use({ viewport: { width: 1366, height: 768 }, hasTouch: false, isMobile: false })
  test('bấm Lùi cũng về đúng chỗ đang đọc; lăn chuột rồi thì không bị kéo ngược', async ({ page }) => {
    await loginAsUser(page, 'member.a')
    await page.waitForURL(/\/portal\/feed$/)
    await directory(page)
    await page.goto('/portal/members?more=1')
    const person = page.getByRole('link', { name: 'Bạn 28' })
    await expect(person).toBeVisible()
    await person.scrollIntoViewIfNeeded()
    const place = await scrollY(page)
    expect(place).toBeGreaterThan(200)
    await person.click()
    await expect(page).toHaveURL(/\/ban-28$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goBack()
    await expect(person).toBeVisible()
    await expect.poll(() => scrollY(page)).toBe(place)
    await page.mouse.wheel(0, -150)
    await expect.poll(() => scrollY(page)).toBe(place - 150)
    await page.evaluate("document.body.append(Object.assign(document.createElement('div'), { style: 'height: 400px' }))")
    await page.waitForTimeout(300)
    expect(await scrollY(page)).toBe(place - 150)
  })
})
