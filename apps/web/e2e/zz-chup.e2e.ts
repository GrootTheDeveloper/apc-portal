import { expect, type Page, test } from '@playwright/test'
import { loginAsAdmin } from './helpers.js'

const RA = 'C:/apc-dem/tl/dem-2026-12-22/chup/don_them'
const tag = Date.now().toString(36)
const slug = `chup-${tag}`
const DAY = 86_400_000
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString()
let id = ''
test.describe.configure({ mode: 'serial' })
test.setTimeout(150_000)

async function snap(page: Page, name: string) {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
    await page.waitForTimeout(500)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    const inner = await page.evaluate(() => [...document.querySelectorAll('dialog[open] .admin-modal-body')].map((e) => e.scrollWidth - e.clientWidth))
    await page.screenshot({ path: `${RA}/${name}-${width}.png` })
    console.log(`${name}-${width} tràn ${over} trong hộp ${inner}`)
  }
  await page.setViewportSize({ width: 1280, height: 900 })
}
const watch = (page: Page) => {
  page.on('console', (m) => m.type() === 'error' && console.log('LỖI', m.text().slice(0, 200)))
  page.on('pageerror', (e) => console.log('VỠ', e.message))
}

test('chụp', async ({ page, browser, baseURL, context }) => {
  watch(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await context.route('https://zalo.me/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'Zalo' }))
  await loginAsAdmin(page, 'board')
  const headers = { origin: new URL(baseURL!).origin }
  const send = async (path: string, data: unknown) => {
    const r = await page.request.post(`/api${path}`, { data, headers })
    expect(r.ok(), await r.text()).toBe(true)
    return (await r.json()) as { id: string }
  }
  const { departments } = (await (await page.request.get('/api/public/about')).json()) as { departments: { id: string }[] }
  id = (await send('/admin/recruitment', { title: 'Đợt tuyển 2026-2027', slug, description: 'x', opensAt: inDays(-1), closesAt: inDays(8), departmentIds: departments.map((d) => d.id), questions: [{ id: 'v', type: 'long_text', label: 'Vì sao bạn muốn gia nhập APC?', required: false, options: [] }] })).id
  await send(`/admin/recruitment/${id}/status`, { status: 'OPEN' })
  for (const [i, name] of ['Hoàng Minh Tuấn', 'Lê Thảo Nguyên', 'Đoàn Gia Hân', 'Bành Quốc Việt', 'Tăng Ngọc Diệp', 'Vi Khánh Linh', 'Chử Đức Anh'].entries())
    await send('/public/recruitment-reminders', { fullName: name, phoneNumber: `09000003${10 + i}`, consent: true, source: i % 2 ? 'Ngày hội CLB' : 'Trang Gia nhập' })
  const url = `/admin/recruitment?roundId=${id}`

  await page.goto(url)
  await snap(page, 'e-bang-trong')
  await page.getByRole('button', { name: 'Việc khác với đợt tuyển' }).click()
  await page.getByRole('button', { name: 'Nhập đơn từ tệp' }).click()
  const d = (name: string, k: string, phone: string, at: string, consent = 'Mình đồng ý', ban = 'Mình chưa rõ') => [name, `${k}.${tag}@st.umt.edu.vn`, `${k.toUpperCase()}${tag}`.slice(0, 18), 'Khoa học dữ liệu', 'Năm 1', phone, ban, at, consent, 'Bạn bè rủ'].join('\t')
  const text = ['Họ và tên của bạn\tEmail trường\tMSSV\tNgành học\tBạn học năm mấy?\tSĐT (Zalo)\tBạn muốn vào ban nào?\tCompletion time\tMình đồng ý cho CLB xử lý dữ liệu của mình theo mô tả ở trên\tBạn biết APC từ đâu?',
    d('Trần Đức Huy', 'huy', '0900000211', '12/11/2026 09:00'), d('Trần Đức Huy', 'huy', '0900000211', '12/12/2026 09:00'),
    d('Lý Gia Bảo', 'bao', '0900000212', '12/10/2026 09:00'), d('Lý Gia Bảo', 'bao', '0900000212', '12/10/2026 19:00'),
    d('Mai Thanh Trúc', 'truc', '', '12/09/2026 08:00'), d('Đinh Hải Yến', 'yen', '0900000214', '12/08/2026 08:00', 'Không'),
    d('Tô Minh Khôi', 'khoi', '0900000215', '12/08/2026 08:00', 'Mình đồng ý', 'Ban Thể thao')].join('\n')
  await page.getByLabel('Hoặc dán bảng từ Excel').fill(text)
  await expect(page.getByText(/gồm 7 đơn/)).toBeVisible()
  await snap(page, 'e-nhap-1')
  await page.getByRole('button', { name: 'Xem trước' }).click()
  await page.getByRole('button', { name: /^Đổi sang/ }).click()
  await expect(page.getByRole('button', { name: /^Nhập 4 đơn/ })).toBeEnabled()
  await snap(page, 'e-nhap-2')
  await page.getByRole('button', { name: 'Nhập 4 đơn' }).click()
  await expect(page.getByRole('dialog', { name: 'Đã nhập xong' })).toBeVisible()
  await snap(page, 'e-nhap-3a')
  await page.getByRole('checkbox', { name: /Đã xóa biểu mẫu/ }).click()
  await snap(page, 'e-nhap-3b')
  await page.getByRole('button', { name: 'Mở mục Xét đơn' }).click()

  await page.getByRole('button', { name: 'Mời phỏng vấn' }).click()
  await page.getByLabel('Họ và tên').fill('Ngô Hà Vy')
  await page.getByLabel('Số Zalo').fill('0900 000 112')
  await page.getByLabel('Ban', { exact: true }).selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Thêm vào Phỏng vấn' }).click()
  await expect(page.getByRole('link', { name: /Nhắn Zalo/ })).toBeVisible()
  await snap(page, 'e-moi-xong')
  const link = /https?:\S+$/.exec(await page.getByRole('textbox', { name: 'Tin nhắn mời' }).inputValue())![0]
  await page.locator('dialog[open] .admin-actions').getByRole('button', { name: 'Đóng' }).click()
  await snap(page, 'e-bang')
  await page.getByRole('button', { name: 'Ngô Hà Vy' }).click()
  await snap(page, 'e-moi-lai')
  await page.goto(`${url}&edit=${id}&step=opened`)
  await expect(page.getByRole('button', { name: /^Nhắn \d+ bạn/ })).toBeVisible()
  await snap(page, 'e-da-mo')
  await page.getByRole('button', { name: /^Nhắn \d+ bạn/ }).click()
  await page.getByRole('link', { name: /Nhắn Zalo/ }).nth(1).click()
  await page.bringToFront()
  await snap(page, 'e-cho')

  const c = await browser.newContext({ baseURL })
  const g = await c.newPage()
  watch(g)
  await g.goto(link)
  await expect(g.getByText(/^Tụi mình mời bạn/)).toBeVisible()
  await snap(g, 'e-don-moi')
  await g.goto('/')
  await g.goto(link.replace(/#.*/, `#${'x'.repeat(22)}`))
  await expect(g.getByText(/không còn dùng được/)).toBeVisible()
  await snap(g, 'e-don-chet')

  await page.route('**/api/admin/recruitment?**', (r) => r.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 50 } }))
  await page.goto('/admin/recruitment')
  await expect(page.getByRole('button', { name: 'Nhắn tin' })).toBeVisible()
  await snap(page, 'e-chua-dot')
  await page.getByRole('button', { name: 'Nhắn tin' }).click()
  await snap(page, 'e-chua-dot-nhan')
})
