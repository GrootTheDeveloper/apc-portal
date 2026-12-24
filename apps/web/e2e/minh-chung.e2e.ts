import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const photo = (name: string) => `public/assets/home/photos/${name}.jpg`

test('tải nhiều ảnh minh chứng, bỏ một ảnh, gửi; Ban Chủ nhiệm mở xem và chuyển ảnh', async ({ browser }) => {
  const title = `Giải thử ảnh ${Date.now()}`
  const member = await (await browser.newContext()).newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)
  await member.goto('/portal/profile/achievements')
  await member.getByRole('button', { name: 'Thêm thành tích' }).click()
  const form = member.getByRole('dialog', { name: 'Thêm thành tích' })
  await form.getByLabel('Tên giải').fill(title)
  await form.getByLabel('Nơi tổ chức').fill('Hội thi của trường')
  await form.locator('input[type=file]').setInputFiles(['award', 'contest', 'demoday'].map(photo))
  await expect(form.getByRole('img', { name: /^Ảnh minh chứng/ })).toHaveCount(3)
  await form.getByRole('button', { name: 'Bỏ ảnh 2' }).click()
  await expect(form.getByRole('img', { name: /^Ảnh minh chứng/ })).toHaveCount(2)
  await form.getByRole('button', { name: 'Gửi để xác nhận' }).click()
  const row = member.getByRole('listitem').filter({ hasText: title })
  await expect(row.getByText('Có 2 ảnh minh chứng')).toBeVisible()

  const board = await (await browser.newContext()).newPage()
  await loginAsAdmin(board, 'board')
  await board.goto('/admin/members/achievements')
  await board.getByRole('button', { name: `Xem ảnh 1 của ${title}` }).click()
  const viewer = board.getByRole('dialog', { name: 'Ảnh minh chứng' })
  const image = viewer.getByRole('img')
  const loaded = () => image.evaluate((element: HTMLImageElement) => element.naturalWidth)
  await expect.poll(loaded).toBeGreaterThan(0)
  await expect(viewer.getByText('1/2')).toBeVisible()
  await viewer.getByRole('button', { name: 'Ảnh sau' }).click()
  await expect(viewer.getByText('2/2')).toBeVisible()
  await board.keyboard.press('ArrowRight')
  await expect(viewer.getByText('1/2')).toBeVisible()
  await board.keyboard.press('Escape')
  await expect(viewer).toBeHidden()

  await member.getByRole('button', { name: 'Thêm thành tích' }).click()
  await form.locator('input[type=file]').setInputFiles(['award', 'contest', 'demoday', 'hackathon', 'teamwork'].map(photo))
  await expect(form.getByText('Bạn đã tải đủ 5 ảnh')).toBeVisible()
  await expect(form.locator('input[type=file]')).toBeDisabled()
  await member.keyboard.press('Escape')
  await member.getByRole('button', { name: 'Bỏ đi' }).click()
  await row.getByRole('button', { name: 'Xóa' }).click()
  await member.getByRole('alertdialog').getByRole('button', { name: 'Xóa' }).click()
  await expect(row).toHaveCount(0)
})

test('đang tải nhiều ảnh thì rớt mạng: bấm Thử lại là tải tiếp, không phải chọn lại', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  await page.goto('/portal/profile/achievements')
  await page.getByRole('button', { name: 'Thêm thành tích' }).click()
  const form = page.getByRole('dialog', { name: 'Thêm thành tích' })
  let sent = 0
  await page.route('**/api/portal/files', (route) => (++sent === 2 ? route.abort() : route.continue()))
  await form.locator('input[type=file]').setInputFiles(['award', 'contest', 'demoday'].map(photo))
  await expect(form.getByRole('alert')).toContainText('contest.jpg')
  await expect(form.getByRole('img', { name: /^Ảnh minh chứng/ })).toHaveCount(1)
  await form.getByRole('button', { name: 'Thử lại' }).click()
  await expect(form.getByRole('img', { name: /^Ảnh minh chứng/ })).toHaveCount(3)
  await expect(form.getByRole('alert')).toHaveCount(0)
})
