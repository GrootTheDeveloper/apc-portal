import { expect, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Dữ liệu từ seed D1: post-1..post-4 công bố công khai, post-draft là bản nháp, post-archived đã lưu trữ.
test.describe('Xem tin tức (docs/qa/01-cong-khai.md)', () => {
  test('KB-01-02 Mở /news, bấm một bài thì thấy trang chi tiết đúng bài', async ({ page }) => {
    await page.goto('/news')

    const firstPost = page.locator('main a[href^="/news/"]').first()
    await expect(firstPost).toBeVisible()
    const href = await firstPost.getAttribute('href')
    await firstPost.click()

    await expect(page).toHaveURL(href!)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bài viết công khai')
  })

  for (const slug of ['post-draft', 'post-archived']) {
    test(`KB-01-03 Mở thẳng slug ${slug} ra trang 404`, async ({ page }) => {
      await page.goto(`/news/${slug}`)
      await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible()
    })
  }
})

test('Xem dự án: từ danh sách mở đúng trang, bản nháp và bản lưu trữ ra 404', async ({ page }) => {
  await page.goto('/projects')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('làm những dự án gì?')
  await expect(page.locator('main')).not.toContainText('Dự án nháp')
  await page.locator('main').getByRole('link', { name: /Dự án 1/ }).first().click()
  await expect(page).toHaveURL(/\/projects\/project-1$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Dự án 1' })).toBeVisible()
  await expect(page.getByText('Đang làm', { exact: true })).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Gia nhập APC' })).toHaveCount(1)
  await page.getByRole('link', { name: 'Dự án', exact: true }).last().click()
  await expect(page).toHaveURL(/\/projects$/)

  for (const slug of ['project-draft', 'project-archived']) {
    await page.goto(`/projects/${slug}`)
    await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible()
  }
})

test('Nội dung nổi bật: xem trước đúng mục đang đánh dấu, quay lại vẫn còn dấu, khách chưa thấy gì đổi', async ({ page }) => {
  await loginAsAdmin(page)
  await page.goto('/admin/organization/featured-content')
  const boxes = page.getByRole('checkbox')
  await expect(boxes.first()).toBeAttached()
  for (const box of await boxes.all()) await box.uncheck()
  // Chỉ chọn một bài thì trang chủ chỉ có bài đó, dù còn bài mới hơn.
  await page.getByRole('checkbox', { name: /Bài viết công khai 2/ }).check()
  await page.getByRole('button', { name: 'Xem trước trên trang chủ' }).click()

  await expect(page.getByText('Bạn đang xem trước nội dung nổi bật vừa chọn, chưa lưu.')).toBeVisible()
  const news = page.locator('main a[href^="/news/"]')
  await expect(news.filter({ hasText: 'Bài viết công khai 2' }).first()).toBeAttached()
  await expect(news.filter({ hasText: 'Bài viết công khai 1' })).toHaveCount(0)
  await page.getByRole('link', { name: '← Quay lại quản lý' }).click()
  await expect(page.getByRole('checkbox', { name: /Bài viết công khai 2/ })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: /Bài viết công khai 1/ })).not.toBeChecked()
})
