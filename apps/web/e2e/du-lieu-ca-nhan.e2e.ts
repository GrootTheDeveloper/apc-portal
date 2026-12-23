import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, SEED_PASSWORD } from './helpers.js'

test('thành viên gạt công tắc, gửi yêu cầu sửa, tự tải dữ liệu; board xử lý và thành viên thấy kết quả', async ({ browser }) => {
  const value = String(Date.now()).slice(-9)
  const member = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)

  await member.goto('/portal/privacy')
  const onWeb = member.getByRole('switch', { name: 'Hiện tên và ảnh của tôi trên web' })
  await onWeb.waitFor()
  // Lần chạy trước có thể dừng giữa chừng khi đang bật.
  if ((await onWeb.getAttribute('aria-checked')) === 'true') await onWeb.click()
  await expect(onWeb).toHaveAttribute('aria-checked', 'false')
  await expect(onWeb).toBeEnabled()
  await onWeb.click()
  await expect(member.getByRole('radio', { name: 'Cả hồ sơ' })).toBeChecked()
  await expect(onWeb).toBeEnabled()
  await member.getByText('Chỉ tên và ảnh').click()
  await expect(onWeb).toBeEnabled()
  await member.reload()
  await expect(member.getByRole('radio', { name: 'Chỉ tên và ảnh' })).toBeChecked()
  await onWeb.click()
  await expect(member.getByRole('radio')).toHaveCount(0)
  await expect(onWeb).toBeEnabled()

  // Không tràn ngang ở 360 px (UX-01).
  expect(await member.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(360)

  await member.getByRole('button', { name: 'Tải dữ liệu của tôi' }).click()
  const box = member.getByRole('dialog', { name: 'Tải dữ liệu của tôi' })
  await box.getByLabel('Mật khẩu của bạn').fill('sai-mat-khau')
  await box.getByRole('button', { name: 'Tải về' }).click()
  await expect(box.getByText('Mật khẩu hiện tại không đúng')).toBeVisible()
  await box.getByLabel('Mật khẩu của bạn').fill(SEED_PASSWORD)
  const [download] = await Promise.all([member.waitForEvent('download'), box.getByRole('button', { name: 'Tải về' }).click()])
  expect(download.suggestedFilename()).toMatch(/^du-lieu-cua-toi-.*\.csv$/)

  await member.getByRole('button', { name: 'Gửi yêu cầu sửa' }).click()
  const dialog = member.getByRole('dialog', { name: 'Yêu cầu sửa thông tin' })
  await dialog.getByLabel('Mục cần sửa').selectOption('MSSV')
  await dialog.getByLabel('Thông tin đúng').fill(value)
  const [created] = await Promise.all([member.waitForResponse((response) => response.url().endsWith('/portal/data-requests') && response.request().method() === 'POST'), dialog.getByRole('button', { name: 'Gửi' }).click()])
  const { id } = (await created.json()) as { id: string }
  const card = member.locator('#requests article').first()
  await expect(card.getByRole('heading', { name: 'Yêu cầu sửa MSSV' })).toBeVisible()
  await expect(card.getByText('Còn 10 ngày')).toBeVisible()

  const board = await (await browser.newContext()).newPage()
  await loginAsAdmin(board, 'board')
  await board.goto('/admin/data-requests')
  await board.locator(`a[href^="/admin/data-requests/${id}"]`).click()
  const request = board.getByRole('dialog', { name: /yêu cầu sửa dữ liệu/ })
  const finish = request.getByRole('button', { name: 'Đóng yêu cầu', exact: true })
  await expect(finish).toBeDisabled()
  await request.getByLabel('Đã hỏi và xác nhận đúng người').click()
  await request.getByLabel('Bạn đã sửa gì?').fill(`Đã sửa thành ${value}`)
  await finish.click()
  await expect(request.getByText(`Đã sửa thành ${value}`)).toBeVisible()
  await expect(finish).toHaveCount(0)

  // Link cũ trong thông báo vẫn dẫn tới đúng chỗ.
  await member.goto(`/portal/data-requests/${id}`)
  await expect(member).toHaveURL(/\/portal\/privacy#requests$/)
  await expect(member.getByText(`Đã sửa thành ${value}`)).toBeVisible()
})

test('Ban Chủ nhiệm ghi yêu cầu xóa của khách, xác minh, xóa, nhắn báo rồi mới đóng', async ({ page }) => {
  const tag = String(Date.now()).slice(-7)
  const name = `Khách Thử ${tag}`
  await loginAsAdmin(page, 'board')
  await page.goto('/admin/data-requests')
  await page.getByRole('link', { name: 'Ghi yêu cầu' }).click()

  const form = page.getByRole('dialog', { name: 'Ghi yêu cầu' })
  await form.getByLabel('Họ và tên').fill(name)
  await form.getByText('Gỡ ảnh', { exact: true }).click()
  await expect(form.getByLabel(/^Link bài có ảnh/)).toBeVisible()
  await form.getByText('Xóa', { exact: true }).click()
  await expect(form.getByLabel(/^Link bài có ảnh/)).toHaveCount(0)
  await form.getByRole('button', { name: 'Ghi lại' }).click()
  await expect(form.getByText('Bạn điền ít nhất một ô email, số Zalo hoặc MSSV')).toBeVisible()
  await form.getByRole('textbox', { name: 'Số Zalo', exact: true }).fill(`090${tag}`)
  await form.getByRole('button', { name: 'Ghi lại' }).click()
  await expect(form).toHaveCount(0)

  await page.getByRole('link', { name }).click()
  const request = page.getByRole('dialog', { name: `${name} yêu cầu xóa dữ liệu` })
  const erase = request.getByRole('button', { name: 'Xóa dữ liệu của bạn ấy' })
  const close = request.getByRole('button', { name: 'Đã báo và đóng yêu cầu' })
  await expect(erase).toBeDisabled()
  await request.getByLabel('Đã hỏi và xác nhận đúng người').click()
  await expect(erase).toBeEnabled()
  await expect(close).toBeDisabled()
  await erase.click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Xóa dữ liệu của 1 bạn' }).click()
  await expect(request.getByText('Tụi mình đã tìm và không thấy dữ liệu nào.')).toBeVisible()
  await expect(request.getByRole('link', { name: /Nhắn Zalo/ })).toHaveAttribute('href', `https://zalo.me/090${tag}`)
  await close.click()
  await expect(close).toHaveCount(0)

  await page.goto('/admin/data-requests?state=closed')
  await expect(page.getByRole('link', { name })).toBeVisible()
})

test('bạn mới được hỏi có muốn hiện trên web, đồng ý thì công tắc ở Quyền riêng tư bật sẵn', async ({ browser, baseURL }) => {
  const headers = { origin: new URL(baseURL!).origin }
  const email = `moi.${Date.now()}@example.com`
  const board = await (await browser.newContext()).newPage()
  await loginAsAdmin(board, 'board')
  const created = await board.request.post('/api/admin/accounts', { headers, data: { email, fullName: 'Bạn Mới Vào' } })
  expect(created.status()).toBe(201)
  const { temporaryPassword } = (await created.json()) as { temporaryPassword: string }

  const newPassword = `${SEED_PASSWORD} cau rieng cho ngay dau`
  const page = await (await browser.newContext()).newPage()
  expect((await page.request.post('/api/auth/login', { headers, data: { username: email, password: temporaryPassword } })).ok()).toBe(true)
  expect((await page.request.post('/api/auth/activate', { headers, data: { newPassword, confirmPassword: newPassword } })).ok()).toBe(true)

  await page.goto('/portal/feed')
  const question = page.getByRole('group', { name: 'Bạn muốn hiện trên web CLB không?' })
  await question.getByRole('button', { name: 'Đồng ý' }).click()
  await expect(page.getByRole('status').getByText('từ giờ khách xem web sẽ thấy bạn')).toBeVisible()
  await expect(question).toHaveCount(0)
  await page.goto('/portal/privacy')
  await expect(page.getByRole('switch', { name: 'Hiện tên và ảnh của tôi trên web' })).toHaveAttribute('aria-checked', 'true')
})
