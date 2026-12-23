import { expect, type Page, test } from '@playwright/test'

import { noOverflow } from './helpers.js'

// Khách xem lại đơn, vé bằng một ô mã. Mỗi lượt chạy tự tạo đơn, vé mới nên chạy lại được.
const tag = Date.now().toString(36)

async function post<T>(page: Page, baseURL: string, path: string, data: unknown): Promise<T> {
  const response = await page.request.post(`/api${path}`, { data, headers: { origin: new URL(baseURL).origin } })
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

async function look(page: Page, code: string, email: string) {
  await page.getByLabel('Mã', { exact: true }).fill(code)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('main').getByRole('button', { name: 'Xem', exact: true }).click()
}

test('vé sự kiện trên điện thoại: gõ sai có một hộp báo, gõ mã có dấu cách vẫn ra vé, hủy chỗ thì hỏi lại', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const email = `ve.${tag}@example.com`
  const { registrationCode } = await post<{ registrationCode: string }>(page, baseURL!, '/public/events/event-upcoming/registrations', { fullName: 'Khách Xem Vé', email, studentId: `V${tag}`, consent: true })

  await page.goto('/events/registration-lookup')
  await expect(page).toHaveURL(/\/lookup$/)
  await look(page, 'AAAA BBBB CCCC', email)
  await expect(page.getByRole('main').getByRole('alert')).toContainText('chưa tìm thấy đơn hay vé nào khớp')
  // Chữ đã gõ còn nguyên để sửa.
  await expect(page.getByLabel('Email')).toHaveValue(email)

  await look(page, registrationCode.toLowerCase().replace(/(.{4})(?=.)/g, '$1 '), email)
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn vẫn được giữ' })).toBeVisible()
  await expect(page.getByText(registrationCode.replace(/(.{4})(?=.)/g, '$1 '))).toBeVisible()
  await expect(page.getByRole('link', { name: 'Thêm vào lịch' })).toHaveAttribute('href', /^https:\/\/calendar\.google\.com\//)
  // Mã và email không lên địa chỉ trang.
  await expect(page).toHaveURL(/\/lookup$/)
  await noOverflow(page)
  // Tải lại trang, hay đi xem chỗ khác rồi bấm Lùi, thì không phải gõ lại mã.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn vẫn được giữ' })).toBeVisible()
  await page.getByRole('contentinfo').getByRole('link', { name: 'Tin tức' }).click()
  await expect(page).toHaveURL(/\/news$/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn vẫn được giữ' })).toBeVisible()
  // Máy dùng chung: nửa tiếng sau người khác bấm Lùi thì chỉ thấy màn gõ mã trống, tải lại cũng vậy.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Tin tức' }).click()
  await expect(page).toHaveURL(/\/news$/)
  await page.clock.setFixedTime(Date.now() + 31 * 60_000)
  await page.goBack()
  await expect(page.getByLabel('Mã', { exact: true })).toHaveValue('')
  await page.clock.setFixedTime(Date.now())
  await page.reload()
  await expect(page.getByLabel('Mã', { exact: true })).toHaveValue('')
  await look(page, registrationCode, email)
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn vẫn được giữ' })).toBeVisible()

  await page.getByRole('button', { name: 'Hủy giữ chỗ' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Bạn muốn hủy chỗ này?' })
  await expect(dialog.getByRole('button', { name: 'Giữ lại chỗ' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'Hủy giữ chỗ' }).click()
  await dialog.getByRole('button', { name: 'Hủy giữ chỗ' }).click()
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn đã được hủy' })).toBeVisible()

  await page.getByRole('main').getByRole('link', { name: 'Nhập mã khác' }).click()
  await expect(page.getByLabel('Mã', { exact: true })).toHaveValue('')
  await look(page, registrationCode, email)
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn đã được hủy' })).toBeVisible()

  // Bấm lại link trên menu thì về màn gõ mã.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Xem lại đơn, vé' }).click()
  await expect(page.getByLabel('Mã', { exact: true })).toHaveValue('')
})

test('trọn luồng khách: từ danh sách tới vé, hủy ở Xem lại đơn vé, giữ lại thì có mã mới và mã cũ hết dùng', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const email = `giu-lai.${tag}@example.com`
  const main = page.getByRole('main')
  const take = async () => {
    await page.goto('/events')
    await main.locator('a[href="/events/event-upcoming"]').first().click()
    await main.getByRole('link', { name: 'Giữ chỗ cho mình' }).click()
    await page.getByLabel('Họ và tên').fill('Khách Giữ Lại')
    await page.getByLabel('Email').fill(email)
    await page.getByRole('button', { name: 'Đã đi làm' }).click()
    await page.getByRole('checkbox', { name: 'Mình đồng ý' }).check()
    await main.getByRole('button', { name: 'Giữ chỗ', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Bạn đã giữ được chỗ rồi!' })).toBeVisible()
    // Tải lại trang thì vé và mã vẫn còn.
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Bạn đã giữ được chỗ rồi!' })).toBeVisible()
    return (await main.getByText('Mã giữ chỗ', { exact: true }).locator('xpath=following-sibling::p').textContent())!
  }

  const first = await take()
  await page.goto('/lookup')
  await look(page, first, email)
  await page.getByRole('button', { name: 'Hủy giữ chỗ' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Hủy giữ chỗ' }).click()
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn đã được hủy' })).toBeVisible()
  await page.getByRole('link', { name: 'Xem buổi khác' }).click()
  await expect(page).toHaveURL(/\/events$/)

  const second = await take()
  expect(second).not.toBe(first)
  // Rời trang vé khi còn đang hỏi lại vé: không bị kéo ngược về.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/public/lookup', async (route) => {
    await held
    await route.fallback()
  })
  await page.reload()
  await page.getByRole('contentinfo').getByRole('link', { name: 'Gương mặt APC' }).click()
  await expect(page).toHaveURL(/\/people$/)
  const answered = page.waitForResponse('**/api/public/lookup')
  release()
  await answered
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/people$/)
  await page.unroute('**/api/public/lookup')
  await page.goto('/lookup')
  await look(page, first, email)
  await expect(main.getByRole('alert')).toContainText('chưa tìm thấy đơn hay vé nào khớp')
  await look(page, second, email)
  await expect(page.getByRole('heading', { name: 'Chỗ của bạn vẫn được giữ' })).toBeVisible()
})

test('lời mời vào CLB: nhận lời thì sang màn chào mừng, API báo 409 thì nói rõ và cho tải lại', async ({ page }) => {
  // Trạng thái đậu cần Ban Chủ nhiệm báo, nên giả phản hồi của API để thử riêng phần giao diện.
  const offer = {
    kind: 'APPLICATION',
    profileCode: '7K2F9MXD3HQ8',
    applicantName: 'Lê Ngọc Hân',
    roundTitle: 'Đợt thử',
    roundSlug: 'round-open',
    roundOpen: false,
    roundClosesAt: new Date(Date.now() - 86_400_000).toISOString(),
    resultsBy: null,
    firstMeetingAt: null,
    departmentName: 'Truyền thông',
    status: 'ACCEPTED',
    canWithdraw: false,
    replyDueAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    offerReply: null as string | null,
    interview: null,
  }
  await page.route('**/api/public/lookup', (route) => route.fulfill({ json: offer }))
  await page.route('**/api/public/applications/reply', (route) =>
    route.request().postDataJSON().reply === 'JOIN' ? route.fulfill({ json: { ...offer, offerReply: 'JOIN' } }) : route.fulfill({ status: 409, json: { error: 'conflict', message: 'Bạn đã trả lời lời mời này rồi.' } }),
  )
  await page.goto('/lookup')
  await look(page, offer.profileCode, 'han@st.umt.edu.vn')
  await expect(page.getByRole('heading', { name: 'Chúc mừng bạn đã đậu!' })).toBeVisible()
  await expect(page.getByText('Ban Truyền thông đang chờ Hân.')).toBeVisible()

  await page.getByRole('button', { name: 'Mình không tham gia được' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Bạn muốn từ chối lời mời?' })
  await dialog.getByRole('button', { name: 'Mình không tham gia' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Bạn đã trả lời lời mời này rồi.')
  await dialog.getByRole('button', { name: 'Tải lại' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Mình tham gia', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Chào mừng bạn đến với APC' })).toBeVisible()
})

test('trang Gia nhập: dẫn thẳng tới đơn của đợt đang mở, câu hỏi mở bằng bàn phím, không còn link giả', async ({ page }) => {
  await page.goto('/recruitment')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toContainText('với tụi mình.')
  await expect(main.getByRole('link', { name: 'Nộp đơn gia nhập APC' }).first()).toHaveAttribute('href', /^\/recruitment\/[^/]+\/apply$/)
  await expect(main.getByRole('link', { name: 'Xem lại đơn, vé' }).first()).toHaveAttribute('href', '/lookup')
  const question = main.locator('summary', { hasText: 'Nộp rồi muốn rút thì sao?' })
  await question.focus()
  await page.keyboard.press('Enter')
  await expect(main.getByText('rồi chọn Rút đơn', { exact: false })).toBeVisible()
  await expect(main.locator('a[href="#"], a[href="https://facebook.com"], a[href*="apc.club"]')).toHaveCount(0)
})
