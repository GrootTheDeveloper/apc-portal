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

test('quay lại bằng nút Lùi hay mũi tên trên trang đều về đúng chỗ đang đọc, đúng bộ lọc', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal\/feed$/)
  await directory(page)
  await page.goto('/portal/members?more=1&skill=Figma')
  const person = page.getByRole('link', { name: 'Bạn 12' })
  await expect(person).toBeVisible()
  for (const back of [() => page.goBack(), () => page.getByRole('main').getByRole('link', { name: 'Cả CLB' }).tap()]) {
    await scrollTo(page, 640)
    await person.tap()
    await expect(page).toHaveURL(/\/ban-12$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Bạn 12' })).toBeVisible()
    await expect.poll(() => scrollY(page)).toBe(0)
    await back()
    await expect(page).toHaveURL(/\?more=1&skill=Figma$/)
    await expect.poll(() => scrollY(page)).toBe(640)
  }

  // Trang có form luôn chờ bản mới: tải xong vẫn về chỗ cũ.
  await page.route('**/api/portal/privacy/consents', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.continue()
  })
  await page.goto('/portal/privacy')
  await expect(page.getByRole('switch').first()).toBeVisible()
  await scrollTo(page, 150)
  await page.getByRole('navigation', { name: 'Menu dưới' }).getByRole('link', { name: 'Tôi' }).tap()
  await expect(page).toHaveURL(/\/portal\/me$/)
  await page.goBack()
  await expect(page.getByRole('switch').first()).toBeVisible()
  await expect.poll(() => scrollY(page)).toBe(150)
})
