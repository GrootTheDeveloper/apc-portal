import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testPeople } from '../../../test/people.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { vnDay } from '../../lib/vnTime.js'

const app = buildApp(loadConfig({ NODE_ENV: 'test' }))
const people = testPeople(app)
const { call, tag, users } = people
const URL = '/admin/shared-assets'
const soon = vnDay(new Date(Date.now() + 10 * 24 * 3600 * 1000))

async function create(name: string, data: object = {}) {
  const response = await call('board', 'POST', URL, { name: `${name} ${tag}`, ...data })
  expect(response.statusCode, response.body).toBe(201)
  return response.json() as { id: string; name: string; updatedAt: string }
}
const listed = async (id: string) => ((await call('board', 'GET', URL)).json() as { items: { id: string }[] }).items.find((item) => item.id === id)

beforeAll(async () => {
  await people.add('board', 'BOARD')
  await people.add('tech', 'TECH_ADMIN')
  await people.add('holder')
  await people.add('backup')
  await people.add('left', null, { memberStatus: 'ALUMNI' })
  await app.ready()
})

afterAll(async () => {
  await app.close()
  await db.sharedAsset.deleteMany({ where: { name: { contains: tag } } })
  await people.remove()
})

describe('đồ chung', () => {
  it('chỉ Ban Chủ nhiệm xem và sửa được', async () => {
    const asset = await create('Loa')
    for (const [method, url] of [['GET', URL], ['POST', URL], ['PATCH', `${URL}/${asset.id}`]] as const) {
      expect((await call(null, method, url, method === 'GET' ? undefined : {})).statusCode).toBe(401)
      for (const user of ['holder', 'tech']) expect((await call(user, method, url, method === 'GET' ? undefined : {})).statusCode).toBe(403)
    }
  })

  it('thêm rồi hiện trong danh sách, kèm số ngày còn lại và người chọn được', async () => {
    const asset = await create('Tên miền', { purpose: 'Địa chỉ web', holderId: users.holder!.id, expiresOn: soon })
    expect(await listed(asset.id)).toMatchObject({ purpose: 'Địa chỉ web', holder: { id: users.holder!.id }, backup: null, expiresOn: soon, daysLeft: 10, expiring: true })
    const { people: choices } = (await call('board', 'GET', URL)).json() as { people: { id: string }[] }
    expect(choices.some(({ id }) => id === users.backup!.id)).toBe(true)
    expect(choices.some(({ id }) => id === users.left!.id)).toBe(false)
    expect(Object.keys(choices[0]!).sort()).toEqual(['avatarUrl', 'department', 'fullName', 'id'])
  })

  it('tên trùng thì 409, không phân biệt hoa thường', async () => {
    await create('Máy chủ')
    expect((await call('board', 'POST', URL, { name: `máy CHỦ ${tag}` })).statusCode).toBe(409)
  })

  it('chọn người dự phòng, và không cho trùng người giữ hay người đã rời', async () => {
    const asset = await create('Fanpage', { holderId: users.holder!.id })
    const patch = (body: object) => call('board', 'PATCH', `${URL}/${asset.id}`, { updatedAt: asset.updatedAt, ...body })
    expect((await patch({ backupId: users.holder!.id })).statusCode).toBe(422)
    expect((await patch({ backupId: users.left!.id })).statusCode).toBe(422)
    const saved = await patch({ backupId: users.backup!.id })
    expect(saved.statusCode, saved.body).toBe(200)
    expect(saved.json()).toMatchObject({ backup: { id: users.backup!.id }, holder: { id: users.holder!.id } })
    // Bản cũ thì không ghi đè.
    expect((await patch({ purpose: 'Khác' })).statusCode).toBe(409)
  })

  it('nhật ký không chép địa chỉ và cách lấy lại', async () => {
    const asset = await create('Hộp thư', { address: 'https://example.com/bi-mat', recovery: 'Hỏi văn phòng Khoa' })
    const log = await db.auditLog.findFirstOrThrow({ where: { targetType: 'SHARED_ASSET', targetId: asset.id } })
    expect(JSON.stringify(log.metadata)).not.toMatch(/bi-mat|văn phòng/)
  })

  it('cất đi rồi đưa lại; thêm lại tên đã cất thì dùng dòng cũ với thông tin mới', async () => {
    const asset = await create('Máy ảnh', { purpose: 'Chụp buổi' })
    const archived = await call('board', 'PATCH', `${URL}/${asset.id}`, { archived: true, updatedAt: asset.updatedAt })
    expect(archived.json()).toMatchObject({ archived: true })
    expect(await listed(asset.id)).toBeUndefined()
    const again = await create('Máy ảnh')
    expect(again.id).toBe(asset.id)
    expect(await listed(asset.id)).toMatchObject({ purpose: null, archived: false })
  })

  it('món không có thật thì 404, ô lạ thì 422', async () => {
    expect((await call('board', 'PATCH', `${URL}/khong-co`, { name: `X ${tag}`, updatedAt: new Date().toISOString() })).statusCode).toBe(404)
    expect((await call('board', 'POST', URL, { name: `Y ${tag}`, password: 'abc' })).statusCode).toBe(422)
  })
})
