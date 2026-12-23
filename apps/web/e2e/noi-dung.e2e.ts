import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

// Bảng tin, bài viết, thiết lập website: bấm thật như người dùng. Cả tệp đăng nhập `board` một lần vì mã 2 lớp không dùng lại được.

const tag = Date.now().toString(36)
let board: Page
let member: Page
let origin: string

async function call<T = { id: string }>(page: Page, method: string, path: string, data?: unknown): Promise<T> {
  const response = await page.request.fetch(`/api${path}`, { method, data, headers: { origin } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json().catch(() => undefined)) as T
}

/** Máy chủ làm xong rồi mà câu trả lời rớt giữa đường, chỉ lần đầu. */
async function loseAnswerOnce(page: Page, url: string, method: string) {
  let lost = false
  await page.route(url, async (route) => {
    if (lost || route.request().method() !== method) return route.fallback()
    lost = true
    await route.fetch()
    await route.abort('connectionreset')
  })
}

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
  member = await (await browser.newContext({ baseURL })).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)
})
test.afterAll(async () => {
  await board.context().close()
  await member.context().close()
})

test('trả lời một câu trả lời thì đúng người đó được báo; đang mở bài mà bấm chuông thì thấy bình luận mới', async () => {
  const post = await call(board, 'POST', '/portal/feed', { audience: 'ALL', body: `Hỏi đáp ${tag}` })
  const root = await call(member, 'POST', `/portal/feed/${post.id}/comments`, { body: 'Mấy giờ ạ?' })
  await call(board, 'POST', `/portal/feed/${post.id}/comments`, { body: 'Bảy giờ tối nha', parentId: root.id })
  await board.goto(`/portal/feed?post=${post.id}`)
  await expect(board.getByText('Bảy giờ tối nha')).toBeVisible()

  await member.goto(`/portal/feed?post=${post.id}`)
  await member.getByRole('listitem').filter({ hasText: /Bảy giờ tối nha/ }).getByRole('button', { name: /^Trả lời bình luận của/ }).last().click()
  await member.getByLabel(/^Trả lời (?!bình luận)/).fill(`Dạ em tới ${tag}`)
  await member.getByLabel(/^Trả lời (?!bình luận)/).press('Enter')
  await expect(member.getByText(`Dạ em tới ${tag}`)).toBeVisible()

  await board.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await board.getByRole('button', { name: /^Thông báo/ }).click()
  await board.getByRole('dialog', { name: 'Thông báo' }).getByRole('link', { name: new RegExp(`Dạ em tới ${tag}`) }).click()
  await expect(board.locator('article').getByText(`Dạ em tới ${tag}`)).toBeVisible()
})

test('bấm thích lúc rớt mạng rồi bấm lại thì vẫn là thích', async () => {
  const post = await call(board, 'POST', '/portal/feed', { audience: 'ALL', body: `Rớt mạng ${tag}` })
  await loseAnswerOnce(member, `**/api/portal/feed/${post.id}/like`, 'POST')
  await member.goto(`/portal/feed?post=${post.id}`)
  const heart = member.getByRole('button', { name: /^Thích bài viết/ })
  await heart.click()
  await expect(member.getByRole('alert')).toBeVisible()
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  const answered = member.waitForResponse((res) => res.url().endsWith('/like'))
  await heart.click()
  await answered
  await member.reload()
  await expect(heart).toHaveAccessibleName('Thích bài viết, 1 lượt thích')
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
})

test('trưởng ban đăng thông báo nội bộ cho ban mình, đăng xong không còn chỗ nào chờ đưa lên', async ({ browser, baseURL }) => {
  const manager = await (await browser.newContext({ baseURL })).newPage()
  await loginAsUser(manager, 'manager.a')
  await manager.waitForURL((url) => url.pathname !== '/login')
  await manager.goto('/admin/content/posts/new')
  await manager.getByLabel('Tiêu đề bài viết').fill(`Họp ban ${tag}`)
  await manager.getByLabel('Nội dung bài viết').fill('Tối thứ Sáu ban mình họp nhé.')
  await manager.getByLabel('Câu mở đầu').fill('Tối thứ Sáu ban mình họp.')
  await manager.getByText('Thêm tùy chọn').click()
  await manager.getByLabel('Chỉ thành viên, ở mục Thông báo').check()
  await expect(manager.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  await manager.getByRole('button', { name: 'Đăng bài' }).click()
  await manager.getByRole('dialog', { name: 'Đăng bài' }).getByRole('button', { name: 'Đăng bài' }).click()
  await expect(manager.getByText('Thành viên đang đọc đúng bản này rồi.')).toBeVisible()
  await manager.context().close()

  await member.goto('/portal/announcements')
  await expect(member.getByRole('link', { name: new RegExp(`Họp ban ${tag}`) })).toBeVisible()
})

test('Thiết lập: đưa lên web rồi đổi ngày hết nhiệm kỳ, đổi xong sửa tiếp, không bị báo có người khác vừa sửa', async () => {
  const saved = () => board.waitForResponse((res) => res.url().endsWith('/api/admin/website/pages/settings') && res.request().method() === 'PUT')
  await board.goto('/admin/website/settings')
  const place = board.getByLabel('Chỗ sinh hoạt')
  const original = await place.inputValue()
  let put = saved()
  await place.fill(`${original} tầng 5`)
  expect((await put).status()).toBe(200)
  await board.getByRole('button', { name: 'Đưa lên web' }).click()
  await board.getByRole('dialog', { name: 'Đưa lên web' }).getByRole('button', { name: 'Đưa lên web' }).click()
  await board.getByRole('dialog', { name: 'Đã đưa lên web' }).getByRole('button', { name: 'Đóng', exact: true }).last().click()

  await board.getByRole('button', { name: 'Đổi ngày' }).click()
  const term = board.getByRole('dialog', { name: 'Hết nhiệm kỳ' })
  await term.getByLabel('Ngày cuối của nhiệm kỳ').fill('2027-06-02')
  await term.getByRole('button', { name: 'Lưu' }).click()
  await expect(board.getByText('dừng ngày 02/06/2027', { exact: false })).toBeVisible()
  await expect(term).toBeHidden()

  put = saved()
  await place.fill(original)
  expect((await put).status()).toBe(200)
  await board.getByRole('button', { name: 'Đưa lên web' }).click()
  await board.getByRole('dialog', { name: 'Đưa lên web' }).getByRole('button', { name: 'Đưa lên web' }).click()
  await expect(board.getByRole('dialog', { name: 'Đã đưa lên web' })).toBeVisible()
})

test('sửa website, dự án lúc mạng rớt câu trả lời: gõ tiếp vẫn lưu được, không bị báo có người khác vừa sửa', async () => {
  await loseAnswerOnce(board, '**/api/admin/website/pages/about', 'PUT')
  await board.goto('/admin/website/edit/about')
  await board.getByRole('button', { name: 'Đầu trang', exact: true }).click()
  const title = board.getByLabel('Tiêu đề', { exact: true })
  const original = await title.inputValue()
  await title.fill(`Một ${tag} `)
  await expect(board.getByRole('alert')).toBeVisible()
  await title.fill(`Hai ${tag}`)
  await expect(board.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  const put = board.waitForResponse((res) => res.url().endsWith('/api/admin/website/pages/about') && res.request().method() === 'PUT')
  await title.fill(original)
  expect((await put).status()).toBe(200)

  const project = await call(board, 'POST', '/admin/content/projects', { title: `Dự án rớt mạng ${tag}` })
  await loseAnswerOnce(board, `**/api/admin/content/projects/${project.id}`, 'PATCH')
  await board.goto(`/admin/content/projects/${project.id}`)
  const summary = board.getByLabel('Một câu cho thẻ dự án')
  await summary.fill('Câu một')
  await expect(board.getByRole('alert')).toBeVisible()
  await summary.fill('Câu hai')
  await expect(board.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  expect((await call<{ summary: string }>(board, 'GET', `/admin/content/projects/${project.id}`)).summary).toBe('Câu hai')
})

test('mạng chập chờn mà máy không báo mất mạng: ngừng gõ rồi trang vẫn tự lưu nốt', async () => {
  const post = await call(board, 'POST', '/admin/content/posts', { title: `Bài chập chờn ${tag}`, category: 'Tin CLB', scope: 'PUBLIC' })
  let lost = 0
  await board.route(`**/api/admin/content/posts/${post.id}`, (route) => (route.request().method() === 'PATCH' && lost++ === 0 ? route.abort() : route.fallback()))
  await board.goto(`/admin/content/posts/${post.id}`)
  await board.getByLabel('Câu mở đầu').fill('Câu cuối cùng')
  await expect(board.getByRole('alert')).toContainText('Khi có mạng lại, tụi mình sẽ lưu tiếp.')
  await expect(board.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible({ timeout: 20_000 })
  expect((await call<{ summary: string }>(board, 'GET', `/admin/content/posts/${post.id}`)).summary).toBe('Câu cuối cùng')
})

test('bản rớt mạng gửi lại thì bị từ chối: tự lưu đi tiếp tới chữ đã sửa', async () => {
  const post = await call(board, 'POST', '/admin/content/posts', { title: `Bài sai ô ${tag}`, category: 'Tin CLB', scope: 'PUBLIC' })
  let sent = 0
  await board.route(`**/api/admin/content/posts/${post.id}`, (route) => {
    if (route.request().method() !== 'PATCH' || ++sent > 2) return route.fallback()
    return sent === 1 ? route.abort() : route.fulfill({ status: 422, json: { error: 'validation', message: 'Bản này sai.', issues: [] } })
  })
  await board.goto(`/admin/content/posts/${post.id}`)
  await board.getByLabel('Câu mở đầu').fill('Bản sai')
  await expect(board.getByRole('alert')).toBeVisible()
  await board.getByLabel('Câu mở đầu').fill('Bản đã sửa')
  await expect(board.getByText(/Đã lưu \d\d:\d\d/)).toBeVisible()
  expect((await call<{ summary: string }>(board, 'GET', `/admin/content/posts/${post.id}`)).summary).toBe('Bản đã sửa')
})
