import { expect, test } from '@playwright/test'

import { loginAsAdmin, loginAsUser, noOverflow } from './helpers.js'

// Phân người vào buổi trong quản trị thì khách thấy tên; người đó tắt đồng ý thì mất.

const tag = Date.now().toString(36)
const day = new Date(Date.now() + 7 * 3_600_000 + 12 * 86_400_000).toISOString().slice(0, 10)

test('ban tổ chức hiện trên trang khách theo đồng ý của từng người', async ({ browser, baseURL }) => {
  test.setTimeout(240_000)
  const headers = { origin: new URL(baseURL!).origin }
  const member = await (await browser.newContext()).newPage()
  await loginAsUser(member, 'member.b')
  await member.waitForURL(/\/portal/)
  const { fullName } = ((await (await member.request.get('/api/auth/me')).json()) as { fullName: string })
  const setWeb = async (level: 'OFF' | 'NAME_PHOTO') => expect((await member.request.put('/api/portal/privacy/consents', { headers, data: { level } })).ok()).toBe(true)
  await setWeb('OFF')

  const board = await (await browser.newContext()).newPage()
  await loginAsAdmin(board, 'board')
  const created = await board.request.post('/api/admin/events', {
    headers,
    data: { title: `Workshop ban tổ chức ${tag}`, description: 'Buổi thử', eventType: 'Workshop', audience: 'PUBLIC', startAt: `${day}T19:00:00+07:00`, endAt: `${day}T21:00:00+07:00`, location: 'Phòng 502' },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const { id, slug } = (await created.json()) as { id: string; slug: string }
  expect((await board.request.post(`/api/admin/events/${id}/publish`, { headers })).ok()).toBe(true)

  await board.goto(`/admin/events/${id}/prep`)
  await board.getByRole('button', { name: 'Thêm người' }).click()
  const add = board.getByRole('dialog', { name: 'Thêm người vào ban tổ chức' })
  await add.getByLabel('Ai').selectOption((await add.locator('option', { hasText: fullName }).getAttribute('value'))!)
  await add.getByLabel('Phụ trách phần nào').fill('Đứng lớp')
  await add.getByRole('button', { name: 'Thêm người' }).click()
  await expect(board.getByText('Chưa đồng ý hiện trên web')).toBeVisible()

  const guest = await (await browser.newContext()).newPage()
  await guest.goto(`/events/${slug}`)
  await expect(guest.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(guest.getByText(fullName)).toHaveCount(0)

  await setWeb('NAME_PHOTO')
  await board.reload()
  await expect(board.getByText('Được hiện trên web')).toBeVisible()
  await guest.reload()
  const team = guest.getByRole('list', { name: 'Ban tổ chức' })
  await expect(team.getByText(fullName)).toBeVisible()
  for (const width of [390, 1280]) {
    await guest.setViewportSize({ width, height: 800 })
    await noOverflow(guest)
  }
  await team.getByRole('link', { name: new RegExp(fullName) }).click()
  await expect(guest).toHaveURL(/\/people\//)

  // Người đứng lớp gõ tay trùng tên thành viên thì chỉ hiện một lần, có đường sang trang riêng.
  const setSpeaker = async (speaker: string | null) => {
    const { updatedAt } = (await (await board.request.get(`/api/admin/events/${id}`)).json()) as { updatedAt: string }
    const response = await board.request.patch(`/api/admin/events/${id}`, { headers, data: { speaker, updatedAt } })
    expect(response.ok(), await response.text()).toBe(true)
  }
  await setSpeaker(fullName)
  await guest.goto(`/events/${slug}`)
  await expect(guest.getByRole('link', { name: fullName })).toBeVisible()
  await expect(guest.getByText(fullName)).toHaveCount(1)

  await setWeb('OFF')
  await guest.reload()
  await expect(guest.getByText(fullName)).toBeVisible()
  await expect(guest.getByRole('link', { name: fullName })).toHaveCount(0)
  await setSpeaker(null)
  await guest.reload()
  await expect(guest.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(guest.getByText(fullName)).toHaveCount(0)
})
