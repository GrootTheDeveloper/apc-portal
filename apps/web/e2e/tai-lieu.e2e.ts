import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, noOverflow } from './helpers.js'

// Một vòng đời tài liệu: tải lên, đưa bản mới, dùng lại bản cũ, đổi tên, thành viên tải về, cất rồi lấy lại.

const title = `Quy trình thử ${Date.now().toString(36)}`
const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n% ${name}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`) })
/** Chờ trang vẽ xong: trước khi phông biểu tượng tải về, tên biểu tượng còn hiện thành chữ dài. */

test('quản lý tài liệu từ lúc tải lên tới lúc lấy lại', async ({ page, browser }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await loginAsAdmin(page, 'board')

  await page.goto('/admin/documents')
  await page.getByRole('link', { name: 'Tải tài liệu lên' }).click()
  const upload = page.getByRole('dialog', { name: 'Tải tài liệu lên' })
  await upload.locator('input[type="file"]').setInputFiles(pdf('quy-trinh-v1.pdf'))
  await expect(upload.getByText('đã tải xong')).toBeVisible()
  await expect(upload.getByLabel('Tên hiển thị cho mọi người')).toHaveValue('quy trinh v1')
  await upload.getByLabel('Tên hiển thị cho mọi người').fill(title)
  // Thiếu mục thì báo ngay, chưa gửi.
  await upload.getByRole('button', { name: 'Tải lên' }).click()
  await expect(upload.getByText('Bạn chọn một mục giúp tụi mình nhé.')).toBeVisible()
  await upload.getByRole('button', { name: 'Quy trình' }).click()
  await upload.getByRole('button', { name: 'Tải lên' }).click()
  await expect(page).toHaveURL(/\/admin\/documents$/)

  await page.getByRole('link', { name: title, exact: true }).click()
  const detail = page.getByRole('dialog', { name: title })
  await detail.getByRole('button', { name: 'Đưa bản mới' }).click()
  const next = page.getByRole('dialog', { name: 'Đưa bản mới' })
  await next.locator('input[type="file"]').setInputFiles(pdf('quy-trinh-v2.pdf'))
  await expect(next.getByText('đã tải xong')).toBeVisible()
  await next.getByLabel(/Bản này thay đổi gì/).fill('Thêm bước mượn phòng')
  await next.getByRole('button', { name: 'Đưa lên' }).click()
  await expect(detail.getByText('Thêm bước mượn phòng')).toBeVisible()
  await detail.getByRole('button', { name: 'Dùng lại bản này' }).click()
  await expect(detail.getByText('Bản 3', { exact: true })).toBeVisible()

  await detail.getByRole('button', { name: 'Đổi tên hoặc quyền xem' }).click()
  const edit = page.getByRole('dialog', { name: 'Đổi tên hoặc quyền xem' })
  await edit.getByLabel('Tên hiển thị cho mọi người').fill(`${title} (mới)`)
  await edit.getByRole('button', { name: 'Lưu' }).click()
  await expect(edit).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: `${title} (mới)` })).toBeVisible()

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const member = await context.newPage()
  await loginAsUser(member, 'member.a')
  await member.waitForURL(/\/portal/)
  await member.goto('/portal/documents')
  await member.getByRole('searchbox').fill('quy trinh thu')
  const download = member.getByRole('link', { name: `Tải ${title} (mới)` })
  const response = await member.request.get((await download.getAttribute('href'))!)
  expect(response.status()).toBe(200)
  await noOverflow(member)

  await page.getByRole('button', { name: 'Cất tài liệu' }).click()
  await page.getByRole('alertdialog').or(page.getByRole('dialog', { name: 'Cất tài liệu này?' })).getByRole('button', { name: 'Cất tài liệu' }).click()
  await expect(page).toHaveURL(/\/admin\/documents$/)
  await member.reload()
  await expect(member.getByRole('link', { name: `Tải ${title} (mới)` })).toHaveCount(0)

  await page.getByRole('button', { name: /^Đã cất/ }).click()
  await page.getByRole('button', { name: `Khôi phục ${title} (mới)` }).click()
  await page.getByRole('button', { name: /^Đang dùng/ }).click()
  await expect(page.getByRole('link', { name: `${title} (mới)`, exact: true })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await noOverflow(page)
  await context.close()
  expect(errors).toEqual([])
})

test('đặt tên trong lúc tệp còn đang tải lên: tên vừa gõ được giữ', async ({ page }) => {
  await loginAsUser(page, 'manager.a')
  await page.waitForURL((url) => !url.pathname.includes('/login'))
  await page.route('**/api/portal/files', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800))
    await route.continue()
  })
  await page.goto('/admin/documents/upload')
  const upload = page.getByRole('dialog', { name: 'Tải tài liệu lên' })
  await upload.locator('input[type="file"]').setInputFiles(pdf('ban-nhap.pdf'))
  await upload.getByLabel('Tên hiển thị cho mọi người').fill('Tên mình đặt')
  await expect(upload.getByText('đã tải xong')).toBeVisible()
  await expect(upload.getByLabel('Tên hiển thị cho mọi người')).toHaveValue('Tên mình đặt')
})
