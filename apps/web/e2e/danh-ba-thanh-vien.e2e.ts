import { expect, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

test.describe('Danh bạ thành viên (/portal/members)', () => {
  test('chưa đăng nhập mở /portal/members chuyển sang /login', async ({ page }) => {
    await page.goto('/portal/members')
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fportal%2Fmembers/)
  })

  test('thành viên xem danh bạ, tìm theo tên, lọc theo ban và xem hồ sơ', async ({ page }) => {
    await loginAsUser(page, 'member.a')
    await page.waitForURL(/\/portal/)

    const menu = page.getByRole('navigation', { name: 'Menu thành viên' })
    await menu.getByRole('link', { name: 'Ban', exact: true }).click()
    await page.getByRole('navigation', { name: 'Ban và CLB' }).getByRole('link', { name: /^Cả CLB/ }).click()
    await expect(page).toHaveURL(/\/portal\/members$/)
    // Danh bạ nằm trong mục Ban nên mục này vẫn sáng.
    await expect(menu.getByRole('link', { name: 'Ban', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { name: 'Tìm bạn hỗ trợ trong CLB' })).toBeVisible()

    // Không hiện email, MSSV hoặc số điện thoại chưa được chia sẻ
    const list = page.getByRole('list', { name: 'Danh sách thành viên' })
    await expect(list).toBeVisible()
    await expect(page.getByText('member.a@example.com')).toHaveCount(0)
    await expect(page.getByText('20000006')).toHaveCount(0)
    await expect(page.getByText('090020000006')).toHaveCount(0)

    // Lọc theo ban
    const byDepartment = page.getByRole('group', { name: 'Lọc theo ban' })
    await byDepartment.getByRole('button', { name: /^A \d+$/ }).click()
    await expect(page).toHaveURL(/departmentId=/)
    await expect(list.getByText('User member.a')).toBeVisible()
    await expect(list.getByText('User member.b')).toHaveCount(0)
    await expect(byDepartment.getByRole('button', { name: /^A \d+$/ })).toHaveAttribute('aria-pressed', 'true')

    // Tìm theo tên
    await page.getByRole('searchbox').fill('user manager.a')
    await expect(page).toHaveURL(/q=user\+manager\.a/)
    await expect(list.getByRole('listitem')).toHaveCount(1)

    // Hồ sơ là trang riêng, quay về vẫn giữ bộ lọc
    await list.getByRole('link', { name: 'User manager.a' }).click()
    await expect(page).toHaveURL(/\/portal\/members\/[^?]+$/)
    await expect(page.getByRole('heading', { level: 1, name: 'User manager.a' })).toBeVisible()
    await expect(page.getByText('Trưởng ban A')).toBeVisible()
    await expect(page.getByText('manager.a@example.com')).toHaveCount(0)
    await expect(page.getByText('Bạn ấy chưa chia sẻ Zalo')).toBeVisible()
    await page.getByRole('link', { name: 'Cả CLB' }).click()
    await expect(page).toHaveURL(/q=user\+manager\.a/)
    await expect(page).toHaveURL(/departmentId=/)

    // Tìm không ra thì có lối quay lại cả danh bạ
    await page.getByRole('searchbox').fill('không có ai tên này')
    await page.getByRole('button', { name: 'Xem cả CLB' }).click()
    await expect(page).toHaveURL(/\/portal\/members$/)
    await expect(page.getByRole('searchbox')).toHaveValue('')
  })

  test('điện thoại: chạm vào ảnh hay khoảng trống của dòng cũng mở hồ sơ', async ({ page }) => {
    await loginAsUser(page, 'member.a')
    await page.waitForURL(/\/portal/)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/portal/members?q=user+manager.a')
    const row = page.getByRole('list', { name: 'Danh sách thành viên' }).getByRole('listitem')
    await expect(row).toHaveCount(1)
    await row.click({ position: { x: 20, y: 20 } })
    await expect(page.getByRole('heading', { level: 1, name: 'User manager.a' })).toBeVisible()
  })
})
