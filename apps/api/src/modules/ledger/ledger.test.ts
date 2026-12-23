import { randomUUID } from 'node:crypto'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { testPeople } from '../../../test/people.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { vnDay } from '../../lib/vnTime.js'
import { createMemoryStorage } from '../files/storage.js'

const { storage } = createMemoryStorage()
const app = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage })
const people = testPeople(app)
const { call, tag, users } = people
const URL = '/admin/ledger'
const DAY = 24 * 3600 * 1000
/** Năm học xa trong quá khứ, chỉ bài này dùng, nên tổng đếm được chính xác. */
const YEAR = 2002
const YEARS = [YEAR, YEAR + 1]
/** Năm học không có trên Portal. */
const UNKNOWN = 2012
const far = { gte: new Date('2001-08-31T17:00:00Z'), lt: new Date('2004-08-31T17:00:00Z') }

type Entry = { id: string; title: string; amount: number; updatedAt: string; date: string; hasReceipt: boolean; archived: boolean }
type Ledger = { items: Entry[]; total: number; summary: { carried: number; income: number; expense: number; balance: number }; settlement: { id: string; budget: number | null; spent: number; missing: number } | null; locked: boolean }

let eventId = ''
const body = (data: object = {}) => ({ kind: 'EXPENSE', amount: 500_000, title: `Quà ${tag}`, date: `${YEAR}-10-16`, ...data })
async function create(data: object = {}) {
  const response = await call('board', 'POST', URL, body(data))
  expect(response.statusCode, response.body).toBe(201)
  return response.json() as Entry
}
const ledger = async (year = YEAR, query = '') => (await call('board', 'GET', `${URL}?year=${year}${query}`)).json() as Ledger
const patch = (entry: Pick<Entry, 'id' | 'updatedAt'>, data: object) => call('board', 'PATCH', `${URL}/${entry.id}`, { updatedAt: entry.updatedAt, ...data })
async function receipt(owner = 'board', data: { purpose?: 'RECEIPT' | 'AVATAR'; scanStatus?: 'CLEAN' | 'PENDING' } = {}) {
  const storageKey = `files/${randomUUID()}`
  await storage.put(storageKey, Buffer.from('anh'), 'image/jpeg')
  return (await db.storedFile.create({ data: { storageKey, originalName: 'hoa-don.jpg', mimeType: 'image/jpeg', size: 3, purpose: 'RECEIPT', scanStatus: 'CLEAN', uploadedById: users[owner]!.id, ...data } })).id
}
async function csvOf(url: string, payload?: object) {
  const created = await call('board', 'POST', url, payload)
  expect(created.statusCode, created.body).toBe(201)
  const file = await call('board', 'GET', `/portal/exports/${(created.json() as { id: string }).id}/download`)
  expect(file.statusCode).toBe(200)
  return file.body
}
const mine = () => ({ createdById: { in: people.ids } })

beforeAll(async () => {
  await people.add('board', 'BOARD')
  await people.add('chair', 'BOARD')
  await people.add('tech', 'TECH_ADMIN')
  await people.add('manager', 'DEPARTMENT_MANAGER')
  await people.add('member')
  const startAt = new Date(`${YEAR}-10-15T11:00:00Z`)
  await db.clubYear.createMany({ data: YEARS.map((startYear) => ({ startYear })), skipDuplicates: true })
  eventId = (await db.event.create({ data: { title: `Đón tân ${tag}`, slug: `don-tan-${tag}`, description: '', eventType: 'Giao lưu', startAt, endAt: startAt, createdById: users.board!.id, budget: 2_600_000 } })).id
  await app.ready()
})
beforeEach(async () => {
  await db.ledgerEntry.deleteMany({ where: { OR: [mine(), { occurredOn: far }] } })
})
afterAll(async () => {
  await app.close()
  await db.ledgerEntry.deleteMany({ where: mine() })
  await db.clubYear.deleteMany({ where: { startYear: { in: YEARS } } })
  await db.event.deleteMany({ where: mine() })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: people.ids } } })
  await people.remove()
})

describe('sổ thu chi', () => {
  it('chỉ Ban Chủ nhiệm xem và ghi được', async () => {
    const entry = await create({ receiptId: await receipt() })
    for (const [method, url] of [['GET', URL], ['GET', `${URL}/options`], ['POST', URL], ['PATCH', `${URL}/${entry.id}`], ['GET', `${URL}/${entry.id}/receipt`], ['POST', `${URL}/export`], ['POST', `${URL}/events/${eventId}/export`]] as const) {
      const payload = method === 'GET' ? undefined : {}
      expect((await call(null, method, url, payload)).statusCode).toBe(401)
      for (const user of ['member', 'manager', 'tech']) expect((await call(user, method, url, payload)).statusCode, `${user} ${url}`).toBe(403)
    }
  })

  it('tổng cộng đúng, khoản đã bỏ không tính, năm trước còn lại thì chuyển sang', async () => {
    await create({ kind: 'INCOME', amount: 6_000_000, eventId: null })
    await create({ amount: 850_000 })
    const wrong = await create({ amount: 999_000 })
    expect((await patch(wrong, { archived: true })).json()).toMatchObject({ archived: true })
    expect(await ledger()).toMatchObject({ total: 2, summary: { carried: 0, income: 6_000_000, expense: 850_000, balance: 5_150_000 } })
    expect(await ledger(YEAR + 1)).toMatchObject({ total: 0, items: [], settlement: null, summary: { carried: 5_150_000, income: 0, expense: 0, balance: 5_150_000 } })
  })

  it('xếp khoản vào năm học theo ngày Việt Nam: 31/08 năm cũ, 01/09 năm mới', async () => {
    const last = await create({ date: `${YEAR + 1}-08-31` })
    const first = await create({ date: `${YEAR + 1}-09-01` })
    expect((await ledger()).items.map(({ id }) => id)).toEqual([last.id])
    expect((await ledger(YEAR + 1)).items).toMatchObject([{ id: first.id, date: `${YEAR + 1}-09-01` }])
  })

  it('không gửi năm thì là năm học đang chạy; mỗi trang 20 dòng', async () => {
    const entry = await create({ date: vnDay(new Date()) })
    const now = (await call('board', 'GET', `${URL}?pageSize=100`)).json() as Ledger
    expect(now.items.some(({ id }) => id === entry.id)).toBe(true)
    await db.ledgerEntry.createMany({ data: Array.from({ length: 21 }, () => ({ kind: 'INCOME' as const, amount: 1000, title: tag, occurredOn: new Date(`${YEAR}-10-01T05:00:00Z`), createdById: users.board!.id })) })
    expect(await ledger()).toMatchObject({ total: 21, summary: { income: 21_000 } })
    expect((await ledger()).items).toHaveLength(20)
    expect((await ledger(YEAR, '&page=2')).items).toHaveLength(1)
  })

  it('quyết toán buổi: chi thực tế so với dự trù, còn thiếu mấy ảnh', async () => {
    await create({ amount: 1_200_000, eventId, receiptId: await receipt() })
    await create({ amount: 500_000, eventId })
    await create({ kind: 'INCOME', amount: 3_000_000, eventId })
    await patch(await create({ amount: 70_000, eventId }), { archived: true })
    const { settlement } = await ledger()
    expect(settlement).toEqual({ id: eventId, title: `Đón tân ${tag}`, budget: 2_600_000, spent: 1_700_000, missing: 1 })
  })

  it('sửa được; hai người cùng sửa thì người sau nhận 409', async () => {
    const entry = await create()
    const saved = await patch(entry, { amount: 450_000, eventId })
    expect(saved.statusCode, saved.body).toBe(200)
    expect(saved.json()).toMatchObject({ amount: 450_000, event: { id: eventId } })
    expect((await call('chair', 'PATCH', `${URL}/${entry.id}`, { amount: 1, updatedAt: entry.updatedAt })).statusCode).toBe(409)
    const log = await db.auditLog.findFirstOrThrow({ where: { action: 'ledger.update', targetId: entry.id } })
    expect(log).toMatchObject({ actorId: users.board!.id, metadata: { changed: ['amount', 'eventId'], before: { amount: '500.000 đ', event: null }, after: { amount: '450.000 đ', event: `Đón tân ${tag}` } } })
  })

  it('nhật ký chỉ ghi ô thật sự đổi, dù form luôn gửi đủ các ô; thay hay gỡ ảnh thì còn mã ảnh cũ', async () => {
    const first = await receipt()
    let entry = await create({ receiptId: first })
    /** Gửi đủ các ô như form, trả metadata của dòng nhật ký vừa ghi. */
    const save = async (data: object) => {
      await db.auditLog.deleteMany({ where: { targetId: entry.id } })
      const saved = await patch(entry, { ...body(), eventId: null, ...data })
      expect(saved.statusCode, saved.body).toBe(200)
      entry = saved.json() as Entry
      return (await db.auditLog.findFirst({ where: { targetId: entry.id } }))?.metadata
    }
    const { updatedAt } = entry
    expect(await save({})).toBeUndefined()
    expect(entry.updatedAt).toBe(updatedAt)
    expect(await save({ kind: 'INCOME' })).toEqual({ changed: ['kind'], before: { kind: 'Chi' }, after: { kind: 'Thu' } })
    expect(await save({ kind: 'INCOME', date: `${YEAR}-11-02` })).toEqual({ changed: ['date'], before: { date: `${YEAR}-10-16` }, after: { date: `${YEAR}-11-02` } })
    const second = await receipt()
    expect(await save({ kind: 'INCOME', date: `${YEAR}-11-02`, receiptId: second })).toEqual({ changed: ['receiptId'], before: { receiptId: first }, after: { receiptId: second } })
    expect(await save({ kind: 'INCOME', date: `${YEAR}-11-02`, receiptId: null })).toEqual({ changed: ['receiptId'], before: { receiptId: second }, after: { receiptId: null } })
  })

  it('trang Nhật ký hiện trước và sau của khoản vừa sửa', async () => {
    const entry = await create({ eventId })
    await patch(entry, { kind: 'INCOME', eventId: null })
    const log = await db.auditLog.findFirstOrThrow({ where: { action: 'ledger.update', targetId: entry.id } })
    expect((await call('board', 'GET', `/admin/audit-logs/${log.id}`)).json()).toMatchObject({
      summary: `đã sửa khoản Quà ${tag} trong sổ thu chi`,
      change: { before: ['Loại: Chi', `Buổi: Đón tân ${tag}`], after: ['Loại: Thu', 'Buổi: Để trống'] },
    })
  })

  describe('năm đã khép', () => {
    const lock = (lockedAt: Date | null) => db.clubYear.update({ where: { startYear: YEAR }, data: { lockedAt } })
    afterEach(() => lock(null))

    it('chỉ xem: ghi, sửa, bỏ, lấy lại, chuyển ngày vào hay ra đều 409 và số dư không đổi', async () => {
      const inside = await create()
      const dropped = (await patch(await create({ amount: 70_000 }), { archived: true })).json() as Entry
      const outside = await create({ date: `${YEAR + 1}-10-01`, amount: 1000 })
      await lock(new Date())
      const before = await ledger()
      expect(before).toMatchObject({ locked: true, summary: { expense: 500_000 } })
      const into = [await call('board', 'POST', URL, body()), await patch(outside, { date: `${YEAR}-12-01` })]
      for (const response of into) {
        expect(response.statusCode).toBe(409)
        // Năm đang chọn đã khép thì lỗi nằm ở ô ngày.
        expect(response.json()).toMatchObject({ field: 'date' })
      }
      for (const response of [await patch(inside, { amount: 5_000_000 }), await patch(inside, { archived: true }), await patch(inside, { date: `${YEAR + 1}-10-01` }), await patch(dropped, { archived: false })]) {
        expect(response.statusCode).toBe(409)
        expect((response.json() as { message: string }).message).toContain('đã chốt')
      }
      expect(await ledger()).toEqual(before)
    })

    it('mở lại năm thì sửa được', async () => {
      const entry = await create()
      await lock(new Date())
      expect((await patch(entry, { amount: 1 })).statusCode).toBe(409)
      await lock(null)
      expect(await ledger()).toMatchObject({ locked: false })
      expect((await patch(entry, { amount: 1 })).statusCode).toBe(200)
    })
  })

  it('gõ nhầm sang năm học chưa có trên Portal thì báo ở ô ngày (422), không tạo thêm năm', async () => {
    const entry = await create()
    for (const response of [await call('board', 'POST', URL, body({ date: `${UNKNOWN}-10-16` })), await patch(entry, { date: `${UNKNOWN}-10-16` })]) {
      expect(response.statusCode).toBe(422)
      expect(response.json()).toMatchObject({ issues: [{ path: ['date'], message: `Portal chưa có năm học ${UNKNOWN}-${UNKNOWN + 1}. Bạn xem lại ngày giúp nhé.` }] })
    }
    expect(await db.clubYear.count({ where: { startYear: UNKNOWN } })).toBe(0)
    expect((await ledger()).items).toMatchObject([{ id: entry.id, date: `${YEAR}-10-16` }])
  })

  it('khoản đã bỏ thì không sửa được nữa (409), lấy lại thì được; dòng vẫn còn trong database', async () => {
    const entry = await create()
    expect((await patch(entry, { archived: false })).statusCode).toBe(409)
    const archived = (await patch(entry, { archived: true })).json() as Entry
    expect((await patch(archived, { title: 'Khác' })).statusCode).toBe(409)
    expect((await patch(archived, { archived: true })).statusCode).toBe(409)
    expect((await ledger()).total).toBe(0)
    expect(await db.ledgerEntry.count({ where: { id: entry.id } })).toBe(1)
    expect((await patch(archived, { archived: false })).statusCode).toBe(200)
    expect((await ledger()).total).toBe(1)
    const logs = await db.auditLog.findMany({ where: { targetId: entry.id }, orderBy: { createdAt: 'asc' }, select: { action: true } })
    expect(logs.map(({ action }) => action)).toEqual(['ledger.create', 'ledger.archive', 'ledger.restore'])
  })

  it('các buổi để chọn: trong năm và sát hai đầu năm', async () => {
    const options = async (year: number) => ((await call('board', 'GET', `${URL}/options?year=${year}`)).json() as { events: { id: string }[] }).events.map(({ id }) => id)
    expect(await options(YEAR)).toContain(eventId)
    // Buổi giữa tháng 10 còn trong ba tháng sau khi năm trước kết thúc.
    expect(await options(YEAR - 1)).toContain(eventId)
    expect(await options(YEAR + 1)).not.toContain(eventId)
    expect((await call('board', 'GET', `${URL}/options?year=abc`)).statusCode).toBe(422)
  })

  it('không tìm thấy thì 404', async () => {
    const noImage = await create()
    expect((await call('board', 'PATCH', `${URL}/khong-co`, { title: 'X', updatedAt: new Date().toISOString() })).statusCode).toBe(404)
    expect((await call('board', 'GET', `${URL}/${noImage.id}/receipt`)).statusCode).toBe(404)
    expect((await call('board', 'POST', `${URL}/events/khong-co/export`)).statusCode).toBe(404)
  })

  it('sai ô nào báo ô đó (422)', async () => {
    const future = vnDay(new Date(Date.now() + 2 * DAY))
    for (const [data, field] of [
      [{ amount: 0 }, 'amount'], [{ amount: -5 }, 'amount'], [{ amount: 1.5 }, 'amount'], [{ amount: 2_000_000_000 }, 'amount'], [{ title: ' ' }, 'title'],
      [{ date: future }, 'date'], [{ date: '0026-10-16' }, 'date'], [{ kind: 'LOAN' }, 'kind'], [{ eventId: 'khong-co' }, 'eventId'], [{ receiptId: 'khong-co' }, 'receiptId'],
    ] as const) {
      const response = await call('board', 'POST', URL, body(data))
      expect(response.statusCode, field).toBe(422)
      expect((response.json() as { issues: { path: string[] }[] }).issues[0]!.path).toEqual([field])
    }
    // Tên khoản luôn nằm trên một dòng.
    expect((await create({ title: ` Nước\n=1+1 ` })).title).toBe('Nước =1+1')
    // Không tự khai được người ghi.
    expect((await call('board', 'POST', URL, body({ createdById: users.member!.id }))).statusCode).toBe(422)
    expect((await call('board', 'GET', `${URL}?year=abc`)).statusCode).toBe(422)
  })

  it('ảnh hóa đơn: chỉ ảnh của mình, đã quét, chưa gắn khoản khác', async () => {
    const used = await receipt()
    const entry = await create({ receiptId: used })
    expect(entry).toMatchObject({ hasReceipt: true })
    expect(entry).not.toHaveProperty('receiptId')
    const image = await call('board', 'GET', `${URL}/${entry.id}/receipt`)
    expect(image).toMatchObject({ statusCode: 200, body: 'anh' })
    expect(image.headers['cache-control']).toBe('private, no-store')
    // Đường tải ảnh chung của thành viên không mở được ảnh hóa đơn.
    expect((await call('board', 'GET', `/portal/files/${used}`)).statusCode).toBe(404)
    for (const receiptId of [used, await receipt('chair'), await receipt('board', { purpose: 'AVATAR' }), await receipt('board', { scanStatus: 'PENDING' })]) {
      expect((await call('board', 'POST', URL, body({ receiptId }))).statusCode).toBe(422)
    }
    const later = await create()
    expect((await patch(later, { receiptId: await receipt() })).json()).toMatchObject({ hasReceipt: true })
    // Bỏ khoản rồi thì ảnh cũng thôi mở được.
    await patch(entry, { archived: true })
    expect((await call('board', 'GET', `${URL}/${entry.id}/receipt`)).statusCode).toBe(404)
  })

  it('tải sổ và bảng quyết toán: đủ tổng, công thức trong ô bị vô hiệu', async () => {
    expect((await call('board', 'POST', `${URL}/export`, { year: YEAR })).statusCode).toBe(409)
    expect((await call('board', 'POST', `${URL}/events/${eventId}/export`)).statusCode).toBe(409)
    await create({ kind: 'INCOME', amount: 2_000_000, title: 'Quỹ học kỳ 1' })
    await create({ amount: 3_000_000, title: '=HYPERLINK("x")', eventId })
    await patch(await create({ title: 'Ghi nhầm' }), { archived: true })
    const book = await csvOf(`${URL}/export`, { year: YEAR })
    expect(book).toContain("'=HYPERLINK")
    expect(book).toMatch(/16\/10\/2002,Quỹ học kỳ 1,.*,Không cần,.*,2000000,/)
    expect(book).toContain('Tổng cộng,,,,2000000,3000000')
    expect(book).toContain('Đang có,,,,-1000000,')
    expect(book).not.toContain('Ghi nhầm')
    const settlement = await csvOf(`${URL}/events/${eventId}/export`)
    expect(settlement).toContain('Vượt dự trù,400000')
    expect(settlement).not.toContain('Quỹ học kỳ 1')
  })
})
