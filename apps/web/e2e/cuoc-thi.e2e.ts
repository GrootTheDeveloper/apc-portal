import { type APIResponse, expect, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Một cuộc thi từ lúc đăng ký tới lúc xem điểm. Mỗi lượt tự tạo cuộc thi riêng nên chạy lại được.
const tag = Date.now().toString(36)
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const fits = (page: Page) => page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')

let board: Page
let origin: string

async function call<T>(method: string, path: string, data?: unknown): Promise<T> {
  const response: APIResponse = await board.request.fetch(`/api${path}`, { method, data, headers: { origin } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

async function createContest(name: string, times: Record<string, string>) {
  const event = await call<{ id: string; slug: string; title: string }>('POST', '/admin/events', {
    title: `${name} ${tag} 7`, description: 'Cuộc thi thử', eventType: 'Cuộc thi', audience: 'PUBLIC', allowGuestRegistration: true, location: 'Phòng máy 501', ...times,
  })
  await call('POST', `/admin/events/${event.id}/publish`)
  return event
}

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  origin = new URL(baseURL!).origin
  board = await (await browser.newContext({ baseURL })).newPage()
  await loginAsAdmin(board, 'board')
})
test.afterAll(() => board.context().close())

test('khách đăng ký thi trên điện thoại, xem lại, sửa, hủy rồi đăng ký lại', async ({ page }) => {
  const contest = await createContest('Thi thử', { qualifierStartAt: inHours(240), qualifierEndAt: inHours(243), startAt: inHours(720), endAt: inHours(723), registrationClosesAt: inHours(120) })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/contests/${contest.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('lần 7.')
  expect(await fits(page)).toBe(true)
  await page.getByRole('link', { name: 'Đăng ký thi' }).first().click()

  await expect(page.getByRole('heading', { name: 'Đăng ký dự thi' })).toBeVisible()
  const main = page.getByRole('main')
  const submit = main.getByRole('button', { name: 'Đăng ký thi' })
  await expect(submit).toBeDisabled()
  await main.getByLabel('Mình đồng ý', { exact: true }).check()
  await submit.click()
  await expect(main.getByLabel('Họ và tên')).toBeFocused()
  await main.getByLabel('Họ và tên').fill('Trương Nhã Kỳ')
  await main.getByLabel('MSSV').fill('20260188')
  await expect(main.getByLabel('Khóa', { exact: true })).toHaveValue('Khóa 5')
  await main.getByLabel('Khoa', { exact: true }).selectOption('Công nghệ')
  await main.getByLabel('Email sinh viên UMT').fill(`ky.${tag}@gmail.com`)
  await main.getByLabel('Số Zalo').fill('0900 000 188')
  await submit.click()
  await expect(main.getByLabel('Email sinh viên UMT')).toBeFocused()
  await main.getByLabel('Email sinh viên UMT').fill(`ky.${tag}@st.umt.edu.vn`)
  expect(await fits(page)).toBe(true)
  await submit.click()

  await expect(page.getByRole('heading', { name: 'Tụi mình đã nhận đăng ký của bạn!' })).toBeVisible()
  await expect(main.getByText('Nhã Kỳ đã có tên trong danh sách vòng sơ loại', { exact: false })).toBeVisible()
  await main.getByRole('button', { name: 'Xem lại đăng ký' }).click()
  await expect(main.getByText('Tài khoản UMTOJ: đang chờ cấp')).toBeVisible()

  await main.getByRole('button', { name: 'Sửa' }).click()
  await main.getByLabel('Khoa', { exact: true }).selectOption('Khoa khác')
  await main.getByLabel('Tên khoa của bạn').fill('Luật')
  await main.getByRole('button', { name: 'Lưu' }).click()
  await expect(main.getByText('Khóa 5, Luật')).toBeVisible()
  expect(await fits(page)).toBe(true)

  await main.getByRole('button', { name: 'Hủy đăng ký' }).click()
  await page.getByRole('alertdialog', { name: 'Bạn muốn hủy đăng ký?' }).getByRole('button', { name: 'Hủy đăng ký' }).click()
  await expect(page.getByRole('heading', { name: 'Bạn đã hủy đăng ký' })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Đăng ký lại' })).toHaveAttribute('href', `/events/${contest.slug}/register`)
})

test('nhập điểm, chọn giải, báo kết quả, cấp giấy; web chỉ hiện tên bạn đã đồng ý', async ({ page }) => {
  test.setTimeout(120_000)
  const contest = await createContest('Có điểm', { qualifierStartAt: inHours(-240), qualifierEndAt: inHours(-237), startAt: inHours(-2), endAt: inHours(1) })
  const people = [
    { fullName: 'Đoàn Minh Khôi', judgeAccount: 'khoi7', publicName: true },
    { fullName: 'Lâm Hữu Đạt', judgeAccount: 'dat7', publicName: false },
  ]
  const codes: string[] = []
  for (const [index, person] of people.entries()) {
    const made = await call<{ registrationCode: string }>('POST', `/public/events/${contest.slug}/registrations`, {
      ...person, email: `${person.judgeAccount}.${tag}@st.umt.edu.vn`, studentId: `C${index}${tag}`, cohort: 'Khóa 4', faculty: 'Công nghệ', phoneNumber: '0900 000 199', consent: true, allowPhoto: false,
    })
    codes.push(made.registrationCode)
  }

  await board.goto(`/admin/events/${contest.id}/results`)
  const main = board.getByRole('main')
  const csv = (rows: string) => ({ name: 'diem.csv', mimeType: 'text/csv', buffer: Buffer.from(`Tài khoản,Điểm,Thời gian\n${rows}`) })
  await main.getByRole('button', { name: 'Nhập điểm', exact: true }).first().click()
  await board.getByLabel('Tệp điểm').setInputFiles(csv('khoi7,300,1:10:00\ndat7,280,1:20:00\nla7,10,0:10:00'))
  await expect(board.getByText('Có 2 dòng đã khớp và 1 dòng chưa khớp.', { exact: false })).toBeVisible()
  await expect(board.getByRole('button', { name: 'Sơ loại' })).toHaveAttribute('aria-pressed', 'true')
  await board.getByRole('button', { name: 'Nhập 2 dòng' }).click()
  await main.getByRole('button', { name: 'Nhập điểm chung kết' }).click()
  await board.getByLabel('Tệp điểm').setInputFiles(csv('khoi7,334,2:00:00\ndat7,241,2:10:00'))
  await board.getByRole('button', { name: 'Nhập 2 dòng' }).click()
  await expect(main.getByRole('region', { name: 'Bảng xếp hạng' })).toContainText('634')

  for (const [prize, name] of [['Nhất', 'Đoàn Minh Khôi'], ['Nhì', 'Lâm Hữu Đạt']] as const) {
    await main.getByRole('button', { name: `Chọn người đạt giải ${prize}` }).click()
    const picker = board.getByRole('dialog', { name: `Chọn người đạt giải ${prize}` })
    await picker.getByRole('checkbox', { name: new RegExp(name) }).check()
    await picker.getByRole('button', { name: 'Lưu giải' }).click()
    await expect(picker).toHaveCount(0)
  }

  // Chưa báo thì web chưa có giải nào.
  await page.goto(`/contests/${contest.slug}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Kết quả' })).toHaveCount(0)

  await main.getByRole('button', { name: 'Báo kết quả' }).click()
  const publish = board.getByRole('dialog', { name: 'Báo kết quả?' })
  await expect(publish.getByText('Giải Ba hiện chưa có người đạt giải.')).toBeVisible()
  await publish.getByRole('button', { name: 'Vẫn thông báo' }).click()
  await expect(publish).toHaveCount(0)
  await main.getByRole('button', { name: 'Cấp giấy', exact: true }).click()
  await board.getByRole('button', { name: 'Cấp 2 giấy' }).click()
  await expect(main.getByRole('button', { name: 'Cấp lại giấy' })).toBeVisible()

  await page.reload()
  const results = page.getByRole('region', { name: 'Kết quả' })
  await expect(results).toContainText('Đoàn Minh Khôi')
  await expect(results).toContainText('521 điểm')
  await expect(results).not.toContainText('Lâm Hữu Đạt')

  // Bạn giải Nhì xem điểm rồi cho hiện tên.
  await page.getByRole('link', { name: 'Xem điểm của mình' }).first().click()
  await page.getByLabel('Mã', { exact: true }).fill(codes[1]!)
  await page.getByLabel('Email').fill(`dat7.${tag}@st.umt.edu.vn`)
  await page.getByRole('main').getByRole('button', { name: 'Xem', exact: true }).click()
  await expect(page.getByText('Hạng 2, giải Nhì')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Tải giấy' })).toBeVisible()
  await page.getByRole('checkbox', { name: /^Cho hiện tên và khóa/ }).click()
  await expect(page.getByRole('checkbox', { name: /^Cho hiện tên và khóa/ })).toBeChecked()
  await page.getByRole('link', { name: 'Xem kết quả cuộc thi' }).click()
  await expect(page.getByRole('region', { name: 'Kết quả' })).toContainText('Lâm Hữu Đạt')
})
