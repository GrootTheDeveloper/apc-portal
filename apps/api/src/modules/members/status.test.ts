import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import { vnDay } from '../../lib/vnTime.js'
import { SESSION_COOKIE } from '../auth/session.js'
import { getHandover, handOver } from './handover.js'
import { applyDueStatusChanges, changeMemberStatus, clearExpiredContacts } from './status.service.js'

// Có bài đi trọn một luồng nhiều request, cần hạn chờ rộng hơn mặc định khi máy đang nặng.
vi.setConfig({ testTimeout: 20_000 })

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const PASSWORD = 'mat-khau-test-nguoi-di'
const tag = randomUUID().slice(0, 8)
const DAY = 24 * 60 * 60 * 1000
const OPTIONS = { enforcePrivilegedMinimum: false }
const dayFromNow = (days: number) => vnDay(new Date(Date.now() + days * DAY))

let passwordHash: string
let ip = 0
let count = 0
let dept: { id: string }
let otherDept: { id: string }
let board: { id: string; token: string }
let manager: { id: string; token: string }
let plain: { id: string; token: string }
/** người nhận việc, mới cho từng test */
let heir: { id: string }

async function person(data: { role?: 'BOARD' | 'DEPARTMENT_MANAGER' | 'TECH_ADMIN'; departmentId?: string } = {}) {
  const name = `di-${++count}-${tag}`
  const user = await db.user.create({
    data: { username: name, email: `${name}@test.local`, passwordHash, fullName: `Người Đi ${count}`, status: 'ACTIVE', mustChangePassword: false, departmentId: data.departmentId ?? dept.id, phoneNumber: '0900000001', contactEmail: `lh-${name}@test.local` },
  })
  if (data.role) {
    await db.userRole.create({ data: { userId: user.id, role: data.role, departmentId: data.role === 'DEPARTMENT_MANAGER' ? user.departmentId : null, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
  }
  return { id: user.id, username: name }
}

async function login(username: string) {
  const response = await app.inject({ method: 'POST', url: '/auth/login', payload: { username, password: PASSWORD }, headers: { origin: config.WEB_URL }, remoteAddress: `10.8.3.${++ip % 250}` })
  return passTwoFactor(response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value ?? '')
}
async function signedIn(data?: Parameters<typeof person>[0]) {
  const user = await person(data)
  return { ...user, token: await login(user.username) }
}
const call = (method: 'GET' | 'POST' | 'PATCH', url: string, token: string, payload?: object) =>
  app.inject({ method, url, cookies: token ? { [SESSION_COOKIE]: token } : {}, headers: { origin: config.WEB_URL }, ...(payload ? { payload } : {}) })

async function change(id: string, payload: Record<string, unknown>, token = board.token) {
  const { updatedAt } = await db.user.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } })
  return call('POST', `/admin/members/${id}/status`, token, { updatedAt, ...payload })
}
const pause = (id: string, extra: object = {}) => change(id, { action: 'PAUSE', reasonKind: 'HEALTH', note: 'Chuyện riêng', effectiveOn: dayFromNow(0), returnOn: dayFromNow(60), ...extra })
const statusOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { memberStatus: true } })).memberStatus
const detail = async (id: string, token = board.token) => (await call('GET', `/admin/members/${id}`, token)).json()
/** `key` của thứ duy nhất đang giữ */
const heldKey = async (id: string) => (await getHandover(id)).items[0]!.key
const consent = (subjectId: string) => db.consentRecord.create({ data: { subjectType: 'USER', subjectId, purpose: 'PUBLIC_NAME', policyVersion: 'test' } })
const issuePaths = (response: { json: () => { issues: { path: string[] }[] } }) => response.json().issues.map(({ path }) => path.join('.'))

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await app.ready()
  dept = await db.department.create({ data: { name: `Ban Đi ${tag}`, code: `di-${tag}` } })
  otherDept = await db.department.create({ data: { name: `Ban Khác ${tag}`, code: `khac-${tag}` } })
  board = await signedIn({ role: 'BOARD' })
  manager = await signedIn({ role: 'DEPARTMENT_MANAGER', departmentId: otherDept.id })
  plain = await signedIn()
})
beforeEach(async () => {
  heir = await person()
})

afterAll(async () => {
  const ids = (await db.user.findMany({ where: { username: { endsWith: tag } }, select: { id: true } })).map(({ id }) => id)
  const mine = { in: ids }
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: mine }, { targetId: mine }] } })
  await db.consentRecord.deleteMany({ where: { subjectId: mine } })
  await db.departmentTask.deleteMany({ where: { createdById: mine } })
  await db.event.deleteMany({ where: { createdById: mine } })
  await db.sharedAsset.deleteMany({ where: { name: { endsWith: tag } } })
  await db.contact.deleteMany({ where: { OR: [{ userId: mine }, { fullName: { endsWith: tag } }] } })
  for (const table of [db.memberStatusChange, db.memberFollowUp, db.memberNote, db.memberNotice, db.roleDecision, db.userRole, db.session, db.faceCard]) {
    await (table as typeof db.userRole).deleteMany({ where: { userId: mine } })
  }
  await db.user.deleteMany({ where: { id: mine } })
  await db.department.deleteMany({ where: { id: { in: [dept.id, otherDept.id] } } })
  await app.close()
})

it('chỉ Ban Chủ nhiệm đổi tình trạng, xem việc đang giữ, ghi chú và đánh dấu hỏi thăm', async () => {
  const { id } = await person({ departmentId: otherDept.id })
  const requests = [
    ['GET', 'handover'], ['POST', 'status'], ['POST', 'status/x/cancel'], ['POST', 'notes'], ['POST', 'follow-ups'],
  ] as const
  for (const [method, path] of requests) {
    const url = `/admin/members/${id}/${path}`
    expect((await call(method, url, '')).statusCode).toBe(401)
    expect((await call(method, url, plain.token)).statusCode).toBe(403)
    expect((await call(method, url, manager.token)).statusCode).toBe(403)
  }
  expect(await statusOf(id)).toBe('ACTIVE')
})

describe('tạm nghỉ', () => {
  it('nghỉ, nghỉ thêm rồi đi lại; vẫn đăng nhập được; nhật ký không có lý do sức khỏe', async () => {
    const target = await signedIn()
    expect((await pause(target.id)).statusCode).toBe(200)
    expect(await statusOf(target.id)).toBe('PAUSED')
    expect((await call('GET', '/portal/me/profile', target.token)).statusCode).toBe(200)

    expect((await change(target.id, { action: 'EXTEND', returnOn: dayFromNow(90) })).statusCode).toBe(200)
    const { status } = await detail(target.id)
    expect(vnDay(status.pause.from)).toBe(dayFromNow(0))
    expect(vnDay(status.pause.returnAt)).toBe(dayFromNow(90))

    expect((await change(target.id, { action: 'RESUME' })).statusCode).toBe(200)
    expect(await statusOf(target.id)).toBe('ACTIVE')
    const logs = JSON.stringify(await db.auditLog.findMany({ where: { targetId: target.id, action: 'member.change_status' } }))
    expect(logs).not.toMatch(/HEALTH|Chuyện riêng/)
    expect(logs).toContain('RESUME')
  })

  it('bước sai trả 409, dữ liệu không đổi', async () => {
    const { id } = await person()
    for (const payload of [{ action: 'RESUME' }, { action: 'EXTEND', returnOn: dayFromNow(30) }]) expect((await change(id, payload)).statusCode).toBe(409)
    expect(await db.memberStatusChange.count({ where: { userId: id } })).toBe(0)
  })

  it('ngày sai báo đúng ô (422)', async () => {
    const { id } = await person()
    for (const [payload, path] of [
      [{ returnOn: dayFromNow(0) }, 'returnOn'],
      [{ returnOn: dayFromNow(200) }, 'returnOn'],
      [{ effectiveOn: dayFromNow(400), returnOn: dayFromNow(420) }, 'effectiveOn'],
      [{ reasonKind: 'KHAC' }, 'reasonKind'],
    ] as const) {
      const response = await pause(id, payload)
      expect(response.statusCode).toBe(422)
      expect(issuePaths(response)).toEqual([path])
    }
    expect(await statusOf(id)).toBe('ACTIVE')
  })

  it('hẹn ngày: chưa tới thì vẫn hoạt động, tới ngày tác vụ đổi đúng một lần', async () => {
    const { id } = await person()
    const response = await pause(id, { effectiveOn: dayFromNow(5) })
    expect(response.json()).toMatchObject({ applied: false })
    expect(await statusOf(id)).toBe('ACTIVE')
    // Hẹn lại thì lịch mới thay lịch cũ.
    await pause(id, { effectiveOn: dayFromNow(6) })
    const { scheduled } = (await detail(id)).status
    expect(scheduled).toHaveLength(1)
    expect(scheduled[0]).toMatchObject({ action: 'PAUSE', overdue: false })

    await db.memberStatusChange.update({ where: { id: scheduled[0].id }, data: { effectiveAt: new Date(Date.now() - 1000) } })
    await Promise.all([applyDueStatusChanges(OPTIONS), applyDueStatusChanges(OPTIONS)])
    expect(await statusOf(id)).toBe('PAUSED')
    expect(await db.auditLog.findMany({ where: { targetId: id, serviceName: 'member-status' } })).toHaveLength(1)
  })

  it('đã hẹn mà chuyển nghỉ luôn hôm nay thì lịch cũ không còn, quay lại rồi không bị nghỉ thêm lần nữa', async () => {
    const { id } = await person()
    await pause(id, { effectiveOn: dayFromNow(5) })
    expect((await pause(id)).json()).toMatchObject({ applied: true })
    expect((await change(id, { action: 'RESUME' })).statusCode).toBe(200)
    expect(await db.memberStatusChange.count({ where: { userId: id, appliedAt: null } })).toBe(0)
  })

  it('bỏ lịch hẹn; lịch đã bỏ thì 404', async () => {
    const { id } = await person()
    await pause(id, { effectiveOn: dayFromNow(5) })
    const [{ id: changeId }] = (await detail(id)).status.scheduled
    const url = `/admin/members/${id}/status/${changeId}/cancel`
    expect((await call('POST', url, board.token)).statusCode).toBe(204)
    expect((await call('POST', url, board.token)).statusCode).toBe(404)
    expect((await detail(id)).status.scheduled).toEqual([])
    const query = new URLSearchParams({ from: new Date(Date.now() - DAY).toISOString(), to: new Date(Date.now() + DAY).toISOString(), targetId: id })
    const summaries: string[] = (await call('GET', `/admin/audit-logs?${query}`, board.token)).json().items.map((item: { summary: string }) => item.summary)
    expect(summaries.filter((text) => text.includes('hẹn'))).toEqual([expect.stringMatching(/^đã bỏ lịch hẹn đổi trạng thái của Người Đi/), expect.stringMatching(/^đã hẹn ngày đổi trạng thái của Người Đi/)])
  })
})

describe('rời CLB', () => {
  it('đang giữ việc thì phải chọn người nhận; giao xong mới rời, phiên mất hiệu lực ngay', async () => {
    const target = await signedIn({ role: 'DEPARTMENT_MANAGER' })
    const asset = await db.sharedAsset.create({ data: { name: `Kho mã ${tag}`, holderId: target.id, backupId: heir.id } })
    const task = await db.departmentTask.create({ data: { title: 'Việc dở', departmentId: dept.id, assigneeId: target.id, createdById: board.id } })
    const contact = await db.contact.create({ data: { fullName: `Diễn giả ${tag}`, groups: ['PARTNER'], keeperId: target.id } })
    const event = await db.event.create({
      data: { title: 'Buổi sắp tới', slug: `buoi-${randomUUID()}`, eventType: 'Workshop', description: 'x', startAt: new Date(Date.now() + DAY), endAt: new Date(Date.now() + 2 * DAY), createdById: board.id, organizers: { create: { userId: target.id, label: 'Phụ trách', isLead: true } } },
    })
    const mentee = await person()
    await db.user.update({ where: { id: mentee.id }, data: { mentorId: target.id } })
    await consent(target.id)

    const held = (await call('GET', `/admin/members/${target.id}/handover`, board.token)).json()
    const keys: string[] = held.items.map((item: { key: string }) => item.key)
    expect(held.items.map((item: { kind: string }) => item.kind).sort()).toEqual(['ASSET', 'CONTACTS', 'EVENTS', 'ROLE', 'TASKS'])
    expect(held.onWeb).toBe(true)
    expect(held.people.map((item: { id: string }) => item.id)).not.toContain(target.id)

    const missing = await change(target.id, { action: 'LEAVE', reasonKind: 'BUSY', handover: { [keys[0]!]: heir.id } })
    expect(missing.statusCode).toBe(422)
    expect(issuePaths(missing).sort()).toEqual(keys.slice(1).map((key) => `handover.${key}`).sort())
    expect(await statusOf(target.id)).toBe('ACTIVE')
    expect(await db.userRole.count({ where: { userId: heir.id } })).toBe(0)

    const response = await change(target.id, { action: 'LEAVE', reasonKind: 'BUSY', handover: Object.fromEntries(keys.map((key) => [key, heir.id])) })
    expect(response.statusCode).toBe(200)
    expect(await db.user.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ memberStatus: 'LEFT', status: 'INACTIVE' })
    expect((await call('GET', '/auth/me', target.token)).statusCode).toBe(401)
    expect(await login(target.username)).toBe('')

    expect(await db.userRole.findFirstOrThrow({ where: { userId: heir.id } })).toMatchObject({ role: 'DEPARTMENT_MANAGER', departmentId: dept.id, status: 'ACTIVE' })
    expect(await db.userRole.count({ where: { userId: target.id, status: 'ACTIVE' } })).toBe(0)
    expect(await db.sharedAsset.findUniqueOrThrow({ where: { id: asset.id } })).toMatchObject({ holderId: heir.id, backupId: null })
    expect((await db.departmentTask.findUniqueOrThrow({ where: { id: task.id } })).assigneeId).toBe(heir.id)
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).keeperId).toBe(heir.id)
    expect(await db.eventOrganizer.findMany({ where: { eventId: event.id } })).toMatchObject([{ userId: heir.id, isLead: true }])
    expect((await db.user.findUniqueOrThrow({ where: { id: mentee.id } })).mentorId).toBeNull()
    expect(await db.consentRecord.count({ where: { subjectId: target.id, revokedAt: null } })).toBe(0)

    // Rời là bước cuối.
    for (const payload of [{ action: 'RESUME' }, { action: 'LEAVE', reasonKind: 'BUSY' }]) expect((await change(target.id, payload)).statusCode).toBe(409)
    // Email đăng nhập không còn hiện ở quản trị.
    expect((await detail(target.id)).profile.email).toBeNull()
  }, 30_000)

  it('tài khoản đã ngừng từ trước vẫn ghi rời CLB được', async () => {
    const { id } = await person()
    const long = new Date(Date.now() - 400 * DAY)
    await db.user.update({ where: { id }, data: { status: 'INACTIVE', deactivatedAt: long } })
    expect((await change(id, { action: 'LEAVE', reasonKind: 'BUSY' })).statusCode).toBe(200)
    const after = await db.user.findUniqueOrThrow({ where: { id } })
    expect(after).toMatchObject({ memberStatus: 'LEFT', status: 'INACTIVE' })
    // Hạn 12 tháng giữ liên hệ tính từ lúc rời.
    expect(after.deactivatedAt!.getTime()).toBeGreaterThan(long.getTime())
  })

  it('trưởng của ban đã lưu trữ rời được mà không cần người nhận; vai được gỡ', async () => {
    const old = await db.department.create({ data: { name: `Ban Cũ ${tag}`, code: `cu-${tag}`, status: 'ARCHIVED' } })
    const { id } = await person()
    await db.userRole.create({ data: { userId: id, role: 'DEPARTMENT_MANAGER', departmentId: old.id, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
    expect((await getHandover(id)).items).toEqual([])
    expect((await change(id, { action: 'LEAVE', reasonKind: 'BUSY' })).statusCode).toBe(200)
    expect((await db.userRole.findFirstOrThrow({ where: { userId: id } })).status).toBe('REVOKED')
    await db.userRole.deleteMany({ where: { departmentId: old.id } })
    await db.department.delete({ where: { id: old.id } })
  })

  it('giao ghế Chủ nhiệm cho người đã ở trong Ban Chủ nhiệm: người đó chuyển sang ghế này; không tự nhận cho mình', async () => {
    const [target, next] = [await person({ role: 'BOARD' }), await person({ role: 'BOARD' })]
    const role = await db.userRole.findFirstOrThrow({ where: { userId: target.id } })
    await db.userRole.update({ where: { id: role.id }, data: { position: 'CHAIR' } })
    const give = (actorId: string) =>
      db.$transaction((tx) => handOver(tx, { service: 'test', user: { id: actorId, departmentId: null, roles: [] } }, target.id, { [`role:${role.id}`]: next.id }, OPTIONS, new Date()))
    await expect(give(next.id)).rejects.toMatchObject({ statusCode: 403 })
    await give(board.id)
    expect(await db.userRole.findMany({ where: { userId: next.id } })).toMatchObject([{ role: 'BOARD', position: 'CHAIR', status: 'ACTIVE' }])
  })

  it('người nhận đã rời, hoặc chính người đang rời, thì không nhận được (422)', async () => {
    const target = await person()
    await db.sharedAsset.create({ data: { name: `Tên miền ${tag}`, holderId: target.id } })
    await db.user.update({ where: { id: heir.id }, data: { memberStatus: 'LEFT' } })
    const key = await heldKey(target.id)
    for (const receiver of [heir.id, target.id]) expect((await change(target.id, { action: 'LEAVE', reasonKind: 'BUSY', handover: { [key]: receiver } })).statusCode).toBe(422)
  })

  it('đồng ý giữ trang Gương mặt thì trang còn, không thì gỡ ngay; chưa bật thì không giữ được', async () => {
    const [stay, hide, never] = [await person(), await person(), await person()]
    for (const { id } of [stay, hide]) {
      await consent(id)
      await db.user.update({ where: { id }, data: { shareCode: `ma-${id.slice(-7)}` } })
    }
    expect((await change(stay.id, { action: 'LEAVE', reasonKind: 'BUSY', publicProfile: 'KEEP' })).statusCode).toBe(200)
    expect((await change(hide.id, { action: 'LEAVE', reasonKind: 'BUSY', publicProfile: 'REMOVE' })).statusCode).toBe(200)
    const page = (id: string) => call('POST', '/public/members/by-code', '', { code: `ma-${id.slice(-7)}` })
    expect((await page(stay.id)).json()).toMatchObject({ isAlumnus: true })
    expect((await page(hide.id)).statusCode).toBe(404)
    expect((await change(never.id, { action: 'LEAVE', reasonKind: 'BUSY', publicProfile: 'KEEP' })).statusCode).toBe(422)
  })

  it('xóa tư cách: bắt buộc lý do, khóa tài khoản ngay, lý do chỉ Ban Chủ nhiệm đọc và không vào nhật ký', async () => {
    const target = await signedIn({ departmentId: otherDept.id })
    expect((await change(target.id, { action: 'EXPEL', note: '' })).statusCode).toBe(422)
    const note = 'Đã họp ngày hôm qua, cả ban đồng ý'
    expect((await change(target.id, { action: 'EXPEL', note })).statusCode).toBe(200)
    expect((await call('GET', '/auth/me', target.token)).statusCode).toBe(401)
    expect((await detail(target.id)).reasons).toMatchObject([{ action: 'EXPEL', note }])
    expect(await detail(target.id, manager.token)).not.toHaveProperty('reasons')
    expect(JSON.stringify(await db.auditLog.findMany({ where: { targetId: target.id } }))).not.toContain(note)
  })

  it('bản đang xem đã cũ thì 409, tự đổi tình trạng của mình thì 403, bấm hai lần chỉ tính một', async () => {
    const { id } = await person()
    const updatedAt = new Date(Date.now() - DAY).toISOString()
    expect((await change(id, { action: 'LEAVE', reasonKind: 'BUSY', updatedAt })).statusCode).toBe(409)
    expect((await change(board.id, { action: 'LEAVE', reasonKind: 'BUSY' })).statusCode).toBe(403)
    const both = await Promise.all([pause(id), pause(id)])
    expect(both.map((response) => response.statusCode).sort()).toEqual([200, 409])
    expect(await db.memberStatusChange.count({ where: { userId: id } })).toBe(1)
  })
})

describe('ra trường', () => {
  it('thành cựu thành viên: vẫn đăng nhập, chỉ còn phần của mình, có tên ở danh bạ cựu', async () => {
    const target = await signedIn({ role: 'DEPARTMENT_MANAGER' })
    const key = await heldKey(target.id)
    const response = await change(target.id, { action: 'GRADUATE', effectiveOn: dayFromNow(0), handover: { [key]: heir.id }, keepContact: 'YES' })
    expect(response.statusCode).toBe(200)
    expect(await db.user.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ memberStatus: 'ALUMNI', status: 'ACTIVE' })
    expect(await db.contact.findUniqueOrThrow({ where: { userId: target.id } })).toMatchObject({ groups: ['ALUMNI'], pastRole: `Trưởng ban Đi ${tag}` })
    expect(await db.consentRecord.findFirstOrThrow({ where: { subjectId: target.id, purpose: 'CONTACT_KEEP' } })).toMatchObject({ askedById: board.id, revokedAt: null })

    expect((await call('GET', '/auth/me', target.token)).statusCode).toBe(401)
    const token = await login(target.username)
    for (const url of ['/auth/me', '/portal/me/profile', '/portal/me/activity', '/portal/me/journey', '/portal/privacy/consents']) expect((await call('GET', url, token)).statusCode, url).toBe(200)
    for (const url of ['/portal/feed', '/portal/me/home', '/portal/members', '/portal/documents', '/portal/department', '/portal/events', '/portal/notifications', '/admin/members/counts']) expect((await call('GET', url, token)).statusCode, url).toBe(403)
  }, 30_000)

  it('đang tạm nghỉ vẫn ra trường được, đã ra trường rồi thì 409', async () => {
    const { id } = await person()
    expect((await pause(id)).statusCode).toBe(200)
    expect((await change(id, { action: 'GRADUATE', effectiveOn: dayFromNow(0) })).statusCode).toBe(200)
    expect(await statusOf(id)).toBe('ALUMNI')
    expect((await change(id, { action: 'GRADUATE', effectiveOn: dayFromNow(0) })).statusCode).toBe(409)
  })

  it('hẹn ngày ra trường: thiếu người nhận báo ngay; đủ thì chưa giao gì cho tới ngày đó', async () => {
    const target = await person({ role: 'DEPARTMENT_MANAGER' })
    const payload = { action: 'GRADUATE', effectiveOn: dayFromNow(20) }
    expect((await change(target.id, payload)).statusCode).toBe(422)
    const key = await heldKey(target.id)
    expect((await change(target.id, { ...payload, handover: { [key]: heir.id } })).json()).toMatchObject({ applied: false })
    expect(await db.userRole.count({ where: { userId: heir.id } })).toBe(0)

    // Tới ngày mà người nhận đã nghỉ: không đổi gì, hồ sơ báo quá ngày; xử lý xong thì lượt sau làm tiếp.
    await db.memberStatusChange.updateMany({ where: { userId: target.id }, data: { effectiveAt: new Date(Date.now() - 3 * DAY) } })
    await db.user.update({ where: { id: heir.id }, data: { memberStatus: 'PAUSED' } })
    await applyDueStatusChanges(OPTIONS)
    expect(await statusOf(target.id)).toBe('ACTIVE')
    expect((await detail(target.id)).status.scheduled).toMatchObject([{ action: 'GRADUATE', overdue: true }])
    await db.user.update({ where: { id: heir.id }, data: { memberStatus: 'ACTIVE' } })
    await applyDueStatusChanges(OPTIONS)
    expect(await statusOf(target.id)).toBe('ALUMNI')
    expect(await db.userRole.findFirstOrThrow({ where: { userId: heir.id } })).toMatchObject({ role: 'DEPARTMENT_MANAGER', grantedById: board.id })
  }, 30_000)

  it('ra trường tháng 10, lúc CLB đang khép năm cũ, thì ghi năm đó chứ không phải năm sau', async () => {
    const { startYear } = await db.clubYear.findFirstOrThrow({ where: { status: 'RUNNING' } })
    const { id } = await person()
    const { updatedAt } = await db.user.findUniqueOrThrow({ where: { id } })
    const actor = { service: 'test', user: { id: board.id, departmentId: null, roles: [] } }
    const input = { action: 'GRADUATE', effectiveOn: `${startYear + 1}-10-05`, updatedAt: updatedAt.toISOString() }
    await changeMemberStatus(actor, id, input, { ...OPTIONS, now: new Date(`${startYear + 1}-10-05T03:00:00Z`) })
    expect(await db.contact.findUniqueOrThrow({ where: { userId: id } })).toMatchObject({ graduatedYear: startYear + 1 })
  })

  it('quyền kỹ thuật: chỉ tạo yêu cầu chờ người thứ hai duyệt, không trao ngay', async () => {
    const target = await person({ role: 'TECH_ADMIN' })
    const rollback = new Error('hoàn lại')
    await expect(
      db.$transaction(async (tx) => {
        const termEndsAt = new Date(Date.now() + 90 * DAY)
        if ((await tx.siteSetting.updateMany({ data: { termEndsAt } })).count === 0) await tx.siteSetting.create({ data: { info: {}, termEndsAt } })
        const role = await tx.userRole.findFirstOrThrow({ where: { userId: target.id } })
        await handOver(tx, { service: 'test', user: { id: board.id, departmentId: null, roles: [] } }, target.id, { [`role:${role.id}`]: heir.id }, OPTIONS, new Date())
        expect(await tx.roleDecision.findFirstOrThrow({ where: { userId: heir.id } })).toMatchObject({ action: 'GRANT', role: 'TECH_ADMIN', status: 'PENDING' })
        expect(await tx.userRole.count({ where: { userId: heir.id } })).toBe(0)
        throw rollback
      }),
    ).rejects.toBe(rollback)
  })
})

it('liên hệ của người đi quá 12 tháng được xóa, trừ khi đồng ý cho giữ; tên và email đăng nhập còn nguyên', async () => {
  const [left, kept, recent, alumnus] = [await person(), await person(), await person(), await person()]
  const long = new Date(Date.now() - 400 * DAY)
  for (const { id } of [left, kept]) await db.user.update({ where: { id }, data: { memberStatus: 'LEFT', status: 'INACTIVE', deactivatedAt: long } })
  await db.user.update({ where: { id: recent.id }, data: { memberStatus: 'LEFT', status: 'INACTIVE', deactivatedAt: new Date(Date.now() - 100 * DAY) } })
  await db.user.update({ where: { id: alumnus.id }, data: { memberStatus: 'ALUMNI' } })
  await db.memberStatusChange.create({ data: { userId: alumnus.id, action: 'GRADUATE', effectiveAt: long, appliedAt: long, createdById: board.id } })
  await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: kept.id, purpose: 'CONTACT_KEEP', policyVersion: 'test' } })

  expect(await clearExpiredContacts()).toBeGreaterThanOrEqual(2)
  const phoneOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { phoneNumber: true, contactEmail: true, email: true, fullName: true } }))
  for (const { id } of [left, alumnus]) expect(await phoneOf(id)).toMatchObject({ phoneNumber: null, contactEmail: null, email: expect.stringContaining('@'), fullName: expect.any(String) })
  for (const { id } of [kept, recent]) expect((await phoneOf(id)).phoneNumber).toBe('0900000001')
})

describe('ghi chú và hỏi thăm', () => {
  it('Ban Chủ nhiệm ghi và đọc được; trưởng ban không thấy; nhật ký không chép chữ', async () => {
    const { id } = await person({ departmentId: otherDept.id })
    expect((await call('POST', `/admin/members/${id}/notes`, board.token, { text: '  ' })).statusCode).toBe(422)
    expect((await call('POST', `/admin/members/${id}/notes`, board.token, { text: 'Muốn thử đứng lớp' })).statusCode).toBe(201)
    expect((await call('POST', '/admin/members/khong-co/notes', board.token, { text: 'Lạc' })).statusCode).toBe(404)
    expect((await detail(id)).notes).toMatchObject([{ text: 'Muốn thử đứng lớp', author: expect.any(String) }])
    expect(await detail(id, manager.token)).not.toHaveProperty('notes')
    expect(JSON.stringify(await db.auditLog.findMany({ where: { targetId: id } }))).not.toContain('đứng lớp')
  })

  it('đánh dấu cần hỏi thăm một lần; lần hai hoặc bạn đang nghỉ thì 409', async () => {
    const [target, away] = [await person(), await person()]
    const mark = (id: string) => call('POST', `/admin/members/${id}/follow-ups`, board.token, { reason: 'Dạo này ít nói' })
    expect((await mark(target.id)).statusCode).toBe(201)
    expect((await mark(target.id)).statusCode).toBe(409)
    await pause(away.id)
    expect((await mark(away.id)).statusCode).toBe(409)
  })

  it('tạm nghỉ đã tới ngày dự kiến quay lại thì nằm trong danh sách cần hỏi thăm', async () => {
    const { id } = await person()
    await pause(id)
    const ids = async () => (await call('POST', '/admin/members/search', board.token, { followUp: true, pageSize: 100 })).json().items.map((item: { id: string }) => item.id)
    expect(await ids()).not.toContain(id)
    await db.memberStatusChange.updateMany({ where: { userId: id }, data: { returnAt: new Date(Date.now() - 1000) } })
    expect(await ids()).toContain(id)
  })
})
