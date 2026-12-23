/// <reference lib="dom" />
import { expect, type Locator, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Bốn việc hay làm nhất, làm trọn không chạm chuột: chỉ Tab, Shift Tab, Enter, phím cách, mũi tên, Esc và gõ chữ.

const tag = Date.now().toString(36)
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()

let board: Page
let origin: string
let departmentId: string

async function call<T = { id: string; slug: string }>(from: Page, method: string, path: string, data?: unknown): Promise<T> {
  const response = await from.request.fetch(`/api${path}`, { method, data, headers: { origin, 'idempotency-key': crypto.randomUUID() } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
  departmentId = (await call<{ departments: { id: string }[] }>(board, 'GET', '/public/about')).departments[0]!.id
})
test.afterAll(() => board.context().close())

/** Bấm Tab tới khi con trỏ đứng ở `target`; chỗ đứng phải nhìn thấy được trên màn. */
async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  await expect(target).toBeVisible()
  for (let step = 0; step < 80; step++) {
    if (await target.evaluate((element) => element === element.ownerDocument.activeElement)) {
      // Ô tròn, ô vuông tự vẽ nằm ẩn trong nhãn: chỗ người dùng nhìn thấy là nhãn.
      const onScreen = () =>
        target.evaluate((element) => {
          const { top, bottom, width } = (element.closest('label') ?? element).getBoundingClientRect()
          return width > 0 && bottom > 0 && top < window.innerHeight
        })
      await expect.poll(onScreen).toBe(true)
      return
    }
    await page.keyboard.press(key)
  }
  throw new Error(`Tab không tới được ${target}`)
}
async function press(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target)
  await page.keyboard.press(key)
}
async function type(page: Page, target: Locator, text: string) {
  await tabTo(page, target)
  await page.keyboard.type(text)
}
/** Chọn mục đầu tiên có giá trị bằng cách gõ chữ cái đầu của nó: hệ điều hành nào cũng đổi thẳng, còn mũi tên thì có nơi mở danh sách trước. */
async function choose(page: Page, select: Locator) {
  await tabTo(page, select)
  const first = (await select.locator('option:not([value=""])').first().textContent())!
  await page.keyboard.type(first.charAt(0))
  await expect(select).toHaveValue(first)
}
/** Tab đi hết một vòng mà con trỏ không ra khỏi hộp (được phép ghé thanh trình duyệt, lúc đó trang không có chỗ đứng). */
async function staysInside(page: Page, dialog: Locator, steps = 12) {
  for (let step = 0; step < steps; step++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((element) => element.contains(document.activeElement) || document.activeElement === document.body)).toBe(true)
  }
}

test('nộp đơn vào CLB', async ({ page }) => {
  const slug = `ban-phim-${tag}`
  const round = await call(board, 'POST', '/admin/recruitment', {
    title: 'Đợt thử bàn phím',
    slug,
    description: 'Mô tả đợt tuyển để thử',
    audience: 'Sinh viên UMT',
    requirements: 'Ham học hỏi',
    opensAt: inHours(-1),
    closesAt: inHours(48),
    departmentIds: [departmentId],
    questions: [
      { id: 'vi-sao', type: 'long_text', label: 'Vì sao bạn muốn gia nhập APC?', required: true, options: [] },
      { id: 'ranh', type: 'multiple_choice', label: 'Bạn hay rảnh lúc nào?', required: true, options: [{ id: 'toi', label: 'Tối trong tuần' }, { id: 'thu-bay', label: 'Thứ Bảy' }] },
      { id: 'tu-tin', type: 'scale', label: 'Bạn tự tin code tới đâu?', required: true, options: [] },
    ],
  })
  await call(board, 'POST', `/admin/recruitment/${round.id}/status`, { status: 'OPEN' })

  await page.goto(`/recruitment/${slug}/apply`)
  const next = page.getByRole('button', { name: 'Tiếp tục' })
  // Bỏ trống: con trỏ tới ô sai đầu tiên, lỗi được đọc cùng ô.
  await press(page, next)
  const name = page.getByLabel('Họ và tên')
  await expect(name).toBeFocused()
  await expect(name).toHaveAccessibleDescription(/họ và tên/)

  await type(page, name, 'Bạn Bàn Phím')
  await type(page, page.getByLabel('Email sinh viên UMT'), `phim.${tag}@st.umt.edu.vn`)
  await type(page, page.getByLabel('Mã số sinh viên'), `P${tag}`)
  const cohort = page.getByLabel('Khóa', { exact: true })
  await choose(page, cohort)
  await choose(page, page.getByLabel('Ngành', { exact: true }))
  await type(page, page.getByLabel('Số Zalo', { exact: true }), '0900000197')
  await press(page, page.locator('[name="desiredDepartmentId"]').first(), 'Space')
  await press(page, next)

  await expect(page.getByRole('heading', { name: 'Kể tụi mình nghe đôi chút về bạn' })).toBeFocused()
  await type(page, page.getByLabel('Vì sao bạn muốn gia nhập APC?'), 'Mình muốn học cùng mọi người.')
  await press(page, page.getByRole('checkbox', { name: 'Thứ Bảy' }), 'Space')
  await press(page, page.getByRole('radio', { name: '1' }), 'Space')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: '2' })).toBeChecked()
  await press(page, page.getByRole('checkbox', { name: 'Mình đồng ý' }), 'Space')
  await press(page, page.getByRole('button', { name: 'Gửi đơn' }))
  await expect(page.getByRole('heading', { name: 'Tụi mình đã nhận đơn của bạn!' })).toBeFocused()
})

test('giữ chỗ một buổi rồi hủy', async ({ page }) => {
  const event = await call(board, 'POST', '/admin/events', {
    title: `Buổi bàn phím ${tag}`,
    description: 'Buổi thử',
    eventType: 'Workshop',
    audience: 'PUBLIC',
    startAt: inHours(40),
    endAt: inHours(42),
    location: 'Phòng 502',
    capacity: 5,
    allowGuestRegistration: true,
  })
  await call(board, 'POST', `/admin/events/${event.id}/publish`)

  await page.goto(`/events/${event.slug}`)
  await expect(page.locator('main h1')).toBeVisible()
  // Link bỏ qua menu là chỗ Tab đầu tiên và đưa thẳng vào nội dung.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Bỏ qua menu' })).toBeFocused()
  await page.keyboard.press('Enter')
  await press(page, page.getByRole('main').getByRole('link', { name: 'Giữ chỗ cho mình' }))
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.locator('main h1')).toBeFocused()

  await type(page, page.getByLabel('Họ và tên'), 'Khách Bàn Phím')
  await type(page, page.getByLabel('Email'), `phim.${tag}@example.com`)
  await press(page, page.getByRole('button', { name: 'Đã đi làm' }), 'Space')
  await press(page, page.getByRole('checkbox', { name: 'Mình đồng ý' }), 'Space')
  await press(page, page.getByRole('main').getByRole('button', { name: 'Giữ chỗ', exact: true }))
  await expect(page.getByRole('heading', { name: 'Bạn đã giữ được chỗ rồi!' })).toBeVisible()

  const cancel = page.getByRole('button', { name: 'Hủy giữ chỗ' })
  await press(page, cancel)
  const ask = page.getByRole('alertdialog')
  await expect(ask.getByRole('button', { name: 'Giữ lại chỗ' })).toBeFocused()
  await staysInside(page, ask)
  await page.keyboard.press('Escape')
  await expect(ask).toBeHidden()
  await expect(cancel).toBeFocused()

  await page.keyboard.press('Enter')
  await press(page, ask.getByRole('button', { name: 'Hủy giữ chỗ' }))
  await expect(ask).toBeHidden()
  await expect(cancel).toHaveCount(0)
})

test('điểm danh rồi chốt', async () => {
  const event = await call(board, 'POST', '/admin/events', {
    title: `Điểm danh bàn phím ${tag}`,
    description: 'Buổi thử',
    eventType: 'Workshop',
    audience: 'PUBLIC',
    startAt: inHours(-1),
    endAt: inHours(2),
    location: 'Phòng 502',
    capacity: 40,
  })
  await call(board, 'POST', `/admin/events/${event.id}/publish`)
  for (const fullName of ['Thanh Tùng', 'Mai Chi']) await call(board, 'POST', `/admin/events/${event.id}/registrations`, { fullName, consent: true })

  await board.goto(`/admin/events/${event.id}/attendance`)
  const row = (name: string) => board.getByRole('group', { name: `Điểm danh ${name}` })
  await press(board, row('Mai Chi').getByRole('button', { name: 'Có mặt', exact: true }))
  // Ghi xong con trỏ vẫn đứng ở nút vừa bấm để đi tiếp.
  await expect(row('Mai Chi').getByRole('button', { name: 'Có mặt', exact: true })).toBeFocused()
  await press(board, row('Thanh Tùng').getByRole('button', { name: 'Vắng có phép', exact: true }), 'Space')
  await expect(board.getByRole('button', { name: 'Đã tới 1' })).toBeVisible()

  const show = board.getByRole('button', { name: 'Chiếu mã' })
  await press(board, show)
  const screen = board.getByRole('dialog', { name: 'Chiếu mã điểm danh' })
  await expect(screen.getByRole('button', { name: 'Đóng' })).toBeFocused()
  await staysInside(board, screen, 4)
  await board.keyboard.press('Escape')
  await expect(screen).toHaveCount(0)
  await expect(show).toBeFocused()

  await press(board, board.getByRole('button', { name: 'Chốt điểm danh' }))
  const finalize = board.getByRole('dialog', { name: /^Chốt điểm danh/ })
  await staysInside(board, finalize, 6)
  await press(board, finalize.getByRole('button', { name: 'Chốt buổi' }))
  await expect(board.getByRole('heading', { name: /^Đã chốt lúc/ })).toBeVisible()
})

test('xét đơn: mở, ghi chú, chốt kết quả, đóng về đúng chỗ', async ({ page }) => {
  const slug = `xet-phim-${tag}`
  const round = await call(board, 'POST', '/admin/recruitment', {
    title: `Đợt xét bàn phím ${tag}`,
    slug,
    description: 'Mô tả đợt tuyển để thử',
    audience: 'Sinh viên UMT',
    requirements: 'Ham học hỏi',
    opensAt: inHours(-1),
    closesAt: inHours(48),
    departmentIds: [departmentId],
    questions: [],
  })
  await call(board, 'POST', `/admin/recruitment/${round.id}/status`, { status: 'OPEN' })
  for (const [index, applicantName] of ['Ứng Viên Phím Một', 'Ứng Viên Phím Hai'].entries()) {
    await call(page, 'POST', `/public/recruitment-rounds/${slug}/applications`, {
      applicantName,
      applicantEmail: `xp${index}.${tag}@st.umt.edu.vn`,
      studentId: `X${index}${tag}`,
      cohort: 'Khóa 5',
      major: 'Công nghệ thông tin',
      phoneNumber: `090000021${index}`,
      desiredDepartmentId: departmentId,
      answers: {},
      consent: true,
    })
  }

  await board.goto(`/admin/recruitment?roundId=${round.id}`)
  const link = board.getByRole('link', { name: 'Ứng Viên Phím Một' })
  await press(board, link)
  const modal = board.getByRole('dialog', { name: 'Ứng Viên Phím Một' })
  await expect(modal).toBeVisible()
  await staysInside(board, modal, 40)
  await type(board, modal.getByLabel('Ghi chú chung'), 'Nói chuyện tốt')
  await expect(modal.getByText('Đã tự lưu, bạn sửa lần cuối')).toBeVisible()

  const reject = modal.getByRole('button', { name: 'Không nhận', exact: true })
  await press(board, reject)
  const decide = board.getByRole('dialog', { name: 'Chốt kết quả cho Ứng Viên Phím Một' })
  await expect(decide).toBeVisible()
  // Esc chỉ đóng hộp trên cùng, con trỏ về lại nút vừa bấm.
  await staysInside(board, decide)
  await board.keyboard.press('Escape')
  await expect(decide).toHaveCount(0)
  await expect(reject).toBeFocused()
  await board.keyboard.press('Enter')
  await press(board, decide.getByRole('button', { name: 'Chốt kết quả' }))
  await expect(decide).toHaveCount(0)

  // Hộp báo xong (nếu có) và hộp đơn đều đóng được bằng Esc.
  while ((await board.locator('dialog[open]').count()) > 0) {
    await board.keyboard.press('Escape')
    await board.waitForTimeout(200)
  }
  await expect(board).toHaveURL(new RegExp(`/admin/recruitment\\?roundId=${round.id}`))
  // Đơn vừa chốt đã rời khỏi bảng, con trỏ đi tiếp được từ chỗ cũ chứ không về đầu trang.
  await expect(link).toHaveCount(0)
  const marked = board.waitForResponse((response) => response.url().endsWith('/status') && response.request().method() === 'POST')
  await press(board, board.getByRole('link', { name: 'Ứng Viên Phím Hai' }))
  await expect(board.getByRole('dialog', { name: 'Ứng Viên Phím Hai' })).toBeVisible()
  await marked
  await board.keyboard.press('Escape')
  // Đơn vừa mở lần đầu sang cột Đang xem, con trỏ đi theo sang đó.
  await expect(board.getByRole('region', { name: /^Đang xem/ }).getByRole('link', { name: 'Ứng Viên Phím Hai' })).toBeFocused()
})

test('lỗi của ô được đọc cùng ô, kể cả khi dòng lỗi nằm ngoài nhãn', async () => {
  for (const [path, submit] of [
    ['/admin/documents/upload', 'Tải lên'],
    ['/admin/members/new', 'Thêm bạn này'],
  ] as const) {
    await board.goto(path)
    const dialog = board.getByRole('dialog')
    await press(board, dialog.getByRole('button', { name: submit, exact: true }))
    await expect(dialog.getByRole('alert').first()).toBeVisible()
    const wrong = dialog.locator('[aria-invalid="true"]')
    await expect(wrong.first()).toBeFocused()
    for (const field of await wrong.all()) {
      const read = await field.evaluate((element) => {
        const described = (element.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join('')
        const group = element.closest('fieldset[aria-describedby]')?.getAttribute('aria-describedby') ?? ''
        return described + (element.closest('label')?.querySelector('[data-field-error]')?.textContent ?? '') + (document.getElementById(group)?.textContent ?? '')
      })
      expect(read, `${path}: ${await field.getAttribute('name')}`).not.toBe('')
    }
  }
})
