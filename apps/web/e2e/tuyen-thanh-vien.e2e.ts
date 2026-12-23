import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const slug = `nop-don-${Date.now().toString(36)}`
const APPLY = `/recruitment/${slug}/apply`
const CONSENT = 'Mình đồng ý'
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
  const send = async (path: string, data: unknown) => {
    const response = await board.request.post(`/api${path}`, { data, headers: { origin: new URL(baseURL!).origin } })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()) as { id: string }
  }
  const { departments } = (await (await board.request.get('/api/public/about')).json()) as { departments: { id: string }[] }
  const departmentId = departments[0]!.id
  const round = await send('/admin/recruitment', {
    title: 'Đợt thử nộp đơn',
    slug,
    description: 'Mô tả đợt tuyển để thử',
    audience: 'Sinh viên UMT',
    requirements: 'Ham học hỏi',
    opensAt: inDays(-1),
    closesAt: inDays(5),
    resultsBy: inDays(9),
    departmentIds: [departmentId],
    questions: [
      { id: 'vi-sao', type: 'long_text', label: 'Vì sao bạn muốn gia nhập APC?', required: true, options: [] },
      { id: 'link', type: 'link', label: 'Link một sản phẩm bạn từng làm', required: false, options: [], departmentId },
      { id: 'ranh', type: 'multiple_choice', label: 'Bạn hay rảnh lúc nào?', required: true, options: [{ id: 'toi', label: 'Tối trong tuần' }, { id: 'thu-bay', label: 'Thứ Bảy' }], allowOther: true },
      { id: 'tu-tin', type: 'scale', label: 'Bạn tự tin code tới đâu?', required: false, options: [], lowLabel: 'Chưa biết gì cũng không sao', highLabel: 'Làm được sản phẩm' },
    ],
  })
  await send(`/admin/recruitment/${round.id}/status`, { status: 'OPEN' })
  await board.context().close()
})

async function fillInfo(page: Page, id: string) {
  await page.getByLabel('Họ và tên').fill('Bạn Thử Nộp Đơn')
  await page.getByLabel('Email sinh viên UMT').fill(`thu.${id}@st.umt.edu.vn`)
  await page.getByLabel('Mã số sinh viên').fill(`T${id}`)
  await page.getByLabel('Khóa', { exact: true }).selectOption({ index: 1 })
  await page.getByLabel('Ngành', { exact: true }).selectOption('Khoa học dữ liệu')
  await page.getByLabel('Số Zalo', { exact: true }).fill('0900 000 199')
  await page.locator('[name="desiredDepartmentId"]').first().check()
}

async function answerAll(page: Page) {
  await page.getByLabel('Vì sao bạn muốn gia nhập APC?').fill('Mình muốn học cùng mọi người.')
  await page.getByRole('checkbox', { name: 'Thứ Bảy' }).check()
}

for (const width of [1280, 390]) {
  test(`nộp đơn ở bề rộng ${width}: tải lại không mất chữ, nộp xong có mã, nộp lần nữa thì báo trùng`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const id = `${Date.now()}`.slice(-9) + width
    await page.goto(APPLY)
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
    await fillInfo(page, id)

    page.once('dialog', (dialog) => dialog.accept())
    await page.reload()
    await expect(page.getByLabel('Họ và tên')).toHaveValue('Bạn Thử Nộp Đơn')

    await page.getByRole('button', { name: 'Tiếp tục' }).click()
    await expect(page.getByRole('heading', { name: 'Vài câu hỏi cho bạn' })).toBeFocused()
    await answerAll(page)
    const send = page.getByRole('button', { name: 'Gửi đơn' })
    await expect(send).toBeDisabled()
    await page.getByRole('checkbox', { name: CONSENT }).check()
    await send.click()

    await expect(page.getByRole('heading', { name: 'Tụi mình đã nhận đơn của bạn!' })).toBeFocused()
    await expect(page.getByText(/^Có kết quả chậm nhất \d/)).toBeVisible()
    await expect(page.getByText('Zalo 0900 000 199')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Tụi mình đã nhận đơn của bạn!' })).toBeVisible()

    // Lần hai: báo trùng, chữ đã gõ còn nguyên.
    await page.goto('/')
    await page.goto(APPLY)
    await expect(page.getByLabel('Họ và tên')).toHaveValue('')
    await fillInfo(page, id)
    await page.getByRole('button', { name: 'Tiếp tục' }).click()
    await answerAll(page)
    await page.getByRole('checkbox', { name: CONSENT }).check()
    await send.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Không tạo thêm đơn mới' })).toBeFocused()
    await page.getByRole('button', { name: 'Quay lại' }).click()
    await expect(page.getByLabel('Mã số sinh viên')).toHaveValue(`T${id}`)
  })
}

test('email trường gõ sai: bấm một cái là sửa, MSSV tự điền khóa', async ({ page }) => {
  await page.goto(APPLY)
  const email = page.getByLabel('Email sinh viên UMT')
  await email.fill('ban.thu@st.umt.edu.vm')
  await page.getByLabel('Mã số sinh viên').fill('20220001')
  await expect(page.getByLabel('Khóa', { exact: true })).toHaveValue('Khóa 1')
  await page.getByRole('button', { name: 'Email trường có đuôi @st.umt.edu.vn. Bấm để sửa' }).click()
  await expect(email).toHaveValue('ban.thu@st.umt.edu.vn')
  await expect(email).toHaveAttribute('aria-invalid', 'false')
})

test('đợt đã đóng: ghi tên chờ nhắc rồi xóa tên', async ({ page }) => {
  // Không có đợt nào mở thì trang ghi tên mới hiện biểu mẫu.
  await page.route('**/api/public/recruitment-rounds**', (route) => (/recruitment-rounds(\?|$)/.test(route.request().url()) ? route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20 } }) : route.fallback()))
  await page.route('**/api/public/recruitment-rounds/dot-cu', (route) =>
    route.fulfill({ json: { id: 'r0', title: 'Đợt cũ', slug: 'dot-cu', status: 'CLOSED', opensAt: inDays(-20), closesAt: inDays(-2), allowUndecided: true, questions: [], departments: [] } }),
  )
  // Link của đợt đã cất thì về trang Gia nhập APC, không phải màn không tìm thấy.
  for (const path of ['/recruitment/dot-da-cat', '/recruitment/dot-da-cat/apply']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/recruitment$/)
    await expect(page.getByRole('main').getByRole('link', { name: 'Nhắc mình đợt sau' }).first()).toBeVisible()
  }
  await page.goto('/recruitment/dot-cu/apply')
  await expect(page.getByRole('heading', { name: 'Đợt tuyển này đã đóng rồi' })).toBeVisible()
  await page.getByRole('link', { name: 'Nhắc mình đợt sau' }).first().click()

  await page.getByRole('button', { name: 'Nhắc mình khi mở' }).click()
  await expect(page.getByLabel('Tên bạn')).toBeFocused()
  await page.getByLabel('Tên bạn').fill('Bạn Chờ Nhắc')
  await page.getByLabel('Số Zalo', { exact: true }).fill('0900000198')
  await page.getByRole('checkbox', { name: /Mình đồng ý/ }).check()
  await page.getByRole('button', { name: 'Nhắc mình khi mở' }).click()
  await expect(page.getByRole('heading', { name: 'Tụi mình đã ghi tên bạn rồi!' })).toBeVisible()
  await expect(page.getByText('0900 000 198')).toBeVisible()

  await page.getByRole('button', { name: 'Xóa tên mình khỏi danh sách nhắc' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Tụi mình đã xóa tên và số Zalo của bạn' })).toBeVisible()
  await expect(page.getByLabel('Tên bạn')).toHaveValue('')
})

test('link của đợt cũ trong khi có đợt đang mở thì tới thẳng đơn của đợt đang mở', async ({ page }) => {
  await page.route('**/api/public/recruitment-rounds/dot-cu', (route) =>
    route.fulfill({ json: { id: 'r0', title: 'Đợt cũ', slug: 'dot-cu', status: 'CLOSED', opensAt: inDays(-20), closesAt: inDays(-2), allowUndecided: true, questions: [], departments: [] } }),
  )
  await page.goto('/recruitment/dot-cu')
  await expect(page).toHaveURL(/\/recruitment$/)
  await page.goto('/recruitment/dot-cu/apply')
  await expect(page.getByLabel('Họ và tên')).toBeVisible()
  expect(page.url()).not.toContain('dot-cu')
})

test('thành viên đã đăng nhập thì được mời vào Portal, không thấy biểu mẫu', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto(APPLY)
  await expect(page.getByRole('heading', { name: 'Bạn ở trong APC rồi' })).toBeVisible()
  await expect(page.getByLabel('Họ và tên')).toHaveCount(0)
})
