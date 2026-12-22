import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db } from '../../db/client.js'
import type { Settings } from './settings.js'
import { websiteApp } from '../../../test/website.js'

const INFO = {
  name: 'APC thử',
  description: 'Câu cũ',
  mission: 'Sứ mệnh giữ nguyên',
  contactEmail: 'cu@apc.test',
  fanpage: 'https://facebook.com/apc.test',
  officialLinks: [{ label: 'UMT', url: 'https://umt.edu.vn' }],
  featured: { postIds: ['bai-1'], eventIds: [], projectIds: [] },
}
let web: Awaited<ReturnType<typeof websiteApp>>
let before: Awaited<ReturnType<typeof db.siteSetting.findUnique>>
beforeAll(async () => {
  web = await websiteApp()
  before = await db.siteSetting.findUnique({ where: { id: 'singleton' } })
  const data = { info: INFO, internal: { certificateSignerName: 'Người ký' } }
  await db.siteSetting.upsert({ where: { id: 'singleton' }, update: data, create: data })
})
afterAll(async () => {
  if (before) await db.siteSetting.update({ where: { id: 'singleton' }, data: { info: before.info as object, internal: (before.internal ?? {}) as object, termEndsAt: before.termEndsAt } })
  else await db.siteSetting.deleteMany()
  await web.close()
})

type Loaded = { values: Settings; updatedAt: string; changes: { title: string; note: string }[]; people: { id: string; named: boolean }[] }
const load = async () => (await web.call('press', 'GET', '/admin/website/pages/settings')).body as Loaded
const save = (updatedAt: string, values: object) => web.call('press', 'PUT', '/admin/website/pages/settings', { updatedAt, values })
const publish = (updatedAt: string) => web.call('press', 'POST', '/admin/website/publish', { pages: [{ key: 'settings', updatedAt }] })

describe('Thiết lập website', () => {
  it('sửa nháp, xem trước, rồi đưa lên: gộp vào thông tin CLB, không mất phần khác, không lộ nhóm Zalo', async () => {
    const { values, updatedAt, people } = await load()
    expect(values).toMatchObject({ name: 'APC thử', umtojUrl: 'https://sot.umtoj.edu.vn', indexable: true })
    expect(people.find((user) => user.id === web.users.member.id)).toEqual({ id: web.users.member.id, fullName: expect.any(String), named: false })

    const saved = await save(updatedAt, { ...values, description: 'Câu mới', umtojUrl: '', zaloUrl: 'zalo.me/g/thu', office: 'P.1', dataOwnerId: web.users.member.id, fanpageOwnerId: web.users.press.id, indexable: false })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(saved.body.changes.map((change: { title: string }) => change.title)).toEqual(['Tên và liên hệ', 'Fanpage và nhóm Zalo', 'Người phụ trách dữ liệu cá nhân', 'Khi chia sẻ link và tìm trên Google'])
    expect((await web.call(null, 'GET', '/public/about')).body.description).toBe('Câu cũ')
    const preview = (await web.call('press', 'GET', '/admin/website/preview')).body
    expect(preview).toMatchObject({ about: { description: 'Câu mới', privacyContacts: [{ label: 'Người phụ trách', name: null }] }, settings: { umtojUrl: '' } })

    expect(await publish(saved.body.updatedAt)).toMatchObject({ status: 200, body: { pages: 1, changes: 4 } })
    const row = await db.siteSetting.findUniqueOrThrow({ where: { id: 'singleton' } })
    expect(row.info).toMatchObject({ ...INFO, description: 'Câu mới', office: { name: 'Văn phòng Khoa', address: 'P.1' }, site: { umtojUrl: '', indexable: false } })
    expect(row.internal).toMatchObject({ certificateSignerName: 'Người ký', zaloGroups: [{ url: 'https://zalo.me/g/thu' }] })

    const site = (await web.call(null, 'GET', '/public/site')).body
    expect(Object.keys(site.settings).sort()).toEqual(['indexable', 'logo', 'place', 'shareImage', 'shareText', 'shareTitle', 'umtojUrl'])
    expect(JSON.stringify(site)).not.toContain('zalo.me')
    expect((await load()).changes).toEqual([])
  })

  it('thông tin CLB vừa đổi ở nơi khác thì lưu nháp nhận 409', async () => {
    const { values, updatedAt } = await load()
    await db.siteSetting.update({ where: { id: 'singleton' }, data: { termEndsAt: new Date('2030-01-01T00:00:00Z') } })
    expect((await save(updatedAt, values)).status).toBe(409)
    expect((await publish(updatedAt)).status).toBe(409)
  })

  it('sai ô nào báo ở ô đó; người ngoài CLB không chọn được; trưởng ban khác 403', async () => {
    const { values, updatedAt } = await load()
    for (const [field, value] of [
      ['name', ''],
      ['fanpage', 'javascript:alert(1)'],
      ['contactEmail', 'sai'],
      ['zaloUrl', 'example.com/g/x'],
      ['dataOwnerId', 'khong-co'],
      ['shareImage', '/api/public/files/khong-co'],
    ] as const) {
      const { status, body } = await save(updatedAt, { ...values, [field]: value })
      expect(status, field).toBe(422)
      expect(body.issues[0].path, field).toEqual(['values', field])
    }
    expect((await web.call('manager', 'GET', '/admin/website/pages/settings')).status).toBe(403)
  })
})
