import type { FastifyRequest } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { rolledBack, testPeople } from '../../../test/people.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { termYearRange } from '../../lib/clubYear.js'
import { lockPrivilegedRoles } from '../accounts/privileged.js'
import { executeDecisionInTx } from '../accounts/roles.js'
import { createMemoryStorage } from '../files/storage.js'
import { handOver } from '../members/handover.js'
import { scheduleHandover } from './service.js'
import { settleHandover } from './settle.js'

// Năm xa trong tương lai để không đụng bàn giao thật; phần đổi vai chạy trong transaction rồi hủy.
const YEAR = 2077
const SETTLE = 2078
const app = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage: createMemoryStorage().storage })
const people = testPeople(app)
const { call, users, tag } = people
const url = (rest = '', year = YEAR) => `/admin/years/${year}/handover${rest}`
const id = (key: string) => users[key]!.id
let assetId = ''

type View = { status: string; updatedAt: string | null; canSchedule: boolean; people: { id: string }[]; lines: { key: string; to: { id: string } | null; note: string | null; acceptedAt: string | null; oldRemovedAt: string | null }[] }
const view = async () => (await call('board', 'GET', url())).json() as View
const line = async (key: string) => (await view()).lines.find((item) => item.key === key)
async function save(items: object[], extra: object = {}) {
  return call('board', 'PATCH', url(), { items, updatedAt: (await view()).updatedAt, ...extra })
}
/** Lên lịch vào đầu tháng 10 của năm bàn giao. */
const schedule = async (key = 'board') =>
  scheduleHandover({ params: { startYear: String(YEAR) }, body: { updatedAt: (await view()).updatedAt }, user: users[key]!, ip: '127.0.0.1', headers: {} } as unknown as FastifyRequest, new Date(`${YEAR}-10-05T03:00:00Z`))

beforeAll(async () => {
  await people.add('board', 'BOARD')
  await people.add('manager', 'DEPARTMENT_MANAGER')
  for (const key of ['chair', 'vice', 'helper', 'old', 'oldVice', 'tech1', 'tech2', 'techNew']) await people.add(key)
  await people.add('left', null, { memberStatus: 'ALUMNI' })
  assetId = (await db.sharedAsset.create({ data: { name: `Fanpage ${tag}`, holderId: id('old'), backupId: id('helper') } })).id
  await app.ready()
})

afterAll(async () => {
  await app.close()
  const mine = { userId: { in: people.ids } }
  await db.memberNotice.deleteMany({ where: mine })
  await db.handover.deleteMany({ where: { year: YEAR } })
  await db.clubYear.deleteMany({ where: { startYear: YEAR } })
  await db.sharedAsset.deleteMany({ where: { id: assetId } })
  await people.remove()
})

describe('soạn bàn giao', () => {
  it('chưa đăng nhập 401, không phải Ban Chủ nhiệm 403', async () => {
    for (const [method, path] of [['GET', url()], ['PATCH', url()], ['POST', url('/schedule')], ['POST', url('/export')]] as const) {
      expect((await call(null, method, path, method === 'GET' ? undefined : {})).statusCode, path).toBe(401)
      expect((await call('manager', method, path, method === 'GET' ? undefined : {})).statusCode, path).toBe(403)
    }
    expect((await call(null, 'POST', '/portal/handover/x/accept')).statusCode).toBe(401)
  })

  it('mở trang không ghi gì; danh sách gom sẵn ba chức danh, đợt tuyển và đồ chung', async () => {
    const first = await view()
    expect(first).toMatchObject({ status: 'DRAFT', updatedAt: null, canSchedule: false })
    expect(first.lines.map((item) => item.key)).toEqual(expect.arrayContaining(['ROLE:CHAIR', 'ROLE:VICE_STANDING', 'ROLE:VICE_ACADEMIC', 'ROUND:year', `ASSET:${assetId}`]))
    expect(first.people.some((person) => person.id === id('left'))).toBe(false)
    expect(await db.handover.count({ where: { year: YEAR } })).toBe(0)
  })

  it('tự lưu rồi mở lại vẫn còn nguyên, lưu lại không ra hai dòng', async () => {
    const items = [{ key: 'ROLE:CHAIR', toUserId: id('chair'), note: 'Hẹn Khoa sớm' }, { key: 'OTHER:quy', title: 'Tiền quỹ', toUserId: id('helper') }]
    for (let turn = 0; turn < 2; turn++) expect((await save(items)).statusCode).toBe(200)
    expect(await line('ROLE:CHAIR')).toMatchObject({ to: { id: id('chair') }, note: 'Hẹn Khoa sớm' })
    expect(await line('OTHER:quy')).toMatchObject({ to: { id: id('helper') } })
    expect(await db.handoverItem.count({ where: { handover: { year: YEAR } } })).toBe(2)
    // Đồ chung gợi ý người đang giữ cho tới khi có người nhận vai của bạn ấy.
    expect(await line(`ASSET:${assetId}`)).toMatchObject({ to: { id: id('old') } })
  })

  it('bản cũ 409, dòng không có trong danh sách 409, người đã ra trường 422', async () => {
    expect((await call('board', 'PATCH', url(), { items: [], updatedAt: null })).statusCode).toBe(409)
    expect((await save([{ key: 'PROJECT:khong-co', toUserId: id('chair') }])).statusCode).toBe(409)
    expect((await save([{ key: 'ROLE:CHAIR', toUserId: id('left') }])).statusCode).toBe(422)
  })

  it('tải biên bản được khi còn đang soạn', async () => {
    const response = await call('board', 'POST', url('/export'), {})
    expect(response.statusCode, response.body).toBe(201)
  })
})

describe('lên lịch và nhận', () => {
  it('chưa tới tháng 10 thì 409', async () => {
    const response = await call('board', 'POST', url('/schedule'), { updatedAt: (await view()).updatedAt })
    expect(response.statusCode).toBe(409)
    expect(response.json().message).toContain(`01/10/${YEAR}`)
  })

  it('dưới 2 người, một bạn hai chức danh, hoặc tự giao cho mình thì không lên lịch được', async () => {
    await expect(schedule()).rejects.toMatchObject({ statusCode: 409 })
    await save([{ key: 'ROLE:VICE_STANDING', toUserId: id('chair') }])
    await expect(schedule()).rejects.toMatchObject({ statusCode: 409 })
    await save([{ key: 'ROLE:VICE_STANDING', toUserId: id('board') }])
    await expect(schedule()).rejects.toMatchObject({ statusCode: 403 })
  })

  it('lên lịch xong thì báo người nhận; lên lịch lần nữa 409', async () => {
    await save([{ key: 'ROLE:VICE_STANDING', toUserId: id('vice') }, { key: `ASSET:${assetId}`, toUserId: id('helper') }])
    expect(await schedule()).toMatchObject({ status: 'SCHEDULED' })
    await expect(schedule()).rejects.toMatchObject({ statusCode: 409 })
    const notices = (await call('chair', 'GET', '/portal/notifications')).json() as { items: { type: string; data: object }[] }
    expect(notices.items[0]).toMatchObject({ type: 'HANDOVER_ASSIGNED', data: { year: YEAR, waiting: 1 } })
    // Đã sang năm thì trang của năm đó vẫn dẫn được tới bàn giao.
    expect((await call('board', 'GET', `/admin/years/${YEAR}`)).json()).toMatchObject({ handover: 'SCHEDULED' })
    // Chưa ai đổi vai.
    expect(await db.userRole.count({ where: { userId: { in: [id('chair'), id('vice')] } } })).toBe(0)
  })

  it('người khác bấm nhận hộ thì 404; bấm hai lần chỉ ghi một lần; đồ chung đổi người giữ', async () => {
    const home = (await call('helper', 'GET', '/portal/me/home')).json() as { handover: { items: { id: string; kind: string; title: string }[] } }
    expect(home.handover.items.map((item) => item.kind)).toEqual(['TASK', 'ASSET'])
    const asset = home.handover.items[1]!
    expect((await call('chair', 'POST', `/portal/handover/${asset.id}/accept`)).statusCode).toBe(404)
    for (let turn = 0; turn < 2; turn++) expect((await call('helper', 'POST', `/portal/handover/${asset.id}/accept`)).json()).toMatchObject({ accepted: true })
    expect(await db.auditLog.count({ where: { action: 'handover.accept', targetId: asset.id } })).toBe(1)
    expect(await db.sharedAsset.findUniqueOrThrow({ where: { id: assetId } })).toMatchObject({ holderId: id('helper'), backupId: null })
    const after = (await call('helper', 'GET', '/portal/me/home')).json() as typeof home
    expect(after.handover.items).toHaveLength(1)
  })

  it('sau khi lên lịch: đổi được người chưa nhận, không đổi được phần đã nhận, không thêm việc', async () => {
    expect((await save([{ key: 'OTHER:quy', toUserId: id('vice') }])).statusCode).toBe(200)
    expect((await save([{ key: `ASSET:${assetId}`, toUserId: id('vice') }])).statusCode).toBe(409)
    expect((await save([{ key: 'OTHER:moi', title: 'Việc mới' }])).statusCode).toBe(409)
    expect((await save([{ key: `ASSET:${assetId}`, oldRemoved: true }])).statusCode).toBe(200)
    expect((await line(`ASSET:${assetId}`))!.oldRemovedAt).not.toBeNull()
  })

  it('người đang nhận vai vẫn sửa được dòng khác, nhưng không tự giao vai cho mình', async () => {
    await db.handoverItem.updateMany({ where: { handover: { year: YEAR }, refType: 'ROLE', refId: 'CHAIR' }, data: { toUserId: id('board') } })
    expect((await save([{ key: 'OTHER:quy', toUserId: id('old') }])).statusCode).toBe(200)
    expect((await save([{ key: 'ROLE:VICE_ACADEMIC', toUserId: id('board') }])).statusCode).toBe(403)
    await db.handoverItem.updateMany({ where: { handover: { year: YEAR }, refType: 'ROLE', refId: 'CHAIR' }, data: { toUserId: id('chair') } })
  })

  it('người đã nhận mà rời đi trước ngày bàn giao thì phần đó mở lại để chọn người khác', async () => {
    await rolledBack(async (tx) => {
      const mine = { toUserId: id('chair'), handover: { year: YEAR } }
      await tx.handoverItem.updateMany({ where: mine, data: { acceptedAt: new Date() } })
      await handOver(tx, { user: users.board!, ip: '127.0.0.1', headers: {} } as never, id('chair'), {}, { enforcePrivilegedMinimum: false }, new Date())
      expect(await tx.handoverItem.findMany({ where: mine, select: { acceptedAt: true } })).toEqual([{ acceptedAt: null }])
    })
  })
})

describe('đổi vai', () => {
  const start = termYearRange(SETTLE).from
  const at = (hours: number) => new Date(start.getTime() + hours * 3_600_000)
  const oldEnd = new Date(start.getTime() - 1000)
  const live = (tx: Prisma.TransactionClient, key: string) => tx.userRole.findMany({ where: { userId: id(key) }, select: { role: true, status: true, expiresAt: true } })
  const until = new Date(termYearRange(SETTLE).to.getTime() - 1000)

  async function setUp(tx: Prisma.TransactionClient, items: { ref: string; role: 'BOARD' | 'TECH_ADMIN'; position?: 'CHAIR' | 'VICE_STANDING'; from: string; to: string }[]) {
    await lockPrivilegedRoles(tx)
    await tx.siteSetting.deleteMany({})
    await tx.siteSetting.create({ data: { info: {}, termEndsAt: oldEnd } })
    const before = new Date(Date.now() - 3_600_000)
    for (const key of new Set(items.map((item) => item.from))) {
      const item = items.find(({ from }) => from === key)!
      await tx.userRole.create({ data: { userId: id(key), role: item.role, position: item.position ?? null, status: 'ACTIVE', startsAt: before, createdAt: before, expiresAt: oldEnd, reason: 'test' } })
    }
    await tx.clubYear.create({ data: { startYear: SETTLE } })
    await tx.auditLog.create({ data: { actorId: id('board'), action: 'handover.schedule', targetType: 'CLUB_YEAR', targetId: String(SETTLE), category: 'SECURITY', result: 'SUCCESS' } })
    return tx.handover.create({
      data: {
        year: SETTLE, effectiveAt: start, status: 'SCHEDULED',
        items: { create: items.map((item) => ({ kind: 'ROLE' as const, title: 'Vai', role: item.role, position: item.position ?? null, refType: 'ROLE', refId: item.ref, fromUserId: id(item.from), toUserId: id(item.to) })) },
      },
      include: { items: { orderBy: { id: 'asc' } } },
    })
  }
  const accept = (tx: Prisma.TransactionClient, itemId: string) => tx.handoverItem.update({ where: { id: itemId }, data: { acceptedAt: new Date() } })

  it('vai cũ chỉ tắt khi đã tới ngày và người mới đã nhận; chạy lại không nhân đôi', async () => {
    await rolledBack(async (tx) => {
      await tx.user.update({ where: { id: id('chair') }, data: { totpEnabledAt: new Date() } })
      const { id: handoverId, items } = await setUp(tx, [
        { ref: 'CHAIR', role: 'BOARD', position: 'CHAIR', from: 'old', to: 'chair' },
        { ref: 'VICE_STANDING', role: 'BOARD', position: 'VICE_STANDING', from: 'oldVice', to: 'vice' },
      ])
      await accept(tx, items[0]!.id)
      await settleHandover(tx, handoverId, at(-1))
      expect(await live(tx, 'chair')).toEqual([])

      await settleHandover(tx, handoverId, at(1))
      expect(await live(tx, 'chair')).toEqual([{ role: 'BOARD', status: 'ACTIVE', expiresAt: until }])
      expect(await live(tx, 'old')).toMatchObject([{ status: 'EXPIRED' }])
      expect(await live(tx, 'oldVice')).toMatchObject([{ status: 'ACTIVE' }])
      expect(await tx.siteSetting.findFirst()).toMatchObject({ termEndsAt: until })

      // Đã nhận nhưng chưa bật 2 bước: vai mới chờ, vai cũ vẫn còn.
      await accept(tx, items[1]!.id)
      for (const hour of [2, 3]) await settleHandover(tx, handoverId, at(hour))
      expect(await live(tx, 'vice')).toMatchObject([{ status: 'PENDING' }])
      expect(await live(tx, 'oldVice')).toMatchObject([{ status: 'ACTIVE' }])
      expect(await tx.handover.findUnique({ where: { id: handoverId } })).toMatchObject({ status: 'SCHEDULED' })

      await tx.userRole.updateMany({ where: { userId: id('vice') }, data: { status: 'ACTIVE' } })
      await settleHandover(tx, handoverId, at(4))
      expect(await live(tx, 'oldVice')).toMatchObject([{ status: 'EXPIRED' }])
      expect(await tx.handover.findUnique({ where: { id: handoverId } })).toMatchObject({ status: 'DONE' })
      expect(await live(tx, 'chair')).toHaveLength(1)
    })
  })

  it('người nhận đã ra trường thì không giao vai và vai cũ vẫn giữ', async () => {
    await rolledBack(async (tx) => {
      const { id: handoverId, items } = await setUp(tx, [{ ref: 'CHAIR', role: 'BOARD', position: 'CHAIR', from: 'old', to: 'left' }])
      await accept(tx, items[0]!.id)
      await settleHandover(tx, handoverId, at(1))
      expect(await live(tx, 'left')).toEqual([])
      expect(await live(tx, 'old')).toMatchObject([{ status: 'ACTIVE' }])
      expect(await tx.handover.findUnique({ where: { id: handoverId } })).toMatchObject({ status: 'SCHEDULED' })
    })
  })

  it('làm tiếp nhiệm kỳ mới thì kéo dài vai đang có', async () => {
    await rolledBack(async (tx) => {
      const { id: handoverId, items } = await setUp(tx, [{ ref: 'CHAIR', role: 'BOARD', position: 'CHAIR', from: 'old', to: 'old' }])
      await accept(tx, items[0]!.id)
      await settleHandover(tx, handoverId, at(1))
      expect(await live(tx, 'old')).toEqual([{ role: 'BOARD', status: 'ACTIVE', expiresAt: until }])
    })
  })

  it('quyền kỹ thuật vẫn cần người kỹ thuật thứ hai duyệt rồi vai cũ mới tắt', async () => {
    await rolledBack(async (tx) => {
      await tx.user.update({ where: { id: id('techNew') }, data: { totpEnabledAt: new Date() } })
      const { id: handoverId, items } = await setUp(tx, [{ ref: `tech:${id('tech1')}`, role: 'TECH_ADMIN', from: 'tech1', to: 'techNew' }])
      await accept(tx, items[0]!.id)
      for (const hour of [1, 2]) await settleHandover(tx, handoverId, at(hour))
      const decisions = await tx.roleDecision.findMany({ where: { userId: id('techNew') } })
      expect(decisions).toMatchObject([{ action: 'GRANT', status: 'PENDING', decidedById: id('board') }])
      expect(await live(tx, 'tech1')).toMatchObject([{ status: 'ACTIVE' }])

      const second = { user: { ...users.tech2!, roles: [{ role: 'TECH_ADMIN' as const, departmentId: null }] }, ip: '127.0.0.1', headers: {} }
      await executeDecisionInTx(tx, second, decisions[0]!.id, { enforcePrivilegedMinimum: false, now: at(3) })
      await settleHandover(tx, handoverId, at(4))
      expect(await live(tx, 'tech1')).toMatchObject([{ status: 'EXPIRED' }])
      expect(await live(tx, 'techNew')).toMatchObject([{ status: 'ACTIVE' }])
    })
  })
})
