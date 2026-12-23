import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { hashPassword } from '../../lib/password.js'
import { vnDay } from '../../lib/vnTime.js'
import { SESSION_COOKIE } from '../auth/session.js'
import { passTwoFactor } from '../../../test/twoFactor.js'
import { memberTimeline } from './timeline.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const origin = { origin: config.WEB_URL }
const PASSWORD = 'mat-khau-test-members-t5'
const tag = randomUUID().slice(0, 8)
const userIds: string[] = []
const departmentIds: string[] = []
let passwordHash: string
let ip = 0
const tokens: Record<'board' | 'managerA' | 'managerB' | 'memberA' | 'memberB', string> = {
  board: '',
  managerA: '',
  managerB: '',
  memberA: '',
  memberB: '',
}

async function createUser(
  name: string,
  role?: 'BOARD' | 'TECH_ADMIN' | 'DEPARTMENT_MANAGER',
  departmentId?: string,
  studentId?: string,
) {
  const user = await db.user.create({
    data: {
      username: `${name}-${tag}`,
      email: `${name}-${tag}@test.local`,
      passwordHash,
      fullName: `Thành viên ${name}`,
      studentId: studentId ?? `SV-${name}-${tag}`,
      status: 'ACTIVE',
      mustChangePassword: false,
      departmentId: departmentId ?? null,
      memberStatus: 'ACTIVE',
    },
  })
  userIds.push(user.id)
  if (role) {
    await db.userRole.create({
      data: {
        userId: user.id,
        role,
        departmentId: role === 'DEPARTMENT_MANAGER' ? (departmentId ?? null) : null,
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 1000),
        reason: 'test gán quyền',
      },
    })
  }
  return user
}

async function login(username: string, password = PASSWORD) {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { username, password },
    headers: origin,
    remoteAddress: `10.5.1.${++ip % 250}`,
  })
  return { status: response.statusCode, token: await passTwoFactor(response.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? '') }
}

async function call(method: 'GET' | 'POST' | 'PATCH', url: string, token: string, payload?: Record<string, unknown>) {
  return app.inject({
    method,
    url,
    cookies: token ? { [SESSION_COOKIE]: token } : {},
    headers: origin,
    ...(payload ? { payload } : {}),
  })
}

/** PATCH kèm `updatedAt` đang có trong DB (như form gửi bản đang xem). */
async function patch(id: string, token: string, payload: Record<string, unknown>) {
  const current = await db.user.findUnique({ where: { id }, select: { updatedAt: true } })
  return call('PATCH', `/admin/members/${id}`, token, { updatedAt: current?.updatedAt.toISOString(), ...payload })
}

let deptA: { id: string }
let deptB: { id: string }
let deptArchived: { id: string }
let memberAUser: { id: string; username: string }
let memberBUser: { id: string; username: string }
let managerAUser: { id: string; username: string }
let managerBUser: { id: string; username: string }
let boardUser: { id: string; username: string }

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await app.ready()

  deptA = await db.department.create({ data: { name: `Ban A-${tag}`, code: `a-${tag}` } })
  deptB = await db.department.create({ data: { name: `Ban B-${tag}`, code: `b-${tag}` } })
  deptArchived = await db.department.create({ data: { name: `Ban C Cu-${tag}`, code: `c-old-${tag}`, status: 'ARCHIVED' } })
  departmentIds.push(deptA.id, deptB.id, deptArchived.id)

  boardUser = await createUser('board', 'BOARD')
  managerAUser = await createUser('mng-a', 'DEPARTMENT_MANAGER', deptA.id)
  managerBUser = await createUser('mng-b', 'DEPARTMENT_MANAGER', deptB.id)
  memberAUser = await createUser('mem-a', undefined, deptA.id)
  memberBUser = await createUser('mem-b', undefined, deptB.id)

  tokens.board = (await login(boardUser.username)).token
  tokens.managerA = (await login(managerAUser.username)).token
  tokens.managerB = (await login(managerBUser.username)).token
  tokens.memberA = (await login(memberAUser.username)).token
  tokens.memberB = (await login(memberBUser.username)).token
})

afterAll(async () => {
  const created = await db.user.findMany({ where: { username: { endsWith: `-${tag}` } }, select: { id: true } })
  const ids = created.map((u) => u.id)
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } })
  await db.auditLog.deleteMany({ where: { targetId: { in: ids } } })
  await db.session.deleteMany({ where: { userId: { in: ids } } })
  await db.userRole.deleteMany({ where: { userId: { in: ids } } })
  await db.memberStatusChange.deleteMany({ where: { userId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
  await app.close()
})

describe('T5: Quản lý thành viên (FLOW-13, RP-08, QĐ-3, QĐ-8)', () => {
  describe('POST /admin/members/search', () => {
    const search = (token: string, payload: Record<string, unknown> = {}) => call('POST', '/admin/members/search', token, { pageSize: 100, ...payload })
    const ids = (response: Awaited<ReturnType<typeof call>>) => response.json().items.map((item: any) => item.id)

    it('từ chối khi chưa đăng nhập (401) hoặc là thành viên thường (403)', async () => {
      expect((await search('')).statusCode).toBe(401)
      expect((await search(tokens.memberA)).statusCode).toBe(403)
    })

    it('BOARD thấy mọi ban; dòng không kèm email, số Zalo', async () => {
      const res = await search(tokens.board, { q: tag })
      expect(res.statusCode).toBe(200)
      expect(ids(res)).toEqual(expect.arrayContaining([memberAUser.id, memberBUser.id]))
      const row = res.json().items.find((item: any) => item.id === memberAUser.id)
      // Đổi ban nhiều người ngay từ danh sách cần `updatedAt` của từng dòng (STATE-09).
      expect(row.updatedAt).toBe((await db.user.findUniqueOrThrow({ where: { id: memberAUser.id } })).updatedAt.toISOString())
      expect(row).toMatchObject({ className: null, attendance: null })
      expect(row).not.toHaveProperty('email')
      expect(row).not.toHaveProperty('phoneNumber')
    })

    it('trưởng ban A chỉ thấy Ban A, kể cả khi lọc theo Ban B', async () => {
      const response = await search(tokens.managerA)
      const mine = ids(response)
      expect(mine).toContain(memberAUser.id)
      expect(mine).not.toContain(memberBUser.id)
      // Email đăng nhập không nằm trong danh sách.
      expect(response.body).not.toContain('@')
      expect(ids(await search(tokens.managerA, { departmentId: deptB.id }))).toEqual([])
    })

    it('tìm theo tên, MSSV; không tìm theo email; bộ lọc sai kiểu trả 422', async () => {
      const found = ids(await search(tokens.board, { q: `sv-mem-a-${tag}` }))
      expect(found).toEqual([memberAUser.id])
      await db.user.update({ where: { id: memberAUser.id }, data: { fullName: `Phạm Đức Khánh ${tag}` } })
      expect(ids(await search(tokens.board, { q: `duc pham ${tag}` }))).toEqual([memberAUser.id])
      expect((await search(tokens.board, { q: `mem-a-${tag}@test.local` })).json().total).toBe(0)
      expect((await search(tokens.board, { status: 'SAI' })).statusCode).toBe(422)
    })

    it('người đã rời và cựu thành viên không nằm trong danh sách, trừ khi lọc Đã rời', async () => {
      const left = await createUser('da-roi', undefined, deptA.id)
      await db.user.update({ where: { id: left.id }, data: { memberStatus: 'LEFT' } })
      const alumni = await createUser('cuu', undefined, deptA.id)
      await db.user.update({ where: { id: alumni.id }, data: { memberStatus: 'ALUMNI' } })
      const inside = ids(await search(tokens.board, { q: tag }))
      expect(inside).not.toContain(left.id)
      expect(inside).not.toContain(alumni.id)
      expect(ids(await search(tokens.board, { q: tag, status: 'LEFT' }))).toEqual([left.id])
      expect(ids(await search(tokens.board, { q: tag, status: 'ALUMNI' }))).toEqual([alumni.id])
    })
  })

  describe('có mặt và cần hỏi thăm', () => {
    const DAY = 86_400_000
    const events: string[] = []

    /** Một buổi đã qua `daysAgo` ngày của Ban A, kèm điểm danh của `userId`. */
    async function attend(userId: string, daysAgo: number, attendanceStatus: 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'NOT_MARKED', finalized = true) {
      const startAt = new Date(Date.now() - daysAgo * DAY)
      const event = await db.event.create({
        data: {
          title: `Buổi ${daysAgo}-${tag}`,
          onlineUrl: 'https://example.com/buoi',
          description: '',
          eventType: 'Workshop',
          slug: `buoi-${randomUUID()}`,
          startAt,
          endAt: new Date(startAt.getTime() + 3_600_000),
          status: 'ENDED',
          departmentId: deptA.id,
          createdById: boardUser.id,
          attendanceFinalizedAt: finalized ? new Date() : null,
          registrations: { create: { userId, registrationCode: randomUUID(), attendanceStatus } },
        },
      })
      events.push(event.id)
    }

    afterAll(async () => {
      await db.eventRegistration.deleteMany({ where: { eventId: { in: events } } })
      await db.event.deleteMany({ where: { id: { in: events } } })
      await db.memberFollowUp.deleteMany({ where: { createdById: boardUser.id } })
    })

    it('chỉ tính buổi đã chốt của năm học đang xem, bỏ vắng có phép và vắng trong lúc tạm nghỉ', async () => {
      const target = await createUser('co-mat', undefined, deptA.id)
      // Buổi rơi vào hai năm học khi test chạy đầu tháng 9 nên cộng cả hai.
      await attend(target.id, 1, 'PRESENT')
      await attend(target.id, 2, 'ABSENT')
      await attend(target.id, 3, 'EXCUSED')
      await attend(target.id, 4, 'PRESENT', false)
      await attend(target.id, 8, 'ABSENT')
      const change = { userId: target.id, createdById: boardUser.id }
      await db.memberStatusChange.create({ data: { ...change, action: 'PAUSE', effectiveAt: new Date(Date.now() - 9 * DAY), appliedAt: new Date() } })
      await db.memberStatusChange.create({ data: { ...change, action: 'RESUME', effectiveAt: new Date(Date.now() - 7 * DAY), appliedAt: new Date() } })

      const year = schoolYearOf(new Date())
      const of = async (value: number) => (await call('POST', '/admin/members/search', tokens.board, { q: `SV-co-mat-${tag}`, year: value })).json().items[0].attendance
      const [now, before] = [await of(year), await of(year - 1)]
      expect({ present: (now?.present ?? 0) + (before?.present ?? 0), held: (now?.held ?? 0) + (before?.held ?? 0) }).toEqual({ present: 1, held: 2 })
      expect(await of(year - 5)).toBeNull()
    })

    it('vắng 3 buổi gần nhất thì cần hỏi thăm; hỏi xong thì thôi; trưởng ban chỉ đếm ban mình', async () => {
      const start = schoolYearRange(schoolYearOf(new Date())).from.getTime()
      const quiet = await createUser('vang-ba', undefined, deptA.id)
      const count = async (token: string) => (await call('GET', '/admin/members/counts', token)).json()
      const before = await count(tokens.managerA)
      const otherBefore = await count(tokens.managerB)
      // Giờ thay cho ngày để ba buổi luôn nằm trong năm học hiện tại.
      const hours = Math.min(1, (Date.now() - start) / DAY / 10)
      for (const n of [1, 2, 3]) await attend(quiet.id, n * hours, 'ABSENT')

      const after = await count(tokens.managerA)
      expect(after).toEqual({ inside: before.inside, followUp: before.followUp + 1 })
      expect(await count(tokens.managerB)).toEqual(otherBefore)
      const followUp = await call('POST', '/admin/members/search', tokens.board, { q: tag, followUp: true })
      expect(followUp.json().items.map((item: any) => item.id)).toEqual([quiet.id])

      await db.memberFollowUp.create({ data: { userId: quiet.id, source: 'ABSENCE', createdById: boardUser.id, closedAt: new Date() } })
      expect((await count(tokens.managerA)).followUp).toBe(before.followUp)
      expect((await call('GET', '/admin/members/counts', tokens.memberA)).statusCode).toBe(403)
    })
  })

  describe('GET /admin/members/:id', () => {
    it('BOARD mở chi tiết bất kỳ thành viên nào đều được 200', async () => {
      const res = await call('GET', `/admin/members/${memberAUser.id}`, tokens.board)
      expect(res.statusCode).toBe(200)
      const json = res.json()
      expect(json).toHaveProperty('profile')
      expect(json).toHaveProperty('organization')
      expect(json).toHaveProperty('activity')
      expect(json.profile.email).toBeDefined()
    })

    it('qua 01/09 mà chưa sang năm: năm đang khép vẫn ghi đúng chức danh đang giữ', async () => {
      const { startYear } = await db.clubYear.findFirstOrThrow({ where: { status: 'RUNNING' } })
      const joinedAt = new Date(`${startYear}-10-10T00:00:00Z`)
      const person = { id: managerAUser.id, email: `x-${tag}@test.local`, joinedAt, createdAt: joinedAt, department: { name: 'Ban A' }, leftAt: null, title: 'Trưởng ban' }
      const items = await memberTimeline(person, new Date(`${startYear + 1}-09-15T00:00:00Z`))
      expect(items.flatMap((item) => (item.kind === 'YEAR' ? [[item.year, item.title]] : []))).toEqual([[startYear + 1, 'Trưởng ban'], [startYear, 'Trưởng ban']])
    })

    it('manager.a mở thành viên Ban A nhận 200', async () => {
      const res = await call('GET', `/admin/members/${memberAUser.id}`, tokens.managerA)
      expect(res.statusCode).toBe(200)
    })

    it('trưởng ban chỉ thấy số khi bạn ấy bật chia sẻ; Ban Chủ nhiệm luôn thấy', async () => {
      const phone = async (token: string) => (await call('GET', `/admin/members/${memberAUser.id}`, token)).json().profile.phoneNumber
      await db.user.update({ where: { id: memberAUser.id }, data: { phoneNumber: '0900000151', showZalo: false } })
      expect(await phone(tokens.managerA)).toBeNull()
      expect(await phone(tokens.board)).toBe('0900000151')
      await db.user.update({ where: { id: memberAUser.id }, data: { showZalo: true } })
      expect(await phone(tokens.managerA)).toBe('0900000151')
    })

    it('manager.a mở thành viên Ban B nhận 404 (bảo mật phạm vi ban, docs/02 §12)', async () => {
      const res = await call('GET', `/admin/members/${memberBUser.id}`, tokens.managerA)
      expect(res.statusCode).toBe(404)
    })
  })

  describe('PATCH /admin/members/:id', () => {
    it('manager.a gọi PATCH nhận 403', async () => {
      const res = await patch(memberAUser.id, tokens.managerA, {
        studentId: 'NEW-ID',
        reason: 'Sửa thử',
      })
      expect(res.statusCode).toBe(403)
    })

    it('yêu cầu lý do và ít nhất một trường thay đổi (422)', async () => {
      const missingReason = await patch(memberAUser.id, tokens.board, {
        studentId: 'NEW-ID',
      })
      expect(missingReason.statusCode).toBe(422)

      const noFields = await patch(memberAUser.id, tokens.board, {
        reason: 'Chỉ có lý do',
      })
      expect(noFields.statusCode).toBe(422)
    })

    it('QĐ-8: đổi email trùng email của thành viên khác trả 409', async () => {
      const userB = await db.user.findUnique({ where: { id: memberBUser.id }, select: { email: true } })
      const res = await patch(memberAUser.id, tokens.board, {
        email: userB?.email,
        reason: 'Đổi trùng email',
      })
      expect(res.statusCode).toBe(409)
    })

    it('STATE-09: updatedAt cũ trả 409, thiếu updatedAt trả 422', async () => {
      const target = await createUser('occ-test', undefined, deptA.id)
      const stale = new Date(Date.now() - 60_000).toISOString()
      const res = await call('PATCH', `/admin/members/${target.id}`, tokens.board, {
        studentId: `SV-occ-new-${tag}`,
        reason: 'Sửa bằng bản cũ',
        updatedAt: stale,
      })
      expect(res.statusCode).toBe(409)
      const missing = await call('PATCH', `/admin/members/${target.id}`, tokens.board, {
        studentId: `SV-occ-new-${tag}`,
        reason: 'Thiếu updatedAt',
      })
      expect(missing.statusCode).toBe(422)
    })

    it('RP-05: BOARD tự sửa tài khoản của mình nhận 403', async () => {
      const res = await patch(boardUser.id, tokens.board, { className: 'SE22B', reason: 'Tự sửa lớp' })
      expect(res.statusCode).toBe(403)
    })

    it('không đổi email của tài khoản BOARD/TECH_ADMIN khác (403)', async () => {
      const tech = await createUser('tech-email', 'TECH_ADMIN')
      const res = await patch(tech.id, tokens.board, { email: `takeover-${tag}@test.local`, reason: 'Đổi email quản trị' })
      expect(res.statusCode).toBe(403)
      const after = await db.user.findUnique({ where: { id: tech.id }, select: { email: true } })
      expect(after?.email).toBe(`tech-email-${tag}@test.local`)
    })

    it('email được chuẩn hóa chữ thường: viết hoa email đã có vẫn trả 409', async () => {
      const userB = await db.user.findUnique({ where: { id: memberBUser.id }, select: { email: true } })
      const res = await patch(memberAUser.id, tokens.board, { email: userB?.email.toUpperCase(), reason: 'Đổi email viết hoa' })
      expect(res.statusCode).toBe(409)
    })

    it('đổi studentId trùng sinh viên khác trả 409', async () => {
      const userB = await db.user.findUnique({ where: { id: memberBUser.id }, select: { studentId: true } })
      const res = await patch(memberAUser.id, tokens.board, {
        studentId: userB?.studentId,
        reason: 'Đổi trùng MSSV',
      })
      expect(res.statusCode).toBe(409)
      expect(res.json()).toMatchObject({ field: 'studentId', message: 'MSSV này đã có trong CLB rồi, bạn kiểm tra lại nhé.' })
    })

    it('sửa hồ sơ: lưu đủ ô, số Zalo về 10 số; nhật ký chỉ ghi tên ô', async () => {
      const target = await createUser('sua-ho-so', undefined, deptA.id)
      const res = await patch(target.id, tokens.board, {
        fullName: ' Hồ Gia Long ',
        faculty: 'Công nghệ',
        major: '',
        className: 'SE22B',
        cohort: 'Khóa 1',
        phoneNumber: '+84 900 000 150',
        mentorId: memberAUser.id,
        reason: 'Cập nhật theo thẻ sinh viên',
      })
      expect(res.statusCode).toBe(200)
      expect(await db.user.findUnique({ where: { id: target.id } })).toMatchObject({
        fullName: 'Hồ Gia Long',
        faculty: 'Công nghệ',
        major: null,
        className: 'SE22B',
        cohort: 'Khóa 1',
        phoneNumber: '0900000150',
        mentorId: memberAUser.id,
        studentId: `SV-sua-ho-so-${tag}`,
        departmentId: deptA.id,
      })
      const log = await db.auditLog.findFirstOrThrow({ where: { targetId: target.id, action: 'member.update_managed_data' } })
      expect(log.metadata).toEqual({ changedFields: ['fullName', 'className', 'cohort', 'faculty', 'phoneNumber', 'mentorId'] })
      const detail = await call('GET', `/admin/members/${target.id}`, tokens.board)
      expect(detail.json().profile).toMatchObject({ className: 'SE22B', mentor: { id: memberAUser.id } })
    })

    it('bạn nhập từ danh sách chưa có ngày vào CLB: Ban Chủ nhiệm bổ sung thì bạn ấy lấy được giấy xác nhận', async () => {
      const paper = () => call('POST', '/portal/certificates', tokens.memberA, { kind: 'TENURE' })
      expect((await paper()).statusCode).toBe(409)
      const tomorrow = vnDay(new Date(Date.now() + 86_400_000))
      expect((await patch(memberAUser.id, tokens.board, { joinedAt: tomorrow, reason: 'Gõ nhầm ngày' })).json().issues[0].path).toEqual(['joinedAt'])
      expect((await patch(memberAUser.id, tokens.board, { joinedAt: '2025-10-09', reason: 'Theo danh sách cũ' })).statusCode).toBe(200)
      expect(await db.user.findUnique({ where: { id: memberAUser.id } })).toMatchObject({ joinedAt: new Date('2025-10-09T00:00:00+07:00') })
      expect((await paper()).statusCode).toBe(200)
      // Lưu lại đúng ngày đó thì không tính là đã đổi.
      expect((await patch(memberAUser.id, tokens.board, { joinedAt: '2025-10-09', reason: 'Bấm lưu lần nữa' })).statusCode).toBe(200)
      expect(await db.auditLog.count({ where: { targetId: memberAUser.id, action: 'member.update_managed_data', metadata: { path: ['changedFields'], array_contains: ['joinedAt'] } } })).toBe(1)
      await db.certificate.deleteMany({ where: { userId: memberAUser.id } })
      await db.user.update({ where: { id: memberAUser.id }, data: { joinedAt: null } })
    })

    it('số Zalo sai, tự kèm chính mình hoặc người kèm đã rời thì báo đúng ô (422)', async () => {
      const gone = await createUser('kem-da-roi', undefined, deptA.id)
      await db.user.update({ where: { id: gone.id }, data: { memberStatus: 'LEFT' } })
      for (const [field, value] of [['phoneNumber', '12345'], ['mentorId', memberAUser.id], ['mentorId', gone.id], ['fullName', '']] as const) {
        const res = await patch(memberAUser.id, tokens.board, { [field]: value, reason: 'Thử giá trị sai' })
        expect(res.statusCode).toBe(422)
        expect(res.json().issues[0].path).toEqual([field])
      }
    })

    it('đổi ban: không chuyển vào ban ARCHIVED (409)', async () => {
      const res = await patch(memberAUser.id, tokens.board, {
        departmentId: deptArchived.id,
        reason: 'Chuyển vào ban cũ đã lưu trữ',
      })
      expect(res.statusCode).toBe(409)
    })

    it('RP-08: chuyển manager.a sang Ban B thì vai trò quản lý Ban A chuyển REVOKED trong cùng tx', async () => {
      const target = await createUser('mng-test-transfer', 'DEPARTMENT_MANAGER', deptA.id)
      const res = await patch(target.id, tokens.board, {
        departmentId: deptB.id,
        reason: 'Điều động sang ban B',
      })
      expect(res.statusCode).toBe(200)

      const updatedUser = await db.user.findUnique({ where: { id: target.id }, select: { departmentId: true } })
      expect(updatedUser?.departmentId).toBe(deptB.id)

      const oldRole = await db.userRole.findFirst({
        where: { userId: target.id, role: 'DEPARTMENT_MANAGER', departmentId: deptA.id },
      })
      expect(oldRole?.status).toBe('REVOKED')
      expect(oldRole?.revokeReason).toContain('Đổi ban')

      const audit = await db.auditLog.findFirst({
        where: { targetId: target.id, action: 'member.change_department' },
      })
      expect(audit).toBeTruthy()
      expect(audit?.reason).toBe('Điều động sang ban B')
    })

    it('sửa MSSV của cựu thành viên được; tình trạng không đổi được ở đây (422)', async () => {
      const target = await createUser('alumni-test', undefined, deptA.id)
      await db.user.update({ where: { id: target.id }, data: { memberStatus: 'ALUMNI' } })
      const studentId = `CUU-${tag}`.toUpperCase()
      expect((await patch(target.id, tokens.board, { studentId, reason: 'Gõ nhầm MSSV' })).statusCode).toBe(200)
      expect(await db.user.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ studentId, memberStatus: 'ALUMNI' })
      expect((await patch(target.id, tokens.board, { memberStatus: 'ACTIVE', reason: 'Quay lại' })).statusCode).toBe(422)
    })
  })
})
