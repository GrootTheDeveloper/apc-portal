import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser } from './helpers.js'

test('Ban Chủ nhiệm mời, trưởng ban đồng ý thì khách thấy, tắt thì mất ngay', async ({ browser }) => {
  const board = await (await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })).newPage()
  await loginAsAdmin(board, 'board')
  await board.goto('/admin/website/faces')
  const row = board.getByRole('listitem').filter({ hasText: 'User manager.a' })
  await expect(row.getByText('Trưởng ban', { exact: true }).filter({ visible: true })).toBeVisible()

  const head = await (await browser.newContext()).newPage()
  await loginAsUser(head, 'manager.a')
  await head.waitForURL(/\/(portal|admin)/)
  const guest = await (await browser.newContext()).newPage()
  const face = guest.getByRole('link', { name: /User manager\.a/ })

  await head.goto('/portal/featured-invite')
  // Database đã chạy bài này rồi thì người này đã trả lời, chỉ còn đường tự bật ở Quyền riêng tư.
  const invite = row.getByRole('button', { name: 'Mời User manager.a trên Portal' })
  if (await invite.count()) {
    await invite.click()
    await expect(board.getByText('Đã gửi lời mời tới chuông của bạn ấy').first()).toBeVisible()
    await head.reload()
    await head.getByText('Chỉ tên và ảnh').click()
    await head.getByRole('button', { name: 'Đồng ý, hiện lên web' }).click()
    await expect(head.getByRole('heading', { name: /Bạn đã có/ })).toBeVisible()
  } else {
    await head.goto('/portal/privacy')
    const onWeb = head.getByRole('switch', { name: 'Hiện tên và ảnh của tôi trên web' })
    await onWeb.click()
    await expect(onWeb).toHaveAttribute('aria-checked', 'true')
    await expect(onWeb).toBeEnabled()
  }

  await guest.goto('/people')
  await face.click()
  await expect(guest.getByRole('heading', { name: 'User manager.a' })).toBeVisible()
  await expect(guest.getByText('Trưởng ban A').first()).toBeVisible()
  const url = guest.url()

  await head.goto('/portal/privacy')
  const off = head.getByRole('switch', { name: 'Hiện tên và ảnh của tôi trên web' })
  await expect(off).toHaveAttribute('aria-checked', 'true')
  await off.click()
  await expect(off).toHaveAttribute('aria-checked', 'false')
  await expect(off).toBeEnabled()

  await guest.goto('/people')
  await expect(guest.getByRole('heading', { level: 1, name: /^Thành viên/ })).toBeVisible()
  await expect(guest.getByText(/^Hiện có \d+ bạn ở .+ ban\.$/)).toBeVisible()
  await expect(face).toHaveCount(0)
  await guest.goto(url)
  await expect(guest.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible()
})
