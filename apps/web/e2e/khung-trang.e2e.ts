import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

const PHONE = { width: 390, height: 844 }
const noOverflow = async (page: Page) => expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)

test('web khách trên điện thoại: mở menu, Esc đóng, tìm từ menu, trang không có thật', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await page.goto('/events')
  const toggle = page.getByRole('button', { name: 'Menu', exact: true })
  await toggle.click()
  const menu = page.locator('#mobile-menu')
  await expect(menu.getByRole('link', { name: 'Đăng nhập' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Xem lại đơn, vé' })).toHaveAttribute('href', '/lookup')
  await noOverflow(page)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(toggle).toBeFocused()

  await toggle.click()
  await menu.getByRole('searchbox').fill('olympic')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/search\?q=olympic$/)
  await expect(menu).toHaveCount(0)

  await page.goto('/khong-co-trang-nay')
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang bạn cần tìm.' })).toBeVisible()
  await expect(page.locator('.round-banner')).toBeHidden()
  await noOverflow(page)
  await page.getByRole('main').getByRole('link', { name: 'Về trang chủ' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('chân trang chỉ còn một link xem lại đơn và vé, dẫn tới trang tra cứu', async ({ page }) => {
  await page.goto('/privacy')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Xem lại đơn, vé' }).click()
  await expect(page).toHaveURL(/lookup/)
  await expect(page.getByRole('textbox').first()).toBeVisible()
})

test('thành viên: menu dưới tên trên máy tính, trang Tôi trên điện thoại', async ({ page }) => {
  await loginAsUser(page, 'member.a')
  await page.waitForURL(/\/portal/)
  // Người không có vai quản trị thì không thấy nút chuyển khu.
  await expect(page.getByRole('group', { name: 'Chuyển khu' })).toHaveCount(0)
  const account = page.locator('.account-menu')
  await account.locator('summary').click()
  await expect(account.getByRole('link')).toHaveText([/Hồ sơ của tôi/, /Hành trình/, /Thẻ của tôi/, /Tài liệu/, /Quyền riêng tư/, /Mật khẩu và bảo mật/])
  await page.keyboard.press('Escape')
  await expect(account.getByRole('link')).toHaveCount(0)
  await expect(account.locator('summary')).toBeFocused()

  await page.setViewportSize(PHONE)
  const bottom = page.getByRole('navigation', { name: 'Menu dưới' })
  await expect(bottom.getByRole('link')).toHaveText([/Bảng tin/, /Sự kiện/, /Ban/, /Tôi/])
  await bottom.getByRole('link', { name: 'Tôi' }).click()
  await expect(page).toHaveURL(/\/portal\/me$/)
  await expect(page.getByRole('link', { name: 'Vào khu quản trị' })).toHaveCount(0)
  await noOverflow(page)
  await page.getByRole('main').getByRole('link', { name: 'Quyền riêng tư' }).click()
  await expect(bottom.getByRole('link', { name: 'Tôi' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'Tôi', exact: true }).first().click()
  await expect(page).toHaveURL(/\/portal\/me$/)

  // Đã đăng nhập thì trang công khai chỉ có nút vào Portal; đăng xuất ở trang Tôi.
  await page.getByRole('main').getByRole('button', { name: 'Đăng xuất' }).click()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(page.locator('#mobile-menu').getByRole('link', { name: 'Đăng nhập' })).toBeVisible()
})

test('quản trị: chuyển khu, menu điện thoại xổ mục đang mở và đóng bằng Esc', async ({ page }) => {
  await loginAsAdmin(page, 'board')
  await page.goto('/portal/feed')
  await page.getByRole('group', { name: 'Chuyển khu' }).getByRole('link', { name: 'Quản trị' }).click()
  await expect(page).toHaveURL(/\/admin$/)
  const rail = page.getByRole('navigation', { name: 'Menu quản trị' })
  await expect(rail.getByRole('link')).toHaveText([/^$/, /Tổng quan/, /Thành viên/, /Sự kiện/, /Website/, /Email/, /Tài liệu/, /Tài khoản/])

  await page.setViewportSize(PHONE)
  await page.goto('/admin/members')
  const open = page.getByRole('button', { name: 'Mở menu quản trị' })
  await open.click()
  const drawer = page.getByRole('dialog', { name: 'Menu quản trị' })
  await expect(drawer.getByRole('link', { name: 'Danh sách' })).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(open).toBeFocused()
  await open.click()
  await drawer.getByRole('link', { name: 'Tuyển' }).click()
  await expect(page).toHaveURL(/\/admin\/recruitment$/)
  await expect(drawer).toBeHidden()
  await noOverflow(page)

  await page.goto('/')
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(page.locator('#mobile-menu').getByRole('link', { name: 'Vào Portal' })).toBeVisible()
  await expect(page.locator('#mobile-menu').getByRole('link', { name: 'Đăng nhập' })).toHaveCount(0)
})
