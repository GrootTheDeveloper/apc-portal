import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'

const config = loadConfig({ NODE_ENV: 'test' })
const tag = randomUUID().slice(0, 8)
const MANUAL = 2066
const phone = `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`

type UserKey = 'manager' | 'board' | 'member' | 'tech' | 'other'
const KEYS: UserKey[] = ['manager', 'board', 'member', 'tech', 'other']
const users = {} as Record<UserKey, AuthUser>
const departments: string[] = []
let app: ReturnType<typeof buildApp>

type Item = { id: string; kind?: string; title: string; note: string; year: number | null; manual: boolean }
type Result = Record<'events' | 'people' | 'documents' | 'posts' | 'partners', { total: number; items: Item[] }>
const call = (user: UserKey | null, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/admin/search', payload, headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) } })
const search = async (user: UserKey, q: string, year?: number) => {
  const response = await call(user, { q, ...(year && { year }) })
  expect(response.statusCode, response.body).toBe(200)
  return response.json() as Result
}
const titles = (group: { items: Item[] }) => group.items.map((item) => item.title).sort()

beforeAll(async () => {
  app = buildApp(config, createMemoryStorage())
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as UserKey] ?? null
  })
  await app.ready()
  for (const key of ['a', 'b']) departments.push((await db.department.create({ data: { name: `Ban ${key} ${tag}`, code: `tim-${key}-${tag}` } })).id)
  const [deptA, deptB] = departments as [string, string]
  for (const key of KEYS) {
    const departmentId = key === 'other' ? deptB : deptA
    const { id } = await db.user.create({
      data: { username: `tim-${key}-${tag}`, email: `tim-${key}-${tag}@test.local`, passwordHash: 'x', fullName: `Đỗ Khánh ${key} ${tag}`, status: 'ACTIVE', mustChangePassword: false, departmentId, studentId: `T${key}${tag}`, phoneNumber: key === 'other' ? `+84 ${phone.slice(1)}` : null },
    })
    // Người có hai vai để thử: kỹ thuật vẫn đang quản lý một ban.
    const roles = { manager: [['DEPARTMENT_MANAGER', deptA]], board: [['BOARD', null]], tech: [['TECH_ADMIN', null], ['DEPARTMENT_MANAGER', deptA]], member: [], other: [] }[key] as ['BOARD', string | null][]
    users[key] = { id, departmentId, roles: [{ role: 'MEMBER', departmentId }, ...roles.map(([role, department]) => ({ role, departmentId: department }))] }
  }
  const event = (title: string, startAt: string, departmentId: string, data: Record<string, unknown> = {}) =>
    db.event.create({ data: { title, slug: `tim-${randomUUID()}`, description: 'x', eventType: 'Giao lưu', status: 'ENDED', audience: 'CLUB', departmentId, startAt: new Date(startAt), endAt: new Date(new Date(startAt).getTime() + 3_600_000), createdById: users.board.id, ...data } })
  // 31/08 lúc 23:30 giờ Việt Nam còn là năm học 2067, nửa tiếng sau đã sang 2068.
  const mine = await event(`Hội Xuân ${tag} Đợt Một`, '2068-08-31T16:30:00Z', deptA)
  const theirs = await event(`Hội xuân ${tag} hai`, '2068-08-31T17:00:00Z', deptB)
  await db.eventOrganizer.create({ data: { eventId: theirs.id, userId: users.member.id, label: 'Đứng gian' } })
  await db.eventPaper.create({ data: { eventId: mine.id, kind: 'PROPOSAL', status: 'APPROVED', statusDate: new Date('2068-01-12T05:00:00Z') } })
  await db.clubYear.create({ data: { startYear: MANUAL, status: 'CLOSED', isManual: true, programs: { create: { title: `Hội xuân ${tag} cũ`, month: new Date(`${MANUAL + 1}-01-01T00:00:00Z`), attendeeText: '40', status: 'DONE' } } } })
  const document = (title: string, data: Record<string, unknown>) => db.document.create({ data: { title, category: 'Kế hoạch', createdById: users.board.id, ...data } })
  await document(`Kế hoạch hội xuân ${tag}`, { scope: 'DEPARTMENT', departmentId: deptA })
  await document(`Họp kín hội xuân ${tag}`, { scope: 'CLUB', allowedRoles: ['BOARD'] })
  await document(`Đã cất hội xuân ${tag}`, { scope: 'CLUB', status: 'ARCHIVED' })
  const post = (title: string, departmentId: string | null) => db.post.create({ data: { title, slug: `tim-${randomUUID()}`, summary: 'x', content: 'x', category: 'Tin CLB', authorId: users.board.id, departmentId } })
  await post(`Gian APC ở hội xuân ${tag}`, deptA)
  await post(`Hội xuân ${tag} vui cỡ nào`, null)
  await db.contact.create({ data: { fullName: `Quán Góc ${tag}`, groups: ['PARTNER'], affiliation: 'Góp nước', events: { create: { eventId: mine.id, part: 'Góp nước' } } } })
  await db.contact.create({ data: { fullName: `Đoàn Ngọc ${tag}`, groups: ['ALUMNI'], pastRole: 'Lo gian hội xuân', graduatedYear: 2064 } })
})

afterAll(async () => {
  await app.close()
  const ids = KEYS.map((key) => users[key].id)
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } })
  await db.yearProgram.deleteMany({ where: { year: MANUAL } })
  await db.clubYear.deleteMany({ where: { startYear: MANUAL } })
  const mine = { createdById: { in: ids } }
  await db.eventContact.deleteMany({ where: { event: mine } })
  await db.contact.deleteMany({ where: { fullName: { endsWith: tag } } })
  await db.event.deleteMany({ where: mine })
  await db.document.deleteMany({ where: mine })
  await db.post.deleteMany({ where: { authorId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await db.department.deleteMany({ where: { id: { in: departments } } })
})

describe('tìm trong quản trị', () => {
  it('chưa đăng nhập 401, thành viên 403, từ khóa quá ngắn 422', async () => {
    expect((await call(null, { q: 'hoi xuan' })).statusCode).toBe(401)
    expect((await call('member', { q: 'hoi xuan' })).statusCode).toBe(403)
    expect((await call('board', { q: ' h ' })).statusCode).toBe(422)
    expect((await call('board', { q: 'hoi xuan', departmentId: 'x' })).statusCode).toBe(422)
  })

  it('gõ không dấu, sai thứ tự vẫn ra; Ban Chủ nhiệm thấy đủ năm nhóm', async () => {
    const found = await search('board', `HOI  xuan ${tag}`)
    expect(titles(found.events)).toEqual([`Hội Xuân ${tag} Đợt Một`, `Hội xuân ${tag} cũ`, `Hội xuân ${tag} hai`].sort())
    expect(found.events.items.find((item) => item.title.endsWith('cũ'))).toMatchObject({ kind: 'PROGRAM', manual: true, year: MANUAL, note: 'Tháng 1/2067, 40 người' })
    expect(found.events.items.find((item) => item.title.endsWith('Một'))).toMatchObject({ year: 2067 })
    expect(found.events.items.find((item) => item.title.endsWith('hai'))).toMatchObject({ year: 2068 })
    expect(titles(found.documents)).toEqual([`Họp kín hội xuân ${tag}`, `Kế hoạch hội xuân ${tag}`, `Tờ trình Hội Xuân ${tag} Đợt Một`].sort())
    expect(found.documents.items.find((item) => item.kind === 'PAPER')).toMatchObject({ note: 'Đã duyệt 12/01/2068' })
    expect(found.posts.total).toBe(2)
    expect(found.partners.items).toMatchObject([{ title: `Quán Góc ${tag}`, note: `Góp nước, Hội Xuân ${tag} Đợt Một`, year: 2067 }])
    expect(found.people.items).toMatchObject([
      { id: users.member.id, note: `Ban a ${tag}, đứng gian Hội xuân ${tag} hai`, year: 2068 },
      { kind: 'CONTACT', title: `Đoàn Ngọc ${tag}`, note: 'Lo gian hội xuân' },
    ])
    expect((await search('board', `mot dot ${tag}`)).events.total).toBe(1)
    expect((await search('board', `doan ngoc ${tag}`)).people.items).toMatchObject([{ kind: 'CONTACT', manual: true, year: 2063 }])
  })

  it('quản lý ban chỉ ra thứ trong ban mình, không có đối tác, không lộ buổi của ban khác qua người', async () => {
    const found = await search('manager', `hoi xuan ${tag}`)
    expect(titles(found.events)).toEqual([`Hội Xuân ${tag} Đợt Một`, `Hội xuân ${tag} cũ`].sort())
    expect(titles(found.documents)).toEqual([`Kế hoạch hội xuân ${tag}`, `Tờ trình Hội Xuân ${tag} Đợt Một`].sort())
    expect(titles(found.posts)).toEqual([`Gian APC ở hội xuân ${tag}`])
    expect(found.partners.total).toBe(0)
    expect(found.people.total).toBe(0)
    expect((await search('manager', `do khanh ${tag}`)).people.total).toBe(4)
    expect((await search('manager', `do khanh other ${tag}`)).people.total).toBe(0)
  })

  it('tìm theo MSSV và số Zalo nhưng không trả lại hai thứ đó', async () => {
    const byPhone = await call('board', { q: `${phone.slice(0, 4)} ${phone.slice(4)}` })
    expect((byPhone.json() as Result).people.items).toMatchObject([{ id: users.other.id }])
    expect(byPhone.body).not.toMatch(/phoneNumber|studentId|@test\.local/)
    expect(byPhone.body.replace(/\D/g, '')).not.toContain(phone.slice(1))
    expect((await search('manager', phone)).people.total).toBe(0)
    expect((await search('board', `tmember${tag}`)).people.items).toMatchObject([{ id: users.member.id }])
  })

  it('lọc theo năm học, và kỹ thuật kiêm quản lý ban không thấy giấy tờ', async () => {
    const year = await search('board', `hoi xuan ${tag}`, 2067)
    expect(titles(year.events)).toEqual([`Hội Xuân ${tag} Đợt Một`])
    expect(year.people.total).toBe(0)
    expect(year.partners.total).toBe(1)
    const tech = await search('tech', `hoi xuan ${tag}`)
    expect(tech.documents.total).toBe(0)
    expect(tech.events.total).toBe(2)
  })

  it('ký tự đặc biệt chỉ là chữ thường', async () => {
    for (const q of ['%%', '__', `x' OR 1=1 --`, '\\d+']) expect((await search('board', `${q}${tag}zz`)).events.total).toBe(0)
  })
})
