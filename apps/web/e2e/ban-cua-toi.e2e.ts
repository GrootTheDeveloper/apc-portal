import { expect, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

test.describe('Ban của mình', () => {
  test('trưởng ban viết bài cho ban, thành viên đọc và thích được, không có nút viết', async ({ browser }) => {
    const text = `Lịch trực tuần này ${Date.now()}`

    const manager = await (await browser.newContext()).newPage()
    await loginAsUser(manager, 'manager.a')
    await manager.waitForURL(/\/portal/)
    await manager.goto('/portal/department')
    await expect(manager.getByRole('heading', { level: 1, name: 'Ban A' })).toBeVisible()
    await manager.getByRole('button', { name: 'Viết bài cho ban' }).click()
    const dialog = manager.getByRole('dialog', { name: 'Bài mới' })
    await expect(dialog.getByRole('button', { name: 'Ban A' })).toHaveAttribute('aria-pressed', 'true')

    // Chưa viết gì thì báo ngay tại ô.
    await dialog.getByRole('button', { name: 'Đăng bài' }).click()
    await expect(dialog.getByText('Bạn viết nội dung bài giúp tụi mình nhé.')).toBeVisible()
    await dialog.getByLabel('Nội dung bài').fill(text)
    await dialog.getByRole('button', { name: 'Đăng bài' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(manager.getByRole('listitem').filter({ hasText: text })).toBeVisible()

    const member = await (await browser.newContext()).newPage()
    await loginAsUser(member, 'member.a')
    await member.waitForURL(/\/portal/)
    await member.goto('/portal/department')
    const row = member.getByRole('listitem').filter({ hasText: text })
    await expect(row).toBeVisible()
    await expect(member.getByRole('button', { name: /Viết bài/ })).toHaveCount(0)
    await row.getByRole('button', { name: /^Thích bài/ }).click()
    await expect(row.getByRole('button', { name: /1 lượt$/ })).toHaveAttribute('aria-pressed', 'true')

    // Bấm vào chữ mở bài đầy đủ, bình luận xong đóng lại thì số bình luận ngoài danh sách đổi theo.
    await row.getByRole('button', { name: text }).click()
    const post = member.getByRole('dialog', { name: 'Bài của ban' })
    await post.getByLabel('Viết bình luận').fill('Mình nhận ca thứ Tư')
    await post.getByLabel('Viết bình luận').press('Enter')
    await expect(post.getByText('Mình nhận ca thứ Tư')).toBeVisible()
    await post.getByRole('button', { name: 'Đóng' }).click()
    await expect(row.getByRole('button', { name: /1 bình luận$/ })).toBeVisible()
  })

  test('chưa vào ban nào thì có lời giải thích và đường sang danh bạ', async ({ page }) => {
    await loginAsUser(page, 'member.a')
    await page.waitForURL(/\/portal/)
    await page.route('**/api/portal/department', (route) => route.fulfill({ json: { department: null, departments: [] } }))
    await page.goto('/portal/department')
    await expect(page.getByRole('heading', { name: 'Bạn chưa vào ban nào' })).toBeVisible()
    await page.getByRole('main').last().getByRole('link', { name: 'Xem cả CLB' }).click()
    await expect(page).toHaveURL(/\/portal\/members$/)
  })
})
