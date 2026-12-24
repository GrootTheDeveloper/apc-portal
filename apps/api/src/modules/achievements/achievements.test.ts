import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testPeople } from '../../../test/people.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { ConsentPurpose, Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { personalDataRows } from '../privacy/personalData.js'
import { yearOf } from './works.js'
import { hasTransparency } from '../files/service.js'
import { createMemoryStorage } from '../files/storage.js'

/** Thành tích tự thêm, ghim, ẩn, và phần Hành trình khách thấy. */
const { storage } = createMemoryStorage()
const app = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage })
const people = testPeople(app)
const { tag, call, users } = people
const NOW_YEAR = schoolYearOf(new Date())
const DAY = 86_400_000
const code = `tt-${tag}`
let departmentId = ''
let newYears: number[] = []

type Item = { key: string; id: string | null; kind: string; title: string; detail: string; year: number; month: number | null; source: string; status: string; proofUrl: string | null; reviewNote: string | null }
const award = { title: 'Giải Ba khối chuyên Tin', organizer: 'Hội thi toàn quốc', year: 2024, month: 8, proofUrl: 'https://example.com/minh-chung' }
const add = async (key = 'me', data: object = {}) => (await call(key, 'POST', '/portal/me/achievements', { ...award, ...data })).json<{ id: string; updatedAt: string; status: string }>()
const showcase = async () => (await call('me', 'GET', '/portal/me/showcase')).json<{ items: Item[]; pins: string[]; hidden: string[]; publicProfile: boolean; shareCode: string | null }>()
const profile = async () => (await call(null, 'POST', '/public/members/by-code', { code })).json()
const waiting = async () => (await call('board', 'GET', '/admin/today')).json().tasks.find((task: { kind: string }) => task.kind === 'ACHIEVEMENTS')?.count ?? 0
const consentKey = (purpose: ConsentPurpose) => ({ subjectType: 'USER', subjectId: users.me!.id, purpose }) as const
const agree = (...purposes: ConsentPurpose[]) => db.$transaction(async (tx) => { for (const purpose of purposes) await recordConsent(tx, consentKey(purpose)) })

const event = (title: string, startAt: Date, data: Partial<Prisma.EventUncheckedCreateInput> = {}) =>
  db.event.create({
    data: { title, slug: `${tag}-${randomUUID()}`, description: 'x', eventType: 'Workshop', audience: 'PUBLIC', status: 'ENDED', createdById: users.board!.id, startAt, endAt: new Date(startAt.getTime() + 3_600_000), ...data },
  })

beforeAll(async () => {
  await app.ready()
  departmentId = (await db.department.create({ data: { name: `Chuyên môn ${tag}`, code: `tt-${tag}` } })).id
  await people.add('me', null, { departmentId, shareCode: code, joinedAt: new Date(`${NOW_YEAR - 2}-10-14T03:00:00Z`), avatarUrl: '/api/portal/files/x', avatarCutout: true })
  await people.add('other', null, { departmentId })
  await people.add('board', 'BOARD')
})

afterAll(async () => {
  await db.eventRegistration.deleteMany({ where: { event: { createdById: { in: people.ids } } } })
  await db.event.deleteMany({ where: { createdById: { in: people.ids } } })
  await db.project.deleteMany({ where: { createdById: { in: people.ids } } })
  await db.clubYearOfficer.deleteMany({ where: { userId: { in: people.ids } } })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: people.ids } } })
  await people.remove()
  await db.clubYear.deleteMany({ where: { startYear: { in: newYears } } })
  await db.department.delete({ where: { id: departmentId } })
  await app.close()
  await db.$disconnect()
})

describe('thêm, sửa, xóa', () => {
  it('chưa đăng nhập thì 401; thêm xong là đang chờ; link, tháng và năm sai thì 422', async () => {
    expect((await call(null, 'POST', '/portal/me/achievements', award)).statusCode).toBe(401)
    expect((await call('me', 'POST', '/portal/me/achievements', award)).statusCode).toBe(201)
    for (const proofUrl of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.com/a', 'https://a:b@example.com']) {
      expect((await call('me', 'POST', '/portal/me/achievements', { ...award, proofUrl })).statusCode, proofUrl).toBe(422)
    }
    for (const year of [1999, yearOf(new Date()) + 1]) expect((await call('me', 'POST', '/portal/me/achievements', { ...award, year })).statusCode).toBe(422)
    for (const month of [0, 13]) expect((await call('me', 'POST', '/portal/me/achievements', { ...award, month })).statusCode).toBe(422)
    expect((await showcase()).items).toMatchObject([{ kind: 'AWARD', source: 'SELF', status: 'PENDING', title: award.title, detail: award.organizer, year: 2024, month: 8, proofUrl: award.proofUrl }])
  })

  it('giải đã xác nhận: chỉ thêm tháng thì vẫn xác nhận, đổi phần khác thì phải xem lại', async () => {
    const { id } = await add()
    await db.achievement.update({ where: { id }, data: { status: 'APPROVED', month: null } })
    expect((await call('me', 'PATCH', `/portal/me/achievements/${id}`, { ...award, month: 5 })).json()).toMatchObject({ status: 'APPROVED', month: 5 })
    expect((await call('me', 'PATCH', `/portal/me/achievements/${id}`, { ...award, month: 5, title: 'Giải Nhất' })).json()).toMatchObject({ status: 'PENDING', title: 'Giải Nhất' })
    await call('me', 'DELETE', `/portal/me/achievements/${id}`)
  })

  it('người khác sửa, xóa thì 404; xóa chỉ là cất đi', async () => {
    const { id } = await add()
    expect((await call('other', 'PATCH', `/portal/me/achievements/${id}`, award)).statusCode).toBe(404)
    expect((await call('other', 'DELETE', `/portal/me/achievements/${id}`)).statusCode).toBe(404)
    expect((await call('me', 'DELETE', `/portal/me/achievements/${id}`)).statusCode).toBe(200)
    expect((await db.achievement.findUniqueOrThrow({ where: { id } })).status).toBe('ARCHIVED')
    expect((await showcase()).items.some((item) => item.id === id)).toBe(false)
    expect((await call('me', 'PATCH', `/portal/me/achievements/${id}`, award)).statusCode).toBe(404)
  })

  it('ảnh minh chứng: chỉ nhận ảnh của mình đúng mục đích đã quét, chỉ chính chủ và Ban Chủ nhiệm xem được', async () => {
    const photo = async (owner: string, data: Partial<Prisma.StoredFileUncheckedCreateInput> = {}) => {
      const storageKey = `${tag}/${randomUUID()}`
      await storage.put(storageKey, Buffer.from('anh'), 'image/png')
      return (await db.storedFile.create({ data: { storageKey, originalName: 'a.png', mimeType: 'image/png', size: 3, purpose: 'ACHIEVEMENT_PROOF', scanStatus: 'CLEAN', uploadedById: users[owner]!.id, ...data } })).id
    }
    for (const bad of [await photo('other'), await photo('me', { purpose: 'AVATAR' }), await photo('me', { scanStatus: 'PENDING' }), await photo('me', { scanStatus: 'REJECTED' })]) {
      expect((await call('me', 'POST', '/portal/me/achievements', { ...award, proofFileIds: [await photo('me'), bad] })).statusCode).toBe(422)
    }
    const files = await Promise.all(Array.from({ length: 6 }, () => photo('me')))
    expect((await call('me', 'POST', '/portal/me/achievements', { ...award, proofFileIds: files })).statusCode).toBe(422)

    type Saved = { id: string; proofs: { id: string; fileId: string }[] }
    const save = async (proofFileIds?: string[]) => (await call('me', 'PATCH', `/portal/me/achievements/${id}`, { ...award, proofFileIds })).json<Saved>()
    const fileIdsOf = ({ proofs }: Saved) => proofs.map((proof) => proof.fileId)
    const created = (await call('me', 'POST', '/portal/me/achievements', { ...award, proofUrl: '', proofFileIds: files.slice(0, 2) })).json<Saved>()
    const { id } = created
    expect(fileIdsOf(created)).toEqual(files.slice(0, 2))
    expect((await call('me', 'PATCH', `/portal/me/achievements/${id}`, { ...award, proofFileIds: [await photo('other')] })).statusCode).toBe(422)
    // Gửi thì thay đúng thứ tự mới, không gửi thì giữ nguyên.
    const swapped = await save([files[2]!, files[0]!])
    expect(fileIdsOf(swapped)).toEqual([files[2], files[0]])
    expect(fileIdsOf(await save())).toEqual([files[2], files[0]])

    const proofId = (await save()).proofs[0]!.id
    const mine = `/portal/me/achievements/${id}/proofs/${proofId}`
    const admin = `/admin/achievements/${id}/proofs/${proofId}`
    expect((await call('me', 'GET', mine)).body).toBe('anh')
    expect((await call('board', 'GET', admin)).body).toBe('anh')
    expect((await call(null, 'GET', mine)).statusCode).toBe(401)
    expect((await call('other', 'GET', mine)).statusCode).toBe(404)
    expect((await call('other', 'GET', admin)).statusCode).toBe(403)
    expect((await call('other', 'GET', `/portal/files/${files[2]}`)).statusCode).toBe(404)
    expect((await call(null, 'GET', `/public/files/${files[2]}`)).statusCode).toBe(404)
    expect((await personalDataRows(users.me!.id, ['ACTIVITY'])).some((row) => JSON.stringify(row).includes(mine))).toBe(true)
    expect((await save([])).proofs).toEqual([])
    expect((await call('me', 'GET', mine)).statusCode).toBe(404)
  })

  it('mỗi bạn tối đa 30 mục', async () => {
    await db.achievement.createMany({ data: Array.from({ length: 30 }, () => ({ ...award, userId: users.other!.id })) })
    expect((await call('other', 'POST', '/portal/me/achievements', award)).statusCode).toBe(409)
    await db.achievement.deleteMany({ where: { userId: users.other!.id } })
  })
})

describe('Ban Chủ nhiệm xác nhận', () => {
  it('trả lại rồi sửa, xác nhận; bản cũ và sai bước là 409; có báo ở chuông và nhật ký', async () => {
    expect((await call('me', 'GET', '/admin/achievements')).statusCode).toBe(403)
    const before = await waiting()
    const { id, updatedAt } = await add()
    expect(await waiting()).toBe(before + 1)
    const url = `/admin/achievements/${id}`
    expect((await call('me', 'POST', `${url}/approve`, { updatedAt })).statusCode).toBe(403)
    expect((await call('me', 'POST', `${url}/return`, { updatedAt, note: 'x' })).statusCode).toBe(403)
    expect((await call('board', 'POST', `${url}/return`, { updatedAt, note: ' ' })).statusCode).toBe(422)
    expect((await call('board', 'POST', `${url}/return`, { updatedAt, note: 'Bạn thêm link nhé.' })).json()).toMatchObject({ status: 'RETURNED', reviewNote: 'Bạn thêm link nhé.', person: { id: users.me!.id } })
    const notices = async () => (await call('me', 'GET', '/portal/notifications')).json().items.map(({ type, data }: { type: string; data: object }) => ({ type, data }))
    expect(await notices()).toEqual([{ type: 'ACHIEVEMENT_RETURNED', data: { title: award.title, note: 'Bạn thêm link nhé.' } }])

    const edited = (await call('me', 'PATCH', `/portal/me/achievements/${id}`, { ...award, title: 'Giải Nhì' })).json()
    expect(edited).toMatchObject({ status: 'PENDING', reviewNote: null })
    expect((await call('board', 'POST', `${url}/approve`, { updatedAt })).statusCode).toBe(409)
    expect((await call('board', 'POST', `${url}/approve`, { updatedAt: edited.updatedAt })).statusCode).toBe(200)
    expect(await notices()).toEqual([{ type: 'ACHIEVEMENT_APPROVED', data: { title: 'Giải Nhì' } }])
    const { updatedAt: latest } = await db.achievement.findUniqueOrThrow({ where: { id } })
    expect((await call('board', 'POST', `${url}/approve`, { updatedAt: latest })).statusCode).toBe(409)

    const { items, counts } = (await call('board', 'GET', '/admin/achievements?status=APPROVED&pageSize=100')).json()
    expect(items.find((item: Item) => item.id === id)).toMatchObject({ title: 'Giải Nhì', reviewer: { fullName: `Bạn board ${tag}` }, person: { fullName: `Bạn me ${tag}` } })
    expect(counts.approved).toBeGreaterThan(0)
    const logs = await db.auditLog.findMany({ where: { targetId: id }, orderBy: { createdAt: 'asc' }, select: { action: true } })
    expect(logs.map((log) => log.action)).toEqual(['achievement.return', 'achievement.approve'])
    expect((await personalDataRows(users.me!.id, ['ACTIVITY'])).some((row) => row['Mục'] === 'Giải Nhì' && row['Giá trị'] === award.proofUrl)).toBe(true)
    // Xác nhận nhầm thì rút lại được.
    expect((await call('board', 'POST', `${url}/return`, { updatedAt: latest, note: 'Xem lại năm nhé.' })).json()).toMatchObject({ status: 'RETURNED' })
  })

  it('không tự xác nhận giải của mình, và giải đó không tính vào việc của mình', async () => {
    const before = await waiting()
    const { id, updatedAt } = await add('board')
    expect(await waiting()).toBe(before)
    const response = await call('board', 'POST', `/admin/achievements/${id}/approve`, { updatedAt })
    expect(response.statusCode).toBe(403)
    expect(response.json().message).toBe('Giải này là của bạn nên cần một bạn khác trong Ban Chủ nhiệm xác nhận.')
  })
})

describe('trang công khai', () => {
  it('gom giải, dự án, buổi theo đồng ý; giải chờ, mục ẩn, minh chứng không lộ ra', async () => {
    const me = users.me!.id
    await db.achievement.deleteMany({ where: { userId: me } })
    const own = await db.achievement.create({ data: { ...award, userId: me, status: 'APPROVED', reviewedAt: new Date() } })
    const pending = await db.achievement.create({ data: { ...award, userId: me, title: 'Giải còn chờ' } })
    const contest = async (title: string, data: Partial<Prisma.EventUncheckedCreateInput>) => {
      const { id: eventId } = await event(title, new Date(`${NOW_YEAR}-03-10T03:00:00Z`), { eventType: 'Cuộc thi', ...data })
      const prize = await db.eventPrize.create({ data: { eventId, name: 'Nhất' } })
      return db.eventRegistration.create({ data: { eventId, userId: me, registrationCode: randomUUID(), prizeId: prize.id } })
    }
    const won = await contest('Cuộc thi đã báo', { resultsPublishedAt: new Date() })
    await contest('Cuộc thi chưa báo', {})
    await contest('Cuộc thi nội bộ', { resultsPublishedAt: new Date(), audience: 'CLUB' })
    const project = (title: string, status: 'PUBLISHED' | 'DRAFT', data: Partial<Prisma.ProjectUncheckedCreateInput> = {}, member: { leftAt?: Date } = {}) =>
      db.project.create({ data: { title, slug: `${tag}-${randomUUID()}`, description: 'x', status, createdById: users.board!.id, ...data, members: { create: { userId: me, part: 'Giao diện', ...member } } } })
    const left = await project('Đã rời', 'PUBLISHED', {}, { leftAt: new Date() })
    const active = await project('Đang làm', 'PUBLISHED')
    await project('Chưa đăng', 'DRAFT')
    const organized = await event('Buổi năm ngoái', new Date(`${NOW_YEAR - 1}-10-10T03:00:00Z`), { attendanceFinalizedAt: new Date(), organizers: { create: { userId: me, label: 'Đứng lớp' } } })
    await db.eventRegistration.create({ data: { eventId: organized.id, userId: users.other!.id, registrationCode: randomUUID(), attendanceStatus: 'PRESENT' } })
    await event('Buổi nội bộ', new Date(Date.now() - DAY), { audience: 'CLUB', organizers: { create: { userId: me, label: 'Đứng lớp' } } })
    const known = (await db.clubYear.findMany({ select: { startYear: true } })).map((row) => row.startYear)
    newYears = [NOW_YEAR - 2, NOW_YEAR - 1].filter((year) => !known.includes(year))
    await db.clubYear.createMany({ data: newYears.map((startYear) => ({ startYear, status: 'CLOSED' as const })) })
    await db.clubYearOfficer.create({ data: { year: NOW_YEAR - 1, position: 'CHAIR', userId: me, fullName: 'x' } })
    await db.clubYearMember.create({ data: { year: NOW_YEAR - 2, userId: me, departmentId } })

    await agree('PUBLIC_NAME')
    expect(await profile()).toMatchObject({ avatarCutout: false, joinedAt: null, office: { title: 'Chủ nhiệm', year: NOW_YEAR - 1 }, journey: { pins: [], awards: [], projects: [], years: [] } })
    expect((await showcase()).publicProfile).toBe(false)
    await agree('PUBLIC_PROFILE', 'PUBLIC_PHOTO')

    const key = { own: `achievement:${own.id}`, pending: `achievement:${pending.id}`, won: `prize:${won.id}`, left: `project:${left.id}`, active: `project:${active.id}`, organized: `event:${organized.id}` }
    const mine = await showcase()
    expect(mine).toMatchObject({ publicProfile: true, shareCode: code, pins: [], hidden: [] })
    expect(mine.items.map((item) => item.key).sort()).toEqual(Object.values(key).sort())

    const put = (body: object) => call('me', 'PUT', '/portal/me/showcase', body)
    expect((await call(null, 'PUT', '/portal/me/showcase', { pins: [], hidden: [] })).statusCode).toBe(401)
    for (const pins of [[key.pending], ['event:khong-co'], [key.own, key.won, key.left, key.active]]) expect((await put({ pins, hidden: [] })).statusCode).toBe(422)
    expect((await put({ pins: [key.won, key.own, key.left], hidden: [key.left, 'event:khong-co'] })).json()).toMatchObject({ pins: [key.won, key.own], hidden: [key.left] })

    const page = await profile()
    expect(page).toMatchObject({ avatarCutout: true, joinedAt: `${NOW_YEAR - 2}-10-14T03:00:00.000Z` })
    expect(page.journey).toEqual({
      pins: [key.won, key.own],
      awards: [
        { key: key.won, title: 'Giải Nhất', organizer: 'Cuộc thi đã báo', year: NOW_YEAR, month: expect.any(Number), fromClub: true },
        { key: key.own, title: award.title, organizer: award.organizer, year: 2024, month: 8, fromClub: false },
      ].sort((a, b) => b.year - a.year),
      projects: [{ key: key.active, slug: active.slug, title: 'Đang làm', summary: '', stage: 'BUILDING', stageNote: null, thumbnailUrl: null, part: 'Giao diện' }],
      years: [
        { year: NOW_YEAR - 1, title: 'Chủ nhiệm', organized: [{ key: key.organized, slug: organized.slug, title: 'Buổi năm ngoái', eventType: 'Workshop', coverImageUrl: null, label: 'Đứng lớp', note: '1 bạn có mặt' }], joined: null },
        { year: NOW_YEAR - 2, title: `Thành viên Ban Chuyên môn ${tag}`, organized: [], joined: { at: `${NOW_YEAR - 2}-10-14T03:00:00.000Z`, department: `Ban Chuyên môn ${tag}` } },
      ],
    })
    for (const secret of [award.proofUrl, 'Giải còn chờ', 'nội bộ', 'chưa báo', 'Chưa đăng']) expect(JSON.stringify(page)).not.toContain(secret)

    // Dự án đang ẩn tạm rời web rồi trở lại thì vẫn ẩn.
    await db.project.update({ where: { id: left.id }, data: { status: 'DRAFT' } })
    expect((await put({ pins: [], hidden: [] })).statusCode).toBe(200)
    await db.project.update({ where: { id: left.id }, data: { status: 'PUBLISHED' } })
    expect((await showcase()).hidden).toEqual([key.left])

    await db.$transaction((tx) => revokeConsent(tx, consentKey('PUBLIC_PROFILE')))
    expect((await profile()).journey).toEqual({ pins: [], awards: [], projects: [], years: [] })
  })

  it('ảnh đại diện nền trong thì được nhận là ảnh tách nền, gỡ ảnh thì thôi', async () => {
    const header = (flags: number) => Buffer.concat([Buffer.from('RIFF0000WEBPVP8X0000'), Buffer.from([flags])])
    expect([hasTransparency(header(0x10)), hasTransparency(header(0x08)), hasTransparency(Buffer.from('x'))]).toEqual([true, false, false])
    const save = async (transparent: boolean) => {
      const file = await db.storedFile.create({ data: { storageKey: randomUUID(), originalName: 'a.webp', mimeType: 'image/webp', size: 1, purpose: 'AVATAR', scanStatus: 'CLEAN', transparent, uploadedById: users.me!.id } })
      const { updatedAt } = (await call('me', 'GET', '/portal/me/profile')).json()
      expect((await call('me', 'PATCH', '/portal/me/profile', { avatarFileId: file.id, updatedAt })).statusCode).toBe(200)
      await db.storedFile.delete({ where: { id: file.id } })
      return (await db.user.findUniqueOrThrow({ where: { id: users.me!.id } })).avatarCutout
    }
    expect([await save(false), await save(true)]).toEqual([false, true])
    const current = (await call('me', 'GET', '/portal/me/profile')).json()
    const response = await call('me', 'PATCH', '/portal/me/profile', { avatarFileId: null, updatedAt: current.updatedAt })
    expect(response.statusCode).toBe(200)
    expect(await db.user.findUniqueOrThrow({ where: { id: users.me!.id } })).toMatchObject({ avatarUrl: null, avatarCutout: false })
  })
})
