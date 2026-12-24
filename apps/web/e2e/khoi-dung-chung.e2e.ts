/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, noOverflow } from './helpers.js'

// Trang /admin/ui chỉ có ở bản phát triển. Cả tệp đăng nhập `board` một lần vì mã 2 lớp không dùng lại được.
test.describe.configure({ mode: 'serial' })

let page: Page
let available = false
test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const context = await browser.newContext({ baseURL, permissions: ['clipboard-read', 'clipboard-write'], reducedMotion: 'reduce' }) // cuộn mượt làm danh sách vừa mở đóng lại
  page = await context.newPage()
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/ui')
  available = await page.getByRole('heading', { name: 'Khối dùng chung' }).waitFor({ state: 'attached', timeout: 15_000 }).then(() => true, () => false)
})
test.beforeEach(async () => {
  test.skip(!available, 'Bản build không có trang xem thử')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/admin/ui')
})
test.afterAll(() => page.context().close())

const clipboard = () => page.evaluate(() => navigator.clipboard.readText())

test('nút Thao tác: Esc đóng và trả con trỏ về nút; mở hộp từ đây, đóng hộp cũng về lại nút', async () => {
  const button = page.getByRole('button', { name: 'Thao tác', exact: true })
  const edit = page.getByRole('button', { name: 'Sửa thông tin' })
  await button.press('Enter')
  await expect(edit).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(edit).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(edit).toBeHidden()
  await expect(button).toBeFocused()

  await button.press('Enter')
  await edit.click()
  const modal = page.getByRole('dialog', { name: 'Sửa hồ sơ' })
  await expect(modal.getByLabel('Họ và tên')).toBeFocused()
  await modal.getByRole('button', { name: 'Quay lại' }).click()
  await expect(modal).toHaveCount(0)
  await expect(button).toBeFocused()
})

test('tab và ô năm nằm trên URL; ô tìm tự lọc, đổi bộ lọc thì bỏ dấu dòng không còn thấy', async () => {
  const tabs = page.getByRole('navigation', { name: 'Mục thử' })
  await expect(tabs.getByRole('link', { name: 'Xét đơn 12' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('link', { name: 'Báo kết quả' }).click()
  await expect(page).toHaveURL(/\?tab=results$/)
  await expect(tabs.locator('[aria-current]')).toHaveText('Báo kết quả')
  await page.getByLabel('Năm học').selectOption('2024')
  await expect(page).toHaveURL(/year=2024/)

  await page.getByLabel('Hồ Gia Long').check()
  await page.getByLabel('Đinh Ngọc Vy').check()
  const bar = page.getByRole('region', { name: 'Việc với các dòng đang chọn' })
  await expect(bar.getByRole('status')).toHaveText('Đang chọn 2 bạn')
  await page.getByLabel('Tìm theo tên').fill('long')
  await expect(page).toHaveURL(/q=long/)
  await expect(bar.getByRole('status')).toHaveText('Đang chọn 1 bạn')
  await bar.getByRole('button', { name: 'Bỏ chọn' }).click()
  await expect(bar).toHaveCount(0)
})

test('lời báo có nút phụ, tự ẩn sau vài giây, bấm dấu X thì tắt ngay', async () => {
  await page.getByRole('button', { name: 'Cất bài' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã cất bài viết' })).toBeAttached()
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  const toast = page.locator('.toast')
  await expect(toast).toContainText('Đã lấy lại bài viết')
  await page.mouse.move(0, 0)
  await expect(toast).toHaveCount(0)
  await page.getByRole('button', { name: 'Cất bài' }).click()
  await toast.getByRole('button', { name: 'Đóng lời báo' }).click()
  await expect(toast).toHaveCount(0, { timeout: 1000 })
})

test('lời báo có nút phụ: phím Tab tới thẳng nút, Shift Tab về chỗ cũ, trình đọc màn hình biết có nút', async () => {
  const source = page.getByRole('button', { name: 'Cất bài' })
  await source.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'Bấm Tab để tới nút Hoàn tác' })).toBeAttached()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Hoàn tác' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(source).toBeFocused()
  await source.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('.toast')).toContainText('Đã lấy lại bài viết')
  await expect(source).toBeFocused()
})

test('đang gửi thì Esc không đóng hộp xác nhận, xong mới tự đóng', async () => {
  await page.getByRole('button', { name: 'Hủy buổi' }).first().click()
  const dialog = page.getByRole('alertdialog', { name: 'Hủy buổi Workshop Git?' })
  await dialog.getByLabel('Lý do').fill('Phòng bị trùng lịch')
  await dialog.getByRole('button', { name: 'Hủy và báo 28 bạn' }).click()
  await expect(dialog.getByRole('button', { name: 'Đang xử lý…' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog.getByRole('button', { name: 'Đang xử lý…' })).toBeVisible()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.toast')).toContainText('Đã hủy buổi')
})

test('chép tin đã sửa; Nhắn Zalo chép tin rồi mở khung chat', async () => {
  const text = page.getByLabel('Tin cho nhóm Zalo')
  await text.fill('Tin đã sửa')
  await page.getByRole('button', { name: 'Chép tin cho nhóm' }).click()
  await expect(page.getByRole('button', { name: 'Đã chép tin' })).toBeVisible()
  expect(await clipboard()).toBe('Tin đã sửa')

  await page.context().route('https://zalo.me/**', (route) => route.fulfill({ body: 'zalo' }))
  const [chat] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: /^Nhắn Zalo/ }).click()])
  await expect(chat).toHaveURL('https://zalo.me/0900000180')
  await chat.close()
  await page.bringToFront()
  expect(await clipboard()).toBe('Chào Long, tụi mình mời bạn phỏng vấn.')
})

test('không chép được thì chỉ cách chép tay, không báo nhầm là đã chép', async () => {
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.getByRole('button', { name: 'Chép tin cho nhóm' }).click()
  await expect(page.getByText('bạn chép tay giúp nhé', { exact: false })).toBeVisible()
  await expect(page.getByLabel('Tin cho nhóm Zalo')).toBeFocused()
})

test('tự lưu: đưa lên web luôn gồm chữ vừa gõ; lưu hỏng thì nói vì sao; trùng thì dừng', async () => {
  await page.goto('/admin/ui?tab=compose')
  const text = page.getByLabel('Câu mở đầu')
  await text.fill('Bản mới')
  await expect(page.getByText(/Đã lưu \d\d:\d\d$/)).toBeVisible()

  await text.fill('Bản mới nhất')
  await page.getByRole('button', { name: 'Đưa lên web' }).click()
  const confirm = page.getByRole('dialog', { name: 'Đưa lên web' })
  await expect(confirm).toContainText('Câu hỏi hay gặp')
  await confirm.getByRole('button', { name: 'Đưa lên web' }).click()
  await expect(confirm).toBeHidden()
  await expect(page.getByText('Bản trên web: Bản mới nhất')).toBeVisible()

  await text.fill('có lỗi')
  const alert = page.getByRole('alert')
  await expect(alert.filter({ hasText: 'Chưa lưu được. Lưu hỏng' }).getByRole('button', { name: 'Thử lại' })).toBeVisible()
  await text.fill('hết hỏng')
  await expect(page.getByText(/Đã lưu \d\d:\d\d$/)).toBeVisible()
  await text.fill('bị trùng')
  await expect(alert.filter({ hasText: 'Có người vừa sửa bản này, bạn tải lại để xem bản mới nhé.' }).getByRole('button', { name: 'Tải lại' })).toBeVisible()
  await text.fill('hết hỏng')
})

test('gõ rồi trả về chữ cũ khi lần tự lưu đang gửi dở: bản đưa lên là bản đang thấy', async () => {
  await page.goto('/admin/ui?tab=compose')
  const text = page.getByLabel('Câu mở đầu')
  const original = await text.inputValue()
  await text.fill('Bản gửi chậm đã bỏ')
  await expect(page.getByText('Đang lưu…')).toBeVisible()
  await text.fill(original)
  await page.getByRole('button', { name: 'Đưa lên web' }).click()
  await page.getByRole('dialog', { name: 'Đưa lên web' }).getByRole('button', { name: 'Đưa lên web' }).click()
  await expect(page.getByText(`Bản trên web: ${original}`)).toBeVisible()
})

test('rời trang khi chưa kịp lưu: có nút Lưu nháp, lưu xong mới đi', async () => {
  await page.goto('/admin/ui?tab=compose')
  // Bấm ngay sau khi gõ, trước khi hết 1 giây chờ tự lưu.
  const events = page.getByRole('navigation', { name: 'Menu quản trị' }).getByRole('link', { name: 'Sự kiện' })
  await page.getByLabel('Câu mở đầu').fill('Đang viết dở')
  await events.click()
  const leave = page.getByRole('dialog', { name: 'Bạn chưa lưu bài này' })
  await leave.getByRole('button', { name: 'Viết tiếp' }).click()
  await expect(page).toHaveURL(/\/admin\/ui\?tab=compose$/)
  // Chờ lượt tự lưu đang chạy xong, nếu không nó lưu luôn chữ sắp gõ và chẳng còn gì để hỏi.
  await expect(page.getByText(/Đã lưu \d\d:\d\d$/)).toBeVisible()

  await page.getByLabel('Câu mở đầu').fill('Đang viết dở nữa')
  await events.click()
  await leave.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(page).toHaveURL(/\/admin\/events$/)
})

test('điền sai: báo số ô cần sửa và đưa con trỏ tới ô đầu; ảnh HEIC có lời báo riêng', async () => {
  await page.getByRole('button', { name: 'Gửi thử' }).click()
  await expect(page.getByText('Còn 2 ô cần sửa')).toBeVisible()
  await expect(page.getByLabel('Email')).toBeFocused()
  await page.getByLabel('Email').fill('han.le@gmail.com')
  await expect(page.getByText('Còn 1 ô cần sửa')).toBeVisible()

  // Thả tệp vào khung.
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['x'], 'anh-goc.heic'))
    return transfer
  })
  await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer: data })
  await expect(page.getByRole('alert').filter({ hasText: 'anh-goc.heic' })).toContainText('đổi sang JPG')
})

test('dán ảnh vào trang là tải lên', async () => {
  await expect(page.locator('.drop-zone')).toBeVisible()
  await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 30 })
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), 'image/png'))
    const transfer = new DataTransfer()
    transfer.items.add(new File([blob], 'dan.png', { type: 'image/png' }))
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }))
  })
  await expect(page.getByText('Đã tải lên dan.png')).toBeVisible()
})

test('dán bảng chép từ Excel (có cả chữ lẫn ảnh chụp) vào ô chữ: chữ vào ô, không tải ảnh nào lên', async () => {
  const uploads: string[] = []
  page.on('request', (request) => request.url().includes('/portal/files') && uploads.push(request.url()))
  await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 30 })
    const image = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), 'image/png'))
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob(['Hồ Gia Long\t20220150'], { type: 'text/plain' }), 'image/png': image })])
  })
  const text = page.getByLabel('Tin cho nhóm Zalo')
  await text.fill('')
  await text.press('ControlOrMeta+v')
  await expect(text).toHaveValue('Hồ Gia Long\t20220150')
  // Dán khi con trỏ ở ngoài ô chữ cũng không lấy ảnh chụp đó.
  await page.getByRole('button', { name: 'Cất bài' }).focus()
  await page.keyboard.press('ControlOrMeta+v')
  await page.waitForTimeout(300)
  expect(uploads).toEqual([])
  await expect(page.getByText('Đang tải lên')).toHaveCount(0)
})

test('điện thoại: nút chính dính đáy, có dòng được chọn thì thanh việc thay chỗ, hộp thoại phủ kín màn', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  const bottom = async (locator: ReturnType<Page['locator']>) => {
    const box = (await locator.boundingBox())!
    return box.y + box.height
  }
  const menu = page.getByRole('navigation', { name: 'Menu dưới' })
  await expect.poll(() => bottom(menu)).toBe(844)
  await expect.poll(() => bottom(page.locator('.sticky-action'))).toBe(844 - 59)
  await page.getByLabel('Hồ Gia Long').check()
  await expect(page.locator('.sticky-action')).toBeHidden()
  await expect(menu).toBeHidden()
  await expect.poll(() => bottom(page.locator('.select-bar'))).toBe(844)
  await page.getByRole('button', { name: 'Bỏ chọn' }).click()

  await page.getByRole('button', { name: 'Thêm đơn' }).click()
  const modal = page.getByRole('dialog', { name: 'Sửa hồ sơ' })
  expect(await modal.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  expect(Math.round(await bottom(modal.locator('.admin-actions')))).toBeGreaterThan(830)
  await modal.getByRole('button', { name: 'Đóng' }).click()
  await noOverflow(page)

  // Trang soạn: nút đưa lên web luôn trong tầm tay.
  await page.goto('/admin/ui?tab=compose')
  await expect.poll(() => bottom(page.locator('.publish-bar'))).toBe(844)
  await expect(menu).toBeHidden()
  await noOverflow(page)
})
