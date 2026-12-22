import { expect, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './helpers.js'

// Tạm nghỉ, đi lại rồi ra trường từ hồ sơ của một bạn, làm trên điện thoại.

test.use({ viewport: { width: 390, height: 844 } })

const tag = Date.now().toString(36)
const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })

async function call<T = { id: string }>(page: Page, method: string, path: string, data?: unknown): Promise<T> {
  const response = await page.request.fetch(`/api${path}`, { method, data, headers: { origin: new URL(page.url()).origin } })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json().catch(() => undefined)) as T
}

async function pick(page: Page, action: string) {
  await page.locator('.record-menu summary').click()
  await page.locator('.record-menu').getByRole('button', { name: action }).click()
}

test('tạm nghỉ, quay lại, rồi ra trường và giao lại vai trưởng ban; phiên cũ mất hiệu lực ngay', async ({ page, browser, baseURL }) => {
  await loginAsAdmin(page, 'board')
  const department = await call(page, 'POST', '/admin/organization/departments', { name: `Ban Đi ${tag}`, code: `di-${tag}`, description: 'Ban để thử giao lại việc' })
  const name = `Lê Ra Trường ${tag}`
  const { user, temporaryPassword } = await call<{ user: { id: string }; temporaryPassword: string }>(page, 'POST', '/admin/accounts', { username: `ra.${tag}`, email: `ra.${tag}@example.com`, fullName: name, departmentId: department.id })
  const own = await (await browser.newContext({ baseURL })).newPage()
  await own.goto('/login')
  await call(own, 'POST', '/auth/login', { username: `ra.${tag}`, password: temporaryPassword })
  await call(own, 'POST', '/auth/activate', { newPassword: 'con mèo thích ngủ trưa', confirmPassword: 'con mèo thích ngủ trưa' })
  await call(page, 'POST', `/admin/accounts/${user.id}/roles`, { role: 'DEPARTMENT_MANAGER', departmentId: department.id, reason: 'Để thử giao lại', expiresAt: null })

  await page.goto(`/admin/members/${user.id}`)
  await pick(page, 'Chuyển tạm nghỉ')
  const pause = page.getByRole('dialog', { name: 'Chuyển tạm nghỉ' })
  await pause.getByText('Đi thực tập').click()
  await pause.getByLabel('Dự kiến quay lại').fill(dayFromNow(60))
  await pause.getByRole('button', { name: 'Chuyển tạm nghỉ' }).click()
  await expect(pause).toBeHidden()
  await expect(page.getByText(/^Từ ngày .+, dự kiến quay lại ngày .+\.$/)).toBeVisible()

  await page.getByRole('button', { name: 'Đã quay lại' }).click()
  await page.getByRole('dialog', { name: /đã quay lại\?/ }).getByRole('button', { name: 'Đã quay lại' }).click()
  await expect(page.locator('.record-head').getByText('Đang hoạt động')).toBeVisible()

  await pick(page, 'Ra trường')
  const graduate = page.getByRole('dialog', { name: 'Ra trường' })
  const submit = graduate.getByRole('button', { name: 'Chuyển thành cựu thành viên' })
  const receiver = graduate.getByRole('combobox', { name: `Giao Trưởng ban Đi ${tag} cho` })
  await submit.click()
  // Chưa chọn ai: báo ở đúng dòng, con trỏ đứng ở ô đó.
  await expect(graduate.getByText('Bạn chọn người nhận giúp nhé.')).toBeVisible()
  await expect(receiver).toBeFocused()
  await receiver.selectOption({ index: 1 })
  await submit.click()
  await expect(graduate).toBeHidden()
  await expect(page.locator('.record-head').getByText('Cựu thành viên')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  const { items } = await call<{ items: { key: string }[] }>(page, 'GET', `/admin/members/${user.id}/handover`)
  expect(items).toEqual([])
  expect((await own.request.get('/api/auth/me')).status()).toBe(401)
  await own.context().close()
})
