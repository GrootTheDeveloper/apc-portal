import { expect, type Page, test } from '@playwright/test'

import { loginAsUser } from './helpers.js'

const AVATAR = 'public/assets/home/mark/mark-red.png'

async function open(page: Page, username: string) {
  await loginAsUser(page, username)
  await page.waitForURL(/\/portal/)
}

test.describe('Hồ sơ của tôi', () => {
  test('sửa hồ sơ, bật chia sẻ Zalo thì người khác trong CLB thấy số, tắt đi thì hết', async ({ browser }) => {
    const tag = String(Date.now()).slice(-6)
    const phone = `0900${tag}`
    const shown = `0900 ${tag.slice(0, 3)} ${tag.slice(3)}`
    const owner = await (await browser.newContext()).newPage()
    await open(owner, 'member.b')
    await owner.goto('/portal/profile')
    await owner.getByRole('link', { name: 'Sửa hồ sơ' }).click()
    await expect(owner).toHaveURL(/\/portal\/profile\/edit$/)

    // Bật chia sẻ mà chưa có số: báo đúng ô, giữ nguyên chữ đã gõ.
    await owner.getByLabel('Một câu về bạn').fill(`Mê làm robot ${tag}`)
    await owner.getByLabel('Số Zalo', { exact: true }).fill('')
    const share = owner.getByRole('switch', { name: 'Chia sẻ số Zalo với cả CLB' })
    if ((await share.getAttribute('aria-checked')) === 'false') await share.click()
    await owner.getByRole('button', { name: 'Lưu' }).click()
    await expect(owner.getByText('Bạn thêm số Zalo trước, hoặc tắt chia sẻ số nhé.')).toBeVisible()
    await expect(owner.getByLabel('Một câu về bạn')).toHaveValue(`Mê làm robot ${tag}`)

    await owner.getByLabel('Số Zalo', { exact: true }).fill(shown)
    await owner.getByRole('button', { name: 'Khác', exact: true }).click()
    await owner.getByLabel('Kỹ năng khác').fill(`Hàn mạch ${tag}`)
    await owner.getByLabel('Kỹ năng khác').press('Enter')
    await expect(owner.getByRole('button', { name: `Hàn mạch ${tag}` })).toHaveAttribute('aria-pressed', 'true')
    // Dán link: gõ sai thì báo ở ô, đúng thì nhận ra là trang gì.
    const link = owner.getByRole('textbox', { name: 'Link của bạn' })
    for (const button of await owner.getByRole('button', { name: /^Bỏ link/ }).all()) await button.click()
    await link.fill('khong phai link')
    await link.press('Enter')
    await expect(owner.getByText('Link chưa đúng, bạn thử lại dạng github.com/ten-cua-ban nhé.')).toBeVisible()
    await link.fill(`github.com/thu-${tag}`)
    await link.press('Enter')
    await expect(owner.getByRole('listitem').filter({ hasText: `github.com/thu-${tag}` })).toContainText('GitHub')
    await owner.getByLabel('Tải ảnh lên').setInputFiles(AVATAR)
    await owner.getByRole('dialog', { name: 'Chỉnh ảnh đại diện' }).getByRole('button', { name: 'Dùng khung này' }).click()
    await expect(owner.getByRole('button', { name: 'Bỏ ảnh' })).toBeVisible()
    await owner.getByRole('button', { name: 'Lưu' }).click()
    await expect(owner).toHaveURL(/\/portal\/profile$/)
    // Trang sửa còn trên màn một nhịp sau khi địa chỉ đổi.
    await expect(owner.getByLabel('Một câu về bạn')).toHaveCount(0)
    await expect(owner.getByText(`Mê làm robot ${tag}`)).toBeVisible()
    await expect(owner.getByText('Cả CLB thấy, đổi ở mục Sửa hồ sơ')).toBeVisible()

    // Tìm theo kỹ năng, gõ không dấu vẫn ra.
    const friend = await (await browser.newContext()).newPage()
    await open(friend, 'member.a')
    await friend.goto(`/portal/members?q=${encodeURIComponent(`han mach ${tag}`)}`)
    const list = friend.getByRole('list', { name: 'Danh sách thành viên' })
    await expect(list.getByRole('listitem').filter({ hasText: 'User member.b' })).toBeVisible()
    await expect(friend.getByRole('link', { name: /^Nhắn Zalo cho User member\.b/ })).toHaveAttribute('href', `https://zalo.me/${phone}`)
    await list.getByRole('link', { name: 'User member.b', exact: true }).click()
    await expect(friend.getByText(`${shown}, bạn ấy chia sẻ với cả CLB`)).toBeVisible()
    await expect(friend.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', `https://github.com/thu-${tag}`)
    await expect(friend.getByText('Buổi đã tham gia')).toHaveCount(0)

    await owner.goto('/portal/profile/edit')
    await owner.getByRole('switch', { name: 'Chia sẻ số Zalo với cả CLB' }).click()
    await owner.getByRole('button', { name: 'Lưu' }).click()
    await expect(owner.getByText('Chỉ Ban Chủ nhiệm và trưởng ban của bạn thấy, đổi ở mục Sửa hồ sơ')).toBeVisible()
    await friend.reload()
    await expect(friend.getByText('Bạn ấy chưa chia sẻ Zalo')).toBeVisible()
    await expect(friend.getByText(shown)).toHaveCount(0)
  })

  test('đang sửa dở mà rời trang thì được hỏi; hồ sơ vừa đổi ở nơi khác thì tải bản mới mà không mất chữ đang gõ', async ({ page }) => {
    const tag = String(Date.now()).slice(-6)
    const subject = `Khoa học dữ liệu ${tag}`
    await open(page, 'manager.b')
    await page.goto('/portal/profile/edit')
    const major = page.getByLabel('Ngành', { exact: true })
    await major.fill(subject)
    await page.getByRole('link', { name: 'Quay lại', exact: true }).click()
    await page.getByRole('alertdialog', { name: 'Bạn chưa lưu phần này' }).getByRole('button', { name: 'Viết tiếp' }).click()
    await expect(major).toHaveValue(subject)

    // Tab khác vừa lưu hồ sơ.
    const status = await page.evaluate(async (className) => {
      const { updatedAt } = await (await fetch('/api/portal/me/profile')).json()
      const saved = await fetch('/api/portal/me/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ className, updatedAt }) })
      return saved.status
    }, `KT${tag}`)
    expect(status).toBe(200)
    await page.getByRole('button', { name: 'Lưu' }).click()
    await page.getByRole('button', { name: 'Tải bản mới nhất' }).click()
    await expect(page.getByLabel('Lớp', { exact: true })).toHaveValue(`KT${tag}`)
    await expect(major).toHaveValue(subject)
    await page.getByRole('button', { name: 'Lưu' }).click()
    await expect(page).toHaveURL(/\/portal\/profile$/)
    await expect(page.getByText(`lớp KT${tag}`)).toBeVisible()
  })

  test('gửi yêu cầu sửa tên, MSSV từ trang sửa hồ sơ', async ({ page }) => {
    await open(page, 'manager.a')
    await page.goto('/portal/profile/edit')
    await page.getByRole('button', { name: 'Yêu cầu sửa tên, MSSV' }).click()
    const dialog = page.getByRole('dialog', { name: 'Yêu cầu sửa thông tin' })
    await dialog.getByRole('button', { name: 'Gửi' }).click()
    await expect(dialog.getByText('Bạn ghi giúp tụi mình thông tin đúng nhé.')).toBeVisible()
    await dialog.getByLabel('Mục cần sửa').selectOption('MSSV')
    await dialog.getByLabel('Thông tin đúng').fill('20009999')
    await dialog.getByRole('button', { name: 'Gửi' }).click()
    await expect(dialog).toHaveCount(0)
    await page.goto('/portal/data-requests')
    await expect(page.getByRole('heading', { name: 'Yêu cầu sửa MSSV' }).first()).toBeVisible()
  })
})
