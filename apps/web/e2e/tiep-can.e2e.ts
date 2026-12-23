/// <reference lib="dom" />
import { type Browser, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'
import { auditPage } from './soatTrang.js'

// Đi qua mọi trang của từng vai ở máy tính và điện thoại, soát bằng auditPage. Danh sách trang lấy từ menu của web nên trang
// mới tự được soát; trang có tham số (`:id`) mở theo link thật tìm thấy trên các trang đã đi qua.

/** Đặt E2E_MANAGER, E2E_MEMBER khi chạy trên bộ dữ liệu có tên tài khoản khác. */
const MANAGER = process.env.E2E_MANAGER ?? 'manager.a'
const MEMBER = process.env.E2E_MEMBER ?? 'member.a'
/** mỗi trang có tham số mở thử mấy bản ghi */
const SAMPLES = Number(process.env.E2E_SAMPLES ?? 1)

type MenuPage = { to: string; roles: readonly string[]; page?: unknown }
type MenuModule = { PORTAL_MENU: unknown; ADMIN_MENU: unknown; menuPages: (menu: unknown) => { page: MenuPage }[] }

// Đường dẫn để trong biến: kiểu của e2e tách khỏi kiểu của web.
const MENU_FILE: string = '../src/lib/menu.ts'
async function menuPaths(menu: 'PORTAL_MENU' | 'ADMIN_MENU', roles: readonly string[]) {
  const module = (await import(MENU_FILE)) as MenuModule
  return module
    .menuPages(module[menu])
    .filter(({ page }) => page.page && page.roles.some((role) => roles.includes(role)))
    .map(({ page }) => page.to)
}

const PUBLIC = [
  '/', '/about', '/news', '/news/:slug', '/events', '/events/:slug', '/events/:slug/register', '/projects', '/projects/:slug', '/recruitment', '/recruitment/remind',
  '/recruitment/:slug', '/recruitment/:slug/apply', '/people', '/people/:code', '/privacy', '/lookup', '/check-in', '/survey', '/certificates', '/search', '/search?q=a', '/login',
  '/forgot-password', '/reset-password', '/khong-co-trang-nay',
]

const toPattern = (path: string) => new RegExp(`^${path.replace(/:[^/]+/g, '([^/?#]+)')}$`)

async function walk(browser: Browser, baseURL: string, paths: string[], login?: (page: Page) => Promise<void>) {
  const page = await (await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } })).newPage()
  if (login) await login(page)
  const problems = new Map<string, string[]>()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(`trang vỡ: ${error.message.slice(0, 200)}`))
  page.on('console', (message) => {
    // Kho tệp của bản thử không có ảnh thật; khách chưa đăng nhập thì /auth/me luôn trả 401.
    if (message.type() === 'error' && !/\/files\/|\/avatar|\/auth\/me$/.test(message.location().url)) errors.push(`console: ${message.text().slice(0, 200)} ${message.location().url.replace(baseURL, '')}`)
  })
  const add = (problem: string, where: string) => problems.set(problem, [...(problems.get(problem) ?? []), where])

  const links = new Set<string>()
  const done = new Set<string>()
  const patterns = paths.map((path) => ({ path, regex: toPattern(path.split('?')[0]!) }))
  const patternOf = (link: string) => patterns.find(({ path }) => path === link.split('?')[0])?.path ?? patterns.find(({ regex }) => regex.test(link.split('?')[0]!))?.path

  async function visit(link: string) {
    done.add(link)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(link)
    await page.waitForLoadState('networkidle')
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 })
      await page.waitForTimeout(150)
      for (const problem of await auditPage(page, width === 390)) add(problem, `${link} @${width}`)
    }
    for (const error of errors.splice(0)) add(error, link)
    const hrefs = await page.locator('a[href^="/"]').evaluateAll((items) => items.map((item) => item.getAttribute('href')!))
    for (const href of hrefs) links.add(href.split('#')[0]!)
  }

  for (const path of paths) if (!path.includes(':')) await visit(path)
  // Tab nằm trên URL (`?tab=`) và trang chi tiết: link chỉ hiện sau khi đã mở trang cha, nên lặp tới khi không còn gì mới.
  const opened = new Map<string, number>()
  for (let round = 0; round < 4; round++) {
    for (const link of [...links]) {
      const path = patternOf(link)
      const tab = new URL(link, baseURL).searchParams.get('tab')
      if (!path || done.has(link) || (!path.includes(':') && !tab)) continue
      const key = tab ? `${path}?tab=${tab}` : path
      if ((opened.get(key) ?? 0) >= SAMPLES) continue
      opened.set(key, (opened.get(key) ?? 0) + 1)
      await visit(tab ? link : link.split('?')[0]!)
    }
  }
  await page.context().close()
  const missed = paths.filter((path) => path.includes(':') && !opened.has(path))
  if (missed.length > 0) test.info().annotations.push({ type: 'chưa có dữ liệu để mở', description: missed.join(', ') })
  const report = [...problems].map(([problem, where]) => `${problem}\n      ${where.length} chỗ: ${where.slice(0, 4).join(' ; ')}`)
  if (process.env.E2E_REPORT) (await import('node:fs')).writeFileSync(`${process.env.E2E_REPORT}/${test.info().title.replace(/\W+/g, '-')}.txt`, [`Đã mở ${done.size} trang. Chưa mở được: ${missed.join(', ')}`, ...report].join('\n'))
  expect(report.join('\n')).toBe('')
}

test.describe.configure({ timeout: 600_000 })

test('trang công khai', ({ browser, baseURL }) => walk(browser, baseURL!, PUBLIC))

test('khu thành viên', async ({ browser, baseURL }) =>
  walk(browser, baseURL!, await menuPaths('PORTAL_MENU', ['MEMBER']), async (page) => {
    await loginAsUser(page, MEMBER)
    await page.waitForURL(/\/portal/)
  }))

test('quản trị: trưởng ban', async ({ browser, baseURL }) =>
  walk(browser, baseURL!, await menuPaths('ADMIN_MENU', ['DEPARTMENT_MANAGER']), async (page) => {
    await loginAsUser(page, MANAGER)
    await page.waitForURL(/\/(portal|admin)/)
  }))

for (const [name, username, role] of [
  ['quản trị: Ban Chủ nhiệm', 'board', 'BOARD'],
  ['quản trị: Kỹ thuật', 'techadmin', 'TECH_ADMIN'],
] as const) {
  test(name, async ({ browser, baseURL }) => walk(browser, baseURL!, await menuPaths('ADMIN_MENU', [role]), (page) => loginAsAdmin(page, username)))
}

test('bật giảm chuyển động: nội dung hiện ngay, sang trang thì lên đầu ngay', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/about')
  await expect(page.locator('main h1')).toBeVisible()
  await expect(page.locator('html.rv-on')).toHaveCount(0)
  expect(await page.locator('main [data-rv]').evaluateAll((items) => items.every((item) => getComputedStyle(item).opacity !== '0'))).toBe(true)
  await page.evaluate('window.scrollTo({ top: 600, behavior: "instant" })')
  await page.evaluate('window.scrollTo({ top: 0 })')
  expect(await page.evaluate('window.scrollY')).toBe(0)
})
