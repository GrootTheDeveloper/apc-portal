import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import { SESSION_COOKIE } from '../auth/session.js'
import { type Level, PERMISSIONS } from './permissions.js'
import { passTwoFactor } from '../../../test/twoFactor.js'

// So bảng "Ai làm được gì" với API thật: mỗi dòng gọi đúng route của việc đó bằng từng vai, trên dữ liệu của ban mình, của
// ban khác và của ban Truyền thông, rồi suy ra mức quyền. Đỏ ở đây nghĩa là ai đó vừa đổi quyền mà chưa sửa bảng (hoặc ngược lại).
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const origin = { origin: config.WEB_URL }
const PASSWORD = 'mat-khau-test-bang-quyen'
const tag = randomUUID().slice(0, 8)
const DAY = 24 * 3600 * 1000
const userIds: string[] = []
const newDepartmentIds: string[] = []
let passwordHash: string
let ip = 0
let boardId: string
let roundId: string
let ownDept: string
let otherDept: string
let pressDept: string
let peopleDept: string
const tokens = { board: '', tech: '', member: '', manager: '', press: '', people: '' }

type Token = keyof typeof tokens
/** Gọi API của một việc trên dữ liệu thuộc ban `departmentId`, trả mã HTTP. */
type Probe = (as: Token, departmentId: string) => Promise<number>

const call = async (as: Token, method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: object) => {
  const response = await app.inject({ method, url, cookies: { [SESSION_COOKIE]: tokens[as] }, headers: origin, ...(payload ? { payload } : {}) })
  return response.statusCode
}

async function createUser(name: string, role?: 'BOARD' | 'TECH_ADMIN' | 'DEPARTMENT_MANAGER', departmentId: string | null = null) {
  const user = await db.user.create({
    data: { username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, passwordHash, fullName: name, status: 'ACTIVE', mustChangePassword: false, departmentId },
  })
  userIds.push(user.id)
  if (role) {
    await db.userRole.create({
      data: { userId: user.id, role, departmentId: role === 'DEPARTMENT_MANAGER' ? departmentId : null, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' },
    })
  }
  return user
}

async function login(name: string) {
  const response = await app.inject({ method: 'POST', url: '/auth/login', payload: { username: `${name}-${tag}`, password: PASSWORD }, headers: origin, remoteAddress: `10.9.0.${++ip}` })
  return passTwoFactor(response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value ?? '')
}

let count = 0
const slug = () => `quyen-${tag}-${++count}`

const event = (departmentId: string, data: { audience: 'PUBLIC' | 'DEPARTMENT'; status?: 'DRAFT' | 'PUBLISHED' | 'ENDED'; finalized?: boolean }) =>
  db.event.create({
    data: {
      title: 'Buổi kiểm quyền', slug: slug(), description: 'x', eventType: 'Workshop', audience: data.audience, status: data.status ?? 'DRAFT', departmentId, createdById: boardId,
      startAt: new Date(Date.now() - DAY), endAt: new Date(Date.now() - DAY + 3_600_000), attendanceFinalizedAt: data.finalized ? new Date() : null,
    },
  })
const seat = (eventId: string) => db.eventRegistration.create({ data: { eventId, guestFullName: 'Khách', guestEmail: `${slug()}@test.local`, registrationCode: slug().toUpperCase() } })
const post = (departmentId: string) =>
  db.post.create({ data: { title: 'Bài kiểm quyền', slug: slug(), summary: 'x', content: 'x', category: 'Tin CLB', status: 'DRAFT', scope: 'PUBLIC', authorId: boardId, departmentId } })
const project = (departmentId: string) => db.project.create({ data: { title: 'Dự án kiểm quyền', slug: slug(), description: 'x', type: 'PROJECT', status: 'DRAFT', createdById: boardId, departmentId } })
const application = (desiredDepartmentId: string) =>
  db.membershipApplication.create({
    data: { profileCode: slug(), recruitmentRoundId: roundId, applicantName: 'Ứng viên', applicantEmail: `${slug()}@test.local`, studentId: slug().slice(-12), desiredDepartmentId },
  })
const account = async (departmentId: string) => {
  const user = await createUser(`dich${++count}`, undefined, departmentId)
  return { id: user.id, updatedAt: user.updatedAt.toISOString() }
}
const attendance = async (as: Token, departmentId: string, finalized: boolean) => {
  const { id } = await event(departmentId, { audience: 'DEPARTMENT', status: 'PUBLISHED', finalized })
  return { edit: await call(as, 'PATCH', `/admin/events/${id}/registrations/${(await seat(id)).id}/attendance`, { attendanceStatus: 'PRESENT', reason: 'Kiểm quyền' }), id }
}
/** Cuộc thi đã thi xong, có một bạn đạt giải. */
const contest = async (departmentId: string) => {
  const { id } = await event(departmentId, { audience: 'PUBLIC', status: 'ENDED' })
  await db.event.update({ where: { id }, data: { eventType: 'Cuộc thi' } })
  const prize = await db.eventPrize.create({ data: { eventId: id, name: 'Nhất' } })
  const { id: registrationId } = await seat(id)
  await db.eventRegistration.update({ where: { id: registrationId }, data: { prizeId: prize.id, scores: { create: { round: 'FINAL', points: 1, seconds: 1 } } } })
  return id
}
const lastWeek = () => `from=${new Date(Date.now() - 7 * DAY).toISOString()}&to=${new Date().toISOString()}`

/** Vai đó sửa được, hay chỉ xem được, hay chỉ làm được khi có mã sự cố. */
const PROBES: Record<string, { act: Probe; weaker?: { level: Level; act: Probe } }> = {
  'application.read': { act: async (as, dept) => call(as, 'GET', `/admin/recruitment/${roundId}/applications/${(await application(dept)).id}`) },
  'application.invite': { act: (as, departmentId) => call(as, 'POST', `/admin/recruitment/${roundId}/invites`, { fullName: 'Người được mời', phoneNumber: '0900000112', departmentId }) },
  'application.import': { act: (as) => call(as, 'POST', `/admin/recruitment/${roundId}/import/validate`, { text: 'x' }) },
  'application.convert': { act: async (as, dept) => call(as, 'POST', `/admin/recruitment/${roundId}/applications/${(await application(dept)).id}/convert`, {}) },
  'member.read': { act: async (as, dept) => call(as, 'GET', `/admin/members/${(await account(dept)).id}`) },
  'member.status': {
    act: async (as, dept) => {
      const { id, updatedAt } = await account(dept)
      return call(as, 'POST', `/admin/members/${id}/status`, { action: 'LEAVE', reasonKind: 'OTHER', updatedAt })
    },
  },
  // Bạn vừa tạo không cần hỏi thăm, nên người ghi được dừng ở 409.
  'follow_up.record': {
    act: async (as, dept) => call(as, 'PATCH', `/admin/follow-ups/${(await account(dept)).id}`, { updatedAt: null, messaged: true }),
    weaker: { level: 'view', act: (as) => call(as, 'GET', '/admin/follow-ups') },
  },
  'contact.manage': { act: (as) => call(as, 'POST', '/admin/contacts/search', { group: 'alumni' }) },
  'event.create': {
    act: (as, departmentId) =>
      call(as, 'POST', '/admin/events', {
        title: `Buổi kiểm quyền ${tag}`, description: 'x', eventType: 'Workshop', audience: 'DEPARTMENT', departmentId, location: 'Phòng 1',
        startAt: new Date(Date.now() + DAY).toISOString(), endAt: new Date(Date.now() + 2 * DAY).toISOString(),
      }),
  },
  'event.publish_department': { act: async (as, dept) => call(as, 'POST', `/admin/events/${(await event(dept, { audience: 'DEPARTMENT' })).id}/publish`, {}) },
  'event.publish_club': { act: async (as, dept) => call(as, 'POST', `/admin/events/${(await event(dept, { audience: 'PUBLIC' })).id}/publish`, {}) },
  'event.attendance': { act: async (as, dept) => (await attendance(as, dept, false)).edit },
  'event.attendance_finalized': {
    act: async (as, dept) => (await attendance(as, dept, true)).edit,
    weaker: { level: 'view', act: async (as, dept) => call(as, 'GET', `/admin/events/${(await event(dept, { audience: 'DEPARTMENT', status: 'PUBLISHED', finalized: true })).id}`) },
  },
  'contest.score': { act: async (as, dept) => call(as, 'POST', `/admin/events/${await contest(dept)}/prizes`, { name: 'Khuyến khích' }) },
  'contest.publish': { act: async (as, dept) => call(as, 'POST', `/admin/events/${await contest(dept)}/results/publish`) },
  'contest.certificate': { act: async (as, dept) => call(as, 'POST', `/admin/events/${await contest(dept)}/certificates`) },
  'post.draft': {
    act: async (as, dept) => {
      const { id, updatedAt } = await post(dept)
      return call(as, 'PATCH', `/admin/content/posts/${id}`, { title: 'Sửa nháp', updatedAt: updatedAt.toISOString() })
    },
  },
  'post.publish': {
    act: async (as, dept) => {
      const { id, updatedAt } = await post(dept)
      return call(as, 'PATCH', `/admin/content/posts/${id}/status`, { action: 'PUBLISH', updatedAt: updatedAt.toISOString() })
    },
  },
  // Dữ liệu sai có chủ ý, ở đây và ở mẫu thư: người có quyền dừng ở bước kiểm dữ liệu, nội dung thật không bị đổi.
  'website.update': { act: (as) => call(as, 'PUT', '/admin/website/pages/home', { hidden: 'x' }) },
  'document.upload': {
    act: async (as, departmentId) => {
      const uploader = userIds[['board', 'tech', 'member', 'manager', 'press', 'people'].indexOf(as)]!
      const file = await db.storedFile.create({
        data: { storageKey: slug(), originalName: 'a.pdf', mimeType: 'application/pdf', size: 1, purpose: 'DOCUMENT', visibility: 'INTERNAL', scanStatus: 'CLEAN', uploadedById: uploader },
      })
      return call(as, 'POST', '/admin/documents', { title: 'Tài liệu', category: 'Khác', scope: 'DEPARTMENT', departmentId, allowedRoles: [], storedFileId: file.id, reason: 'Kiểm quyền' })
    },
  },
  'document.archive': {
    act: async (as, departmentId) => {
      const { id, updatedAt } = await db.document.create({ data: { title: 'Tài liệu', category: 'Khác', scope: 'DEPARTMENT', departmentId, createdById: boardId } })
      return call(as, 'POST', `/admin/documents/${id}/archive`, { reason: 'Kiểm quyền', updatedAt: updatedAt.toISOString() })
    },
  },
  'message.update': { act: (as) => call(as, 'PUT', '/admin/message-templates/TEMPORARY_PASSWORD', { body: '' }) },
  'project.draft': {
    act: async (as, dept) => {
      const { id, updatedAt } = await project(dept)
      return call(as, 'PATCH', `/admin/content/projects/${id}`, { title: 'Sửa dự án', updatedAt: updatedAt.toISOString() })
    },
  },
  'project.publish': {
    act: async (as, dept) => {
      const { id, updatedAt } = await project(dept)
      return call(as, 'PATCH', `/admin/content/projects/${id}/status`, { action: 'publish', updatedAt: updatedAt.toISOString() })
    },
  },
  'project.internal': { act: async (as, dept) => call(as, 'POST', `/admin/content/projects/${(await project(dept)).id}/milestones`, { title: 'Mốc', date: new Date().toISOString() }) },
  'project.log': { act: async (as, dept) => call(as, 'POST', `/portal/projects/${(await project(dept)).id}/logs`, { body: 'Tuần này' }) },
  // Thiếu dữ liệu có chủ ý: người có quyền dừng ở bước kiểm dữ liệu, năm học, đồ chung và sổ thu chi thật không bị đổi.
  'year.rollover': { act: (as) => call(as, 'POST', '/admin/years/2093/rollover', {}) },
  'handover.update': { act: (as) => call(as, 'PATCH', '/admin/years/2093/handover', {}) },
  'shared_asset.update': { act: (as) => call(as, 'POST', '/admin/shared-assets', {}) },
  'ledger.update': { act: (as) => call(as, 'POST', '/admin/ledger', {}) },
  'data_request.process': {
    act: async (as) => {
      const { id } = await db.dataRequest.create({ data: { requesterId: boardId, type: 'EXPORT', reason: 'Kiểm quyền', scopes: ['PROFILE'] } })
      return call(as, 'GET', `/admin/data-requests/${id}`)
    },
  },
  'account.lock': {
    act: async (as, dept) => {
      const { id, updatedAt } = await account(dept)
      const status = await call(as, 'POST', `/admin/accounts/${id}/lock`, { reason: 'Kiểm quyền', updatedAt })
      return status === 422 ? 403 : status // 422 là đòi mã sự cố
    },
    weaker: {
      level: 'incident',
      act: async (as, dept) => {
        const { id, updatedAt } = await account(dept)
        return call(as, 'POST', `/admin/accounts/${id}/lock`, { reason: 'Kiểm quyền', updatedAt, incidentId: 'INC-20260101-01' })
      },
    },
  },
  'account.reset_password': {
    act: async (as, dept) => {
      const { id, updatedAt } = await account(dept)
      return call(as, 'POST', `/admin/accounts/${id}/reset-password`, { reason: 'Kiểm quyền', updatedAt })
    },
  },
  // Hai nửa của cùng một việc: Ban Chủ nhiệm gửi yêu cầu, người giữ quyền kỹ thuật duyệt.
  'account.two_factor_reset': {
    act: async (as, dept) => {
      const { id, updatedAt } = await account(dept)
      await db.user.update({ where: { id }, data: { totpEnabledAt: new Date(), updatedAt } })
      if (as === 'tech') {
        await db.twoFactorReset.create({ data: { userId: id, requestedById: boardId, identityCheck: 'Kiểm quyền' } })
        return call(as, 'POST', `/admin/accounts/${id}/two-factor-reset/execute`)
      }
      return call(as, 'POST', `/admin/accounts/${id}/two-factor-reset`, { reason: 'Kiểm quyền', updatedAt })
    },
  },
  'audit.read': { act: (as) => call(as, 'GET', `/admin/audit-logs?${lastWeek()}`) },
  // Lý do rỗng là dữ liệu sai có chủ ý: đăng xuất cả CLB thật sẽ làm hỏng phiên của các tệp test đang chạy cùng.
  'account.revoke_all': { act: (as) => call(as, 'POST', '/admin/accounts/revoke-all-sessions', { reason: '' }) },
  'system.read': {
    act: (as) => call(as, 'POST', '/admin/system/restore-drills', {}),
    weaker: { level: 'view', act: (as) => call(as, 'GET', '/admin/system/status') },
  },
}

async function allowed(probe: Probe, as: Token, departmentId: string) {
  const status = await probe(as, departmentId)
  expect(status, `${as} gặp lỗi máy chủ`).toBeLessThan(500)
  return ![401, 403, 404].includes(status)
}

async function levelOf(key: string, as: 'board' | 'manager' | 'tech' | 'member'): Promise<Level> {
  const { act, weaker } = PROBES[key]!
  if (await allowed(act, as, ownDept)) return as === 'manager' && !(await allowed(act, as, otherDept)) ? 'department' : 'yes'
  if (as === 'manager' && (await allowed(act, 'press', pressDept))) return 'press'
  if (weaker && (await allowed(weaker.act, as, ownDept))) return weaker.level
  return 'no'
}

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await app.ready()
  const own = await db.department.create({ data: { name: 'Ban quyền A', code: `quyen-a-${tag}` } })
  const other = await db.department.create({ data: { name: 'Ban quyền B', code: `quyen-b-${tag}` } })
  newDepartmentIds.push(own.id, other.id)
  // Hai ban có quyền riêng theo mã, có thể đã nằm sẵn trong database.
  const special = async (code: string, name: string) => {
    const found = await db.department.findUnique({ where: { code } })
    if (found) return found.id
    // Tệp test khác chạy song song có thể vừa tạo đúng ban này.
    const created = await db.department.create({ data: { name, code } }).catch(() => null)
    if (!created) return (await db.department.findUniqueOrThrow({ where: { code } })).id
    newDepartmentIds.push(created.id)
    return created.id
  }
  pressDept = await special('truyen-thong', 'Truyền thông')
  peopleDept = await special('nhan-su', 'Nhân sự')
  ownDept = own.id
  otherDept = other.id

  boardId = (await createUser('board', 'BOARD')).id
  await createUser('tech', 'TECH_ADMIN')
  await createUser('member', undefined, own.id)
  await createUser('manager', 'DEPARTMENT_MANAGER', own.id)
  await createUser('press', 'DEPARTMENT_MANAGER', pressDept)
  await createUser('people', 'DEPARTMENT_MANAGER', peopleDept)
  for (const name of Object.keys(tokens) as Token[]) tokens[name] = await login(name)

  const round = await db.recruitmentRound.create({ data: { title: 'Đợt kiểm quyền', slug: slug(), description: 'x', status: 'OPEN', createdById: boardId, opensAt: new Date(Date.now() - DAY), closesAt: new Date(Date.now() + DAY) } })
  roundId = round.id
})

afterAll(async () => {
  const mine = { in: userIds }
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: mine }, { targetId: mine }] } })
  await db.dataRequest.deleteMany({ where: { requesterId: mine } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.deleteMany({ where: { id: roundId } })
  const seats = await db.eventRegistration.findMany({ where: { event: { createdById: mine } }, select: { id: true } })
  await db.notificationDelivery.deleteMany({ where: { refId: { in: seats.map(({ id }) => id) } } })
  await db.certificate.deleteMany({ where: { registration: { event: { createdById: mine } } } })
  await db.eventRegistration.deleteMany({ where: { event: { createdById: mine } } })
  await db.event.deleteMany({ where: { createdById: mine } })
  await db.feedPost.deleteMany({ where: { OR: [{ authorId: mine }, { newsPost: { authorId: mine } }] } })
  await db.post.deleteMany({ where: { authorId: mine } })
  await db.project.deleteMany({ where: { createdById: mine } })
  await db.documentVersion.deleteMany({ where: { document: { createdById: mine } } })
  await db.document.deleteMany({ where: { createdById: mine } })
  await db.storedFile.deleteMany({ where: { uploadedById: mine } })
  await db.twoFactorReset.deleteMany({ where: { userId: mine } })
  await db.memberStatusChange.deleteMany({ where: { userId: mine } })
  await db.session.deleteMany({ where: { userId: mine } })
  await db.userRole.deleteMany({ where: { userId: mine } })
  await db.user.deleteMany({ where: { id: mine } })
  await db.department.deleteMany({ where: { id: { in: newDepartmentIds } } })
  await app.close()
  await db.$disconnect()
})

describe('bảng Ai làm được gì', () => {
  const rows = PERMISSIONS.flatMap((group) => group.rows)

  it('dòng nào cũng có phép thử, không thừa phép thử nào', () => {
    expect(Object.keys(PROBES).sort()).toEqual(rows.map((row) => row.key).sort())
  })

  it.each(rows)('$label: đúng như API đang cho phép', async (row) => {
    const actual = { board: await levelOf(row.key, 'board'), manager: await levelOf(row.key, 'manager'), tech: await levelOf(row.key, 'tech'), member: await levelOf(row.key, 'member') }
    // Nhật ký chỉ có một cách dùng là xem: người giữ quyền kỹ thuật ghi "Chỉ xem" để không hiểu là sửa được.
    if (row.key === 'audit.read' && actual.tech === 'yes') actual.tech = 'view'
    expect(actual).toEqual({ board: row.board, manager: row.manager, tech: row.tech, member: row.member })
  })

  it('ghi chú đúng: trưởng ban Nhân sự xem được đơn của ban khác', async () => {
    expect(await allowed(PROBES['application.read']!.act, 'people', otherDept)).toBe(true)
  })

  it('GET /admin/access-control/permissions: BOARD, TECH_ADMIN đọc được; trưởng ban, thành viên bị từ chối (403)', async () => {
    for (const as of ['board', 'tech'] as const) expect(await call(as, 'GET', '/admin/access-control/permissions')).toBe(200)
    for (const as of ['manager', 'member'] as const) expect(await call(as, 'GET', '/admin/access-control/permissions')).toBe(403)
  })
})
