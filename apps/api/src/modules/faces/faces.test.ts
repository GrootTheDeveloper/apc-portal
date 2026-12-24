import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { ConsentPurpose, Prisma, Role } from '../../db/generated/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { createMemoryStorage } from '../files/storage.js'
import { getPublicProfile, lastBoard } from './people.js'

// Trang Gương mặt: phần khách xem, phần Ban Chủ nhiệm, và lời mời. Đăng nhập giả bằng header `x-test-user`.
const tag = randomUUID().slice(0, 8)
const { storage } = createMemoryStorage()
const app = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage })
type Key = 'board' | 'head' | 'me' | 'other' | 'alumna'
const users = {} as Record<Key, AuthUser>
app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as Key | undefined
  request.user = key ? users[key] : null
})

let departmentId: string
const userIds: string[] = []
const contactIds: string[] = []

const call = (user: Key | null, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object) =>
  app.inject({ method, url, ...(payload ? { payload } : {}), headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) } })

const key = (userId: string, purpose: ConsentPurpose) => ({ subjectType: 'USER', subjectId: userId, purpose }) as const
const consent = (userId: string, ...purposes: ConsentPurpose[]) =>
  db.$transaction(async (tx) => {
    for (const purpose of purposes) await recordConsent(tx, key(userId, purpose))
  })
const revoke = (userId: string, purpose: ConsentPurpose) => db.$transaction((tx) => revokeConsent(tx, key(userId, purpose)))

async function makeUser(name: string, extra: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  const user = await db.user.create({
    data: {
      username: `gm-${name}-${tag}`,
      email: `gm-${name}-${tag}@test.local`,
      passwordHash: 'hash',
      fullName: `Người ${name} ${tag}`,
      studentId: `MSSV-${name}-${tag}`,
      phoneNumber: '0900000999',
      cohort: 'Khóa 4',
      major: 'Kỹ thuật phần mềm',
      skills: ['Thiết kế'],
      links: ['https://github.com/ban-nay'],
      linkUrl: 'https://cu.test',
      status: 'ACTIVE',
      mustChangePassword: false,
      departmentId,
      shareCode: `${name}-${tag}`.slice(0, 20),
      ...extra,
    },
  })
  userIds.push(user.id)
  return user
}
const giveRole = (userId: string, role: Role, extra: Partial<Prisma.UserRoleUncheckedCreateInput> = {}) =>
  db.userRole.create({ data: { userId, role, status: 'ACTIVE', startsAt: new Date(0), expiresAt: new Date(Date.now() + 86_400_000), reason: 'test', ...extra } })

async function makeFile(uploadedById: string, purpose: 'AVATAR' | 'COVER' = 'AVATAR') {
  const storageKey = `files/${randomUUID()}`
  await storage.put(storageKey, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png')
  const file = await db.storedFile.create({
    data: { storageKey, originalName: 'a.png', mimeType: 'image/png', size: 8, purpose, visibility: 'INTERNAL', scanStatus: 'CLEAN', uploadedById },
  })
  return file.id
}

async function makeAlumnus(name: string, extra: Partial<Prisma.ContactUncheckedCreateInput> = {}) {
  const contact = await db.contact.create({
    data: { fullName: `Cựu ${name} ${tag}`, groups: ['ALUMNI'], phoneNumber: '0900000888', email: `cuu-${name}-${tag}@test.local`, pastRole: 'Chủ nhiệm đầu tiên', cohort: 'Khóa 1', quote: 'Câu nói cũ', ...extra },
  })
  contactIds.push(contact.id)
  return contact
}

type Face = { fullName: string; title: string | null; cohort: string | null; quote: string | null; shareCode: string; avatarUrl: string | null }
type People = { memberCount: number; board: Face[]; departments: { code: string; memberCount: number; items: Face[] }[]; alumni: (Omit<Face, 'shareCode'> & { currentJob: string | null; link: string | null })[] }
const people = async () => (await call(null, 'GET', '/public/members')).json<People>()
const lookup = (code: string) => call(null, 'POST', '/public/members/by-code', { code })
const myDepartment = async () => (await people()).departments.find((item) => item.code === `gm-${tag}`)!

type AdminFaces = {
  members: { id: string; group: string; lockedTitle: string | null; label: string | null; status: string; phoneNumber: string | null }[]
  alumni: { id: string; status: string; avatarUrl: string | null; updatedAt: string; asked: { by: string | null } | null }[]
  candidates: { id: string }[]
}
const adminFaces = async () => (await call('board', 'GET', '/admin/website/faces')).json<AdminFaces>()

beforeAll(async () => {
  await app.ready()
  departmentId = (await db.department.create({ data: { name: `Gương mặt ${tag}`, code: `gm-${tag}`, description: 'Mô tả ban' } })).id
  for (const name of ['board', 'head', 'me', 'other', 'alumna'] as const) {
    const user = await makeUser(name, name === 'alumna' ? { memberStatus: 'ALUMNI' } : {})
    users[name] = { id: user.id, departmentId, roles: [{ role: 'MEMBER', departmentId }] }
  }
  users.board.roles.push({ role: 'BOARD', departmentId: null })
  users.head.roles.push({ role: 'DEPARTMENT_MANAGER', departmentId })
  await giveRole(users.board.id, 'BOARD', { position: 'CHAIR' })
  await giveRole(users.head.id, 'DEPARTMENT_MANAGER', { departmentId })
})

afterAll(async () => {
  await db.faceCard.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { contactId: { in: contactIds } }] } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: [...userIds, ...contactIds] } } })
  await db.contact.deleteMany({ where: { id: { in: contactIds } } })
  await db.memberNotice.deleteMany({ where: { userId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.project.deleteMany({ where: { createdById: { in: userIds } } })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: departmentId } })
  await app.close()
})

describe('khách xem', () => {
  it('danh sách gương mặt có giới hạn lượt', async () => {
    for (const url of ['/public/members', '/public/members/featured']) {
      expect((await call(null, 'GET', url)).headers['x-ratelimit-limit'], url).toBeDefined()
    }
  })

  it('chỉ người đồng ý mới có mặt; ảnh và hồ sơ theo đồng ý riêng; rút là mất ngay', async () => {
    const id = users.me.id
    const code = `me-${tag}`
    expect((await myDepartment()).items).toEqual([])
    expect((await myDepartment()).memberCount).toBe(4)

    await db.user.update({ where: { id }, data: { tagline: 'Câu nói thử', avatarUrl: `/api/portal/files/${await makeFile(id)}` } })
    await consent(id, 'PUBLIC_NAME')
    expect((await myDepartment()).items).toEqual([{ shareCode: code, fullName: `Người me ${tag}`, title: null, cohort: null, major: null, quote: null, work: null, avatarUrl: null }])
    expect((await call(null, 'GET', `/public/members/${code}/avatar`)).statusCode).toBe(404)

    await consent(id, 'PUBLIC_PHOTO', 'PUBLIC_PROFILE')
    expect((await myDepartment()).items[0]).toMatchObject({ cohort: 'Khóa 4', quote: 'Câu nói thử', avatarUrl: `/api/public/members/${code}/avatar` })
    const avatar = await call(null, 'GET', `/public/members/${code}/avatar`)
    expect(avatar.statusCode).toBe(200)
    expect(avatar.headers['cache-control']).toContain('no-store')
    const all = await call(null, 'GET', '/public/members')
    for (const secret of ['MSSV-', '0900000999', '@test.local', id]) expect(all.body).not.toContain(secret)

    await revoke(id, 'PUBLIC_NAME')
    expect((await myDepartment()).items).toEqual([])
    expect((await call(null, 'GET', `/public/members/${code}/avatar`)).statusCode).toBe(404)
    expect((await lookup(code)).statusCode).toBe(404)
    await consent(id, 'PUBLIC_NAME')
  })

  it('ảnh bìa chỉ hiện khi đồng ý ảnh; thiếu đồng ý hay chưa có ảnh đều là cùng một 404', async () => {
    const id = users.me.id
    const code = `me-${tag}`
    const cover = () => call(null, 'GET', `/public/members/${code}/cover`)
    const shown = async () => (await lookup(code)).json<{ coverUrl: string | null }>().coverUrl
    await db.user.update({ where: { id }, data: { coverUrl: null } })
    await consent(id, 'PUBLIC_NAME', 'PUBLIC_PHOTO')
    const none = await cover()
    expect(none.statusCode).toBe(404)
    expect(await shown()).toBeNull()

    await db.user.update({ where: { id }, data: { coverUrl: `/api/portal/files/${await makeFile(id, 'COVER')}` } })
    expect(await shown()).toBe(`/api/public/members/${code}/cover`)
    const ok = await cover()
    expect(ok.statusCode).toBe(200)
    expect(ok.headers['cache-control']).toContain('no-store')

    await revoke(id, 'PUBLIC_PHOTO')
    expect(await shown()).toBeNull()
    expect((await cover()).json()).toEqual(none.json())
    await consent(id, 'PUBLIC_PHOTO')
  })

  it('cố vấn có mục riêng, không lẫn vào ban; chưa ai nhận ghế thì lấy Ban Chủ nhiệm gần nhất', async () => {
    await consent(users.other.id, 'PUBLIC_NAME')
    await db.faceCard.create({ data: { userId: users.other.id, label: 'Ban Cố vấn', order: 9001 } })
    const shown = await call(null, 'GET', '/public/members')
    expect(shown.json<{ advisors: Face[] }>().advisors.map((face) => face.shareCode)).toContain(`other-${tag}`)
    expect((await myDepartment()).items.map((face) => face.shareCode)).not.toContain(`other-${tag}`)
    await db.faceCard.delete({ where: { userId: users.other.id } })
    await revoke(users.other.id, 'PUBLIC_NAME')

    await db.clubYear.createMany({ data: [{ startYear: 2091 }, { startYear: 2092 }] })
    const seat = (year: number, position: 'CHAIR' | 'VICE_ACADEMIC', userId: string) => ({ year, position, userId, fullName: 'x' })
    await db.clubYearOfficer.createMany({ data: [seat(2091, 'CHAIR', users.me.id), seat(2092, 'VICE_ACADEMIC', users.other.id), seat(2092, 'CHAIR', users.head.id)] })
    const last = await lastBoard([users.me, users.other, users.head])
    expect({ year: last.year, people: last.people.map(({ row, title }) => [row.id, title]) }).toEqual({ year: 2092, people: [[users.head.id, 'Chủ nhiệm'], [users.other.id, 'Phó Chủ nhiệm chuyên môn']] })
    await db.clubYearOfficer.deleteMany({ where: { year: { in: [2091, 2092] } } })
    await db.clubYear.deleteMany({ where: { startYear: { in: [2091, 2092] } } })
  })

  it('Ban Chủ nhiệm đứng riêng và đứng đầu trang chủ; trưởng ban trước; vai phân quyền thắng vai ghi tay', async () => {
    await consent(users.board.id, 'PUBLIC_NAME')
    await consent(users.head.id, 'PUBLIC_NAME')
    await db.faceCard.create({ data: { userId: users.board.id, label: 'Vai cũ', order: 9000 } })
    const { board } = await people()
    expect(board.find((face) => face.shareCode === `board-${tag}`)).toMatchObject({ title: 'Chủ nhiệm' })
    expect((await myDepartment()).items.map((face) => face.title)).toEqual(['Trưởng ban', null])

    const { items } = (await call(null, 'GET', '/public/members/featured')).json<{ items: (Face & { isBoard: boolean })[] }>()
    expect(items.length).toBeLessThanOrEqual(5)
    for (const url of ['/public/members', '/public/members/featured']) expect((await call(null, 'GET', url)).headers['x-ratelimit-limit']).toBe('600')
    const flags = items.map((face) => face.isBoard)
    expect(flags.lastIndexOf(true)).toBe(flags.filter(Boolean).length - 1)
  })

  it('trang một người: kỹ năng, dự án, cùng ban chỉ gồm người đồng ý; mã sai hay chưa đồng ý đều 404 giống nhau', async () => {
    const project = (title: string, stage: 'RUNNING' | 'DONE', status: 'PUBLISHED' | 'DRAFT' = 'PUBLISHED') =>
      db.project.create({
        data: { title: `${title} ${tag}`, slug: `gm-${title}-${tag}`.toLowerCase(), description: 'x', stage, status, departmentId, createdById: users.board.id, members: { create: { userId: users.me.id, part: `Phần ${title}`, doneItems: [`Xong ${title}`] } } },
      })
    await project('Chay', 'RUNNING')
    await project('Cu', 'DONE')
    await project('Nhap', 'RUNNING', 'DRAFT')

    const profile = (await lookup(`me-${tag}`)).json()
    expect(JSON.stringify(profile)).not.toContain('cu.test')
    expect(profile).toMatchObject({ skills: ['Thiết kế'], links: ['https://github.com/ban-nay'], department: { code: `gm-${tag}`, description: 'Mô tả ban' }, projects: [{ slug: `gm-chay-${tag}`, part: 'Phần Chay' }] })
    expect([...profile.doneItems].sort()).toEqual(['Xong Chay', 'Xong Cu'])
    // `other` cùng ban nhưng chưa đồng ý.
    expect(profile.peers.map((face: Face) => face.shareCode).sort()).toEqual([`board-${tag}`, `head-${tag}`])

    await revoke(users.me.id, 'PUBLIC_PROFILE')
    expect((await lookup(`me-${tag}`)).json()).toMatchObject({ cohort: null, quote: null, skills: [], links: [], projects: [], doneItems: [] })

    // Người đã rời CLB thì không hiện, dù lời đồng ý còn đó.
    await db.user.update({ where: { id: users.head.id }, data: { memberStatus: 'LEFT' } })
    expect((await lookup(`head-${tag}`)).statusCode).toBe(404)
    expect((await myDepartment()).items.some((face) => face.shareCode === `head-${tag}`)).toBe(false)
    await db.user.update({ where: { id: users.head.id }, data: { memberStatus: 'ACTIVE' } })

    const wrong = await lookup('khong-co-ma')
    expect(wrong.statusCode).toBe(404)
    expect((await lookup(`other-${tag}`)).json()).toEqual(wrong.json())
    expect((await call(null, 'POST', '/public/members/by-code', {})).statusCode).toBe(422)
  })

  it('qua 01/09 mà chưa sang năm: Hành trình vẫn ghi vai của năm đang khép, không lùi về trước lúc vào CLB', async () => {
    const { startYear } = await db.clubYear.findFirstOrThrow({ where: { status: 'RUNNING' } })
    const head = await makeUser('khep')
    await db.userRole.create({ data: { userId: head.id, role: 'DEPARTMENT_MANAGER', departmentId, status: 'ACTIVE', startsAt: new Date(0), reason: 'test' } })
    await consent(head.id, 'PUBLIC_NAME', 'PUBLIC_PROFILE')
    const titles = async (joined: string) => {
      await db.user.update({ where: { id: head.id }, data: { joinedAt: new Date(joined) } })
      return (await getPublicProfile({ code: `khep-${tag}` })).journey.years.map(({ year, title }) => [year, title])
    }
    const title = `Trưởng ban Gương mặt ${tag}`
    vi.useFakeTimers({ now: new Date(`${startYear + 1}-09-15T00:00:00Z`), toFake: ['Date'] })
    try {
      expect(await titles(`${startYear}-10-10`)).toEqual([[startYear + 1, title], [startYear, title]])
      expect(await titles(`${startYear + 1}-09-05`)).toEqual([[startYear + 1, title]])
    } finally {
      vi.useRealTimers()
      await revoke(head.id, 'PUBLIC_NAME')
    }
  })

  it('cựu thành viên có tài khoản đứng ở nhóm người đi trước, theo đồng ý của chính mình', async () => {
    await makeAlumnus('alumna', { userId: users.alumna.id, currentJob: 'Kỹ sư dữ liệu' })
    const mine = async () => (await people()).alumni.find((item) => item.fullName === `Người alumna ${tag}`)
    expect(await mine()).toBeUndefined()
    await consent(users.alumna.id, 'PUBLIC_NAME')
    expect(await mine()).toMatchObject({ title: 'Chủ nhiệm đầu tiên', currentJob: null })
    await consent(users.alumna.id, 'PUBLIC_PROFILE')
    expect(await mine()).toMatchObject({ currentJob: 'Kỹ sư dữ liệu', shareCode: `alumna-${tag}` })
    expect((await lookup(`alumna-${tag}`)).json()).toMatchObject({ isAlumnus: true, title: 'Chủ nhiệm đầu tiên', department: null, peers: [] })
    expect((await myDepartment()).items.some((face) => face.shareCode === `alumna-${tag}`)).toBe(false)
  })
})

describe('Ban Chủ nhiệm', () => {
  it('chỉ Ban Chủ nhiệm mở được', async () => {
    const routes = [
      ['GET', '/admin/website/faces'],
      ['PUT', '/admin/website/faces/order'],
      ['POST', '/admin/website/faces/invite'],
      ['PATCH', `/admin/website/faces/members/${users.me.id}`],
      ['POST', '/admin/website/faces/alumni'],
      ['PATCH', '/admin/website/faces/alumni/x'],
      ['POST', '/admin/website/faces/alumni/x/withdraw'],
    ] as const
    for (const [method, url] of routes) {
      expect((await call(null, method, url, method === 'GET' ? undefined : {})).statusCode).toBe(401)
      expect((await call('head', method, url, method === 'GET' ? undefined : {})).statusCode).toBe(403)
    }
  })

  it('mời: có chuông, người đã trả lời thì không hỏi lại; trả lời một lần, lần hai 409', async () => {
    const { id } = users.other
    const invite = (body: object) => call('board', 'POST', '/admin/website/faces/invite', body)
    const answer = (value: string, user: Key | null = 'other') => call(user, 'POST', '/portal/me/featured-invite', { answer: value })
    expect((await answer('FULL', null)).statusCode).toBe(401)
    expect((await answer('FULL')).statusCode).toBe(409)
    expect((await invite({ userIds: ['khong-co'] })).statusCode).toBe(404)
    expect((await invite({ userIds: [users.me.id] })).statusCode).toBe(409)

    expect((await invite({ userIds: [id] })).json()).toEqual({ invited: 1 })
    expect((await call('other', 'GET', '/portal/notifications')).json().items).toMatchObject([{ type: 'FEATURE_INVITE', read: false }])
    expect((await call('other', 'GET', '/portal/me/card')).json()).toMatchObject({ invited: true, web: { name: false } })
    expect((await adminFaces()).members.find((item) => item.id === id)).toMatchObject({ group: departmentId, status: 'WAITING', phoneNumber: '0900000999' })

    expect((await answer('VO-LY')).statusCode).toBe(422)
    expect((await answer('DECLINE')).statusCode).toBe(200)
    expect((await adminFaces()).members.find((item) => item.id === id)?.status).toBe('DECLINED')
    expect((await answer('FULL')).statusCode).toBe(409)
    expect((await invite({ userIds: [id] })).statusCode).toBe(409)
    expect((await call('other', 'GET', '/portal/notifications')).json().unreadCount).toBe(0)

    await db.faceCard.update({ where: { userId: id }, data: { answeredAt: null } })
    const both = await Promise.all([answer('NAME_PHOTO'), answer('NAME_PHOTO')])
    expect(both.map((item) => item.statusCode).sort()).toEqual([200, 409])
    expect((await myDepartment()).items.some((face) => face.shareCode === `other-${tag}`)).toBe(true)
    expect(await db.consentRecord.count({ where: { subjectId: id, revokedAt: null } })).toBe(2)
  })

  it('sửa vai hiển thị và xếp thứ tự; vai lấy từ phân quyền thì 409', async () => {
    const label = (id: string, value: string | null) => call('board', 'PATCH', `/admin/website/faces/members/${id}`, { label: value })
    expect((await label(users.other.id, 'Tiểu ban Nội dung')).statusCode).toBe(200)
    expect((await label(users.head.id, 'Vai khác')).statusCode).toBe(409)
    expect((await label('khong-co', 'x')).statusCode).toBe(404)
    expect((await label(users.other.id, 'x'.repeat(61))).statusCode).toBe(422)

    const order = (ids: string[]) => call('board', 'PUT', '/admin/website/faces/order', { group: 'members', ids })
    expect((await order([users.other.id, users.me.id, users.head.id])).statusCode).toBe(200)
    expect((await myDepartment()).items.map((face) => [face.shareCode, face.title])).toEqual([
      [`other-${tag}`, 'Tiểu ban Nội dung'],
      [`me-${tag}`, null],
      [`head-${tag}`, 'Trưởng ban'],
    ])
    expect((await order([users.me.id, users.me.id])).statusCode).toBe(422)
    expect((await order([users.me.id, users.alumna.id])).statusCode).toBe(404)
  })

  it('cựu thành viên không có tài khoản: hỏi qua Zalo rồi mới hiện, chỉ ở trang Gương mặt; gỡ là mất ngay', async () => {
    const contact = await makeAlumnus('khong-tk')
    const stopped = await makeAlumnus('dung-nhan', { doNotContactAt: new Date() })
    const shown = async () => (await people()).alumni.find((item) => item.fullName === contact.fullName)
    const row = async () => (await adminFaces()).alumni.find((item) => item.id === contact.id)
    const patch = async (body: object, updatedAt?: string) => call('board', 'PATCH', `/admin/website/faces/alumni/${contact.id}`, { updatedAt: updatedAt ?? (await row())!.updatedAt, ...body })

    const { candidates } = await adminFaces()
    expect(candidates.map((item) => item.id)).toContain(contact.id)
    expect(candidates.map((item) => item.id)).not.toContain(stopped.id)
    expect((await call('board', 'POST', '/admin/website/faces/alumni', { contactIds: [stopped.id] })).statusCode).toBe(404)
    expect((await call('board', 'POST', '/admin/website/faces/alumni', { contactIds: [contact.id] })).json()).toEqual({ added: 1 })
    expect(await row()).toMatchObject({ status: 'WAITING' })
    expect(await shown()).toBeUndefined()

    const photoFileId = await makeFile(users.board.id)
    const strange = await makeFile(users.me.id)
    expect((await patch({ photoFileId: strange })).statusCode).toBe(422)
    const before = (await row())!.updatedAt
    expect((await patch({ currentJob: 'Lập trình viên', link: 'linkedin.com/in/ai-do', photoFileId })).statusCode).toBe(200)
    expect((await patch({ currentJob: 'Ghi đè' }, before)).statusCode).toBe(409)
    expect(await shown()).toBeUndefined()

    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
    const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    expect((await patch({ zaloConsent: { askedOn: tomorrow, askedById: users.board.id } })).statusCode).toBe(422)
    expect((await patch({ zaloConsent: { askedOn: today, askedById: 'khong-co' } })).statusCode).toBe(422)
    expect((await patch({ zaloConsent: { askedOn: today, askedById: users.board.id } })).statusCode).toBe(200)

    const face = await shown()
    expect(face).toMatchObject({ title: 'Chủ nhiệm đầu tiên', currentJob: 'Lập trình viên', link: 'https://linkedin.com/in/ai-do', quote: 'Câu nói cũ' })
    expect((await call(null, 'GET', face!.avatarUrl!.replace('/api', ''))).statusCode).toBe(200)
    expect(await row()).toMatchObject({ status: 'SHOWN', asked: { by: `Người board ${tag}` } })
    const records = await db.consentRecord.findMany({ where: { subjectId: contact.id } })
    expect(records).toHaveLength(3)
    expect(records.every((item) => item.targetType === 'FACES' && item.askedById === users.board.id && item.evidence === 'Hỏi qua Zalo')).toBe(true)
    expect(await db.auditLog.count({ where: { targetId: contact.id, action: 'consent.record' } })).toBe(1)

    expect((await call('board', 'POST', `/admin/website/faces/alumni/${contact.id}/withdraw`)).statusCode).toBe(200)
    expect(await shown()).toBeUndefined()
    expect((await call(null, 'GET', face!.avatarUrl!.replace('/api', ''))).statusCode).toBe(404)
    expect((await row())?.status).toBe('DECLINED')
  })

  it('cựu thành viên còn tài khoản: không ai đồng ý hay gỡ thay', async () => {
    const own = await db.contact.findFirstOrThrow({ where: { userId: users.alumna.id } })
    const url = `/admin/website/faces/alumni/${own.id}`
    const body = { updatedAt: own.updatedAt.toISOString() }
    expect((await call('board', 'PATCH', url, { ...body, zaloConsent: { askedOn: '2026-01-01', askedById: users.board.id } })).statusCode).toBe(409)
    expect((await call('board', 'POST', `${url}/withdraw`)).statusCode).toBe(409)
    expect((await call('board', 'PATCH', url, { ...body, currentJob: 'Trưởng nhóm' })).statusCode).toBe(200)
  })
})
