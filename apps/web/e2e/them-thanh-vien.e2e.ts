import { expect, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

const tag = `${Date.now()}`.slice(-8)

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Không mở zalo.me thật khi chạy test.
  await context.route('https://zalo.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'Zalo' }))
  await loginAsAdmin(page, 'board')
})

test('thêm một bạn: báo lỗi đúng ô, xong thì hiện mật khẩu tạm và hỏi lại khi chưa nhắn', async ({ page, context }) => {
  await page.goto('/admin/members')
  await page.getByRole('link', { name: 'Thêm thành viên' }).click()
  const modal = page.getByRole('dialog', { name: 'Thêm thành viên' })
  await expect(modal.getByLabel('Họ và tên')).toBeFocused()
  await modal.getByRole('radio', { name: 'Ban A' }).check({ force: true })
  await modal.getByLabel('Họ và tên').fill(`Đinh Nhật Hào ${tag}`)
  await modal.getByLabel('MSSV').fill(`A${tag}`)
  await modal.getByLabel('Số Zalo').fill('0900 000 180')
  await modal.getByLabel('Email').fill(`hao.${tag}@example.com`)
  await modal.getByRole('button', { name: 'Thêm bạn này' }).click()
  await expect(modal.getByText('Lớp còn trống.')).toBeVisible()
  await expect(modal.getByLabel('Lớp')).toBeFocused()
  await modal.getByLabel('Lớp').fill('SE26D')
  await modal.getByRole('button', { name: 'Thêm bạn này' }).click()

  const done = page.getByRole('dialog', { name: `Đã thêm Đinh Nhật Hào ${tag}` })
  await expect(done.getByText('Chưa nhắn Zalo')).toBeVisible()
  const password = (await done.locator('code').textContent())!
  await done.getByRole('button', { name: 'Đã xong' }).click()
  await page.getByRole('alertdialog', { name: 'Bạn chưa nhắn mật khẩu tạm' }).getByRole('button', { name: 'Nhắn tiếp' }).click()

  const chat = context.waitForEvent('page')
  await done.getByRole('link', { name: /Nhắn Zalo/ }).click()
  expect((await chat).url()).toBe('https://zalo.me/0900000180')
  await page.bringToFront()
  await expect(done.getByRole('listitem').getByText('Đã nhắn')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(password)
  await done.getByRole('button', { name: 'Đã xong' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('row', { name: new RegExp(`Đinh Nhật Hào ${tag}`) })).toContainText('Chưa đăng nhập lần nào')

  // Cấp lại mật khẩu từ hồ sơ dùng chung bước hoàn tất.
  await page.getByRole('link', { name: `Đinh Nhật Hào ${tag}` }).click()
  await page.locator('.record-menu summary').click()
  await page.locator('.record-menu').getByRole('button', { name: 'Cấp lại mật khẩu' }).click()
  await page.getByRole('dialog', { name: /^Bạn muốn cấp lại mật khẩu cho/ }).getByRole('button', { name: 'Cấp lại cho 1 bạn' }).click()
  const again = page.getByRole('dialog', { name: /^Mật khẩu tạm của/ })
  await expect(again.locator('code')).toBeVisible()
  expect(await again.locator('code').textContent()).not.toBe(password)
})

test('nhiều bạn: dán từ Excel, sửa ngay trong bảng, nhập rồi tải danh sách; chọn tệp CSV cũng được', async ({ page }) => {
  await page.goto('/admin/members/new')
  const modal = page.getByRole('dialog', { name: 'Thêm thành viên' })
  await modal.getByRole('button', { name: 'Nhiều bạn từ Excel' }).click()
  const row = (name: string, n: number, className: string) => [name, `N${n}${tag}`, className, `n${n}.${tag}@example.com`, 'Ban A'].join('\t')
  await modal.getByLabel('Hoặc dán bảng từ Excel').fill([['Họ và tên', 'MSSV', 'Lớp', 'Email', 'Ban'].join('\t'), row(`Tô Gia Huy ${tag}`, 1, 'SE26C'), row(`Dương Hữu Tài ${tag}`, 2, '')].join('\n'))
  await expect(modal.getByText('1 dòng cần sửa', { exact: true })).toBeVisible()
  const save = modal.getByRole('button', { name: 'Nhập 2 bạn' })
  await expect(save).toBeDisabled()
  await modal.getByLabel('Lớp, dòng 2').fill('SE26B')
  await expect(save).toBeEnabled()
  // Đang có bảng chưa nhập thì đóng phải hỏi lại.
  await page.keyboard.press('Escape')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Viết tiếp' }).click()
  await save.click()

  const done = page.getByRole('dialog', { name: 'Đã thêm 2 bạn' })
  await expect(done.getByText('Đã nhắn cho 0 trên 2 bạn')).toBeVisible()
  await done.getByRole('button', { name: 'Chép tin' }).first().click()
  await expect(done.getByText('Đã nhắn cho 1 trên 2 bạn')).toBeVisible()
  await done.getByRole('button', { name: 'Đã xong' }).click()
  await page.getByRole('alertdialog', { name: 'Còn 1 bạn chưa được nhắn' }).getByRole('button', { name: 'Đóng luôn' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('checkbox', { name: `Chọn Tô Gia Huy ${tag}` }).check()
  const chosen = page.waitForEvent('download')
  await page.getByRole('region', { name: 'Việc với các dòng đang chọn' }).getByRole('button', { name: 'Tải danh sách' }).click()
  expect((await chosen).suggestedFilename()).toMatch(/^danh-sach-thanh-vien-.*\.csv$/)
  const school = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Việc khác với danh sách' }).click()
  await page.getByRole('button', { name: 'Tải danh sách gửi trường' }).click()
  expect((await school).suggestedFilename()).toMatch(/^danh-sach-gui-truong-.*\.csv$/)

  // Tệp CSV có một dòng đã có trong CLB: bỏ dòng đó đi.
  await page.goto('/admin/members/new')
  await modal.getByRole('button', { name: 'Nhiều bạn từ Excel' }).click()
  const csv = `Họ và tên;MSSV;Lớp;Email;Ban;Facebook\nTô Gia Huy;N1${tag};SE26C;n1.${tag}@example.com;Ban A;\nHứa Bảo Châu;N3${tag};SE26A;n3.${tag}@example.com;Ban A;fb.com/chau\n`
  await modal.getByLabel('Chọn tệp CSV').setInputFiles({ name: 'thanh-vien-moi.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await expect(modal.getByText('MSSV này đã có trong CLB.')).toBeVisible()
  await expect(modal.getByText('Tụi mình chưa nhận ra cột Facebook')).toBeVisible()
  await modal.getByRole('button', { name: 'Bỏ dòng 1' }).click()
  await expect(modal.getByRole('button', { name: 'Nhập 1 bạn' })).toBeEnabled()
})
