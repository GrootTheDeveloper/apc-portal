import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { summarize } from './describe.js'

// B4: xem nhật ký. Postgres thật; mọi dòng mẫu mang targetId chứa `tag` để dọn và assert đúng phần của mình.
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const ACCESS = { incidentId: 'INC-20261112-01', reason: 'Điều tra đăng nhập bất thường' }
const FROM = '2026-10-31T17:00:00.000Z' // 00:00 01/11 giờ Việt Nam
const TO = '2026-11-01T17:00:00.000Z' // 00:00 02/11 giờ Việt Nam
const range = `from=${FROM}&to=${TO}&pageSize=100`

const KEYS = ['board', 'tech', 'both', 'manager', 'member'] as const
type Key = (typeof KEYS)[number]
const users = {} as Record<Key, AuthUser>
const ids = {} as Record<'business' | 'security' | 'operations' | 'before' | 'after' | 'account' | 'role', string>

app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as Key | undefined
  request.user = key ? users[key] : null
})

const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, user: Key | null, body?: object) =>
  app.inject({
    method, url,
    ...(body ? { payload: body } : {}),
    headers: { origin: config.WEB_URL, ...(user ? { 'x-test-user': user } : {}) },
  })
/** id các dòng mẫu của file này có trong kết quả */
const mine = (response: { json: () => { items: { id: string }[] } }) =>
  response.json().items.map((item) => item.id).filter((id) => Object.values(ids).includes(id)).sort()
const incidentLogs = (user: Key, targetId: string | null) =>
  db.auditLog.findMany({
    where: { actorId: users[user].id, action: 'system.incident_access', targetType: 'AUDIT_LOG', targetId },
    orderBy: { createdAt: 'desc' },
  })

const makeLog = async (name: keyof typeof ids, data: Partial<Prisma.AuditLogUncheckedCreateInput>) => {
  const row = await db.auditLog.create({
    data: {
      action: 'account.lock', targetType: 'USER', targetId: `${name}-${tag}`, category: 'BUSINESS', result: 'SUCCESS',
      actorId: users.member.id, actorRole: 'BOARD', createdAt: new Date('2026-11-01T05:00:00.000Z'), ...data,
    },
  })
  ids[name] = row.id
}

beforeAll(async () => {
  for (const key of KEYS) {
    const { id } = await db.user.create({
      data: { username: `b4-${key}-${tag}`, email: `b4-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `B4 ${key}`, status: 'ACTIVE' },
    })
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId: null }]
    if (key === 'board' || key === 'both') roles.push({ role: 'BOARD', departmentId: null })
    if (key === 'tech' || key === 'both') roles.push({ role: 'TECH_ADMIN', departmentId: null })
    if (key === 'manager') roles.push({ role: 'DEPARTMENT_MANAGER', departmentId: 'ban-a' })
    users[key] = { id, departmentId: null, roles }
  }
  await makeLog('business', {
    ipAddress: '203.0.113.7', reason: 'Gửi từ nguoi.dung@test.local',
    // Dòng cũ lỡ lưu khóa nhạy cảm (ghi thẳng database, không qua audit()).
    metadata: { changes: ['status'], contactEmail: 'lien.he@test.local', nested: { profileCode: 'ABCDEFGH2345', token: 'bi-mat' } },
  })
  await makeLog('security', { category: 'SECURITY', result: 'FAILURE', action: 'auth.denied', createdAt: new Date(FROM) })
  await makeLog('operations', { category: 'OPERATIONS', action: 'retention.dry_run', actorType: 'SERVICE', actorId: null, actorRole: null, serviceName: `job-${tag}` })
  // Hai nhóm Ban Chủ nhiệm được xem dù thuộc loại bảo mật; người làm khác để không lẫn vào phép lọc theo người.
  await makeLog('account', { category: 'SECURITY', actorId: users.tech.id, ipAddress: '203.0.113.9', userAgent: 'may-cua-ky-thuat' })
  await makeLog('role', { category: 'SECURITY', actorId: users.tech.id, action: 'role.grant', metadata: { role: 'DEPARTMENT_MANAGER' } })
  await makeLog('before', { createdAt: new Date('2026-10-31T16:59:59.999Z') })
  await makeLog('after', { createdAt: new Date(TO) })
  await app.ready()
})

afterAll(async () => {
  await app.close()
  const userIds = Object.values(users).map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { id: { in: Object.values(ids) } }] } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
})

describe('GET /admin/audit-logs', () => {
  it('BOARD thấy BUSINESS cùng nhóm tài khoản, vai; TECH_ADMIN thấy SECURITY và OPERATIONS; có cả hai vai thì hợp quyền', async () => {
    const expected = {
      board: [ids.business, ids.account, ids.role],
      tech: [ids.security, ids.operations, ids.account, ids.role],
      both: [ids.business, ids.security, ids.operations, ids.account, ids.role],
    }
    for (const [user, rows] of Object.entries(expected)) {
      const response = await call('GET', `/admin/audit-logs?${range}`, user as Key)
      expect(response.statusCode).toBe(200)
      expect(mine(response)).toEqual([...rows].sort())
    }
    const board = (await call('GET', `/admin/audit-logs?${range}`, 'board')).json()
    expect(board.items.every((item: { category: string; action: string }) => item.category === 'BUSINESS' || /^(account|role)\./.test(item.action))).toBe(true)
    for (const hidden of ['ipAddress', 'userAgent', 'metadata']) expect(board.items.some((item: object) => hidden in item)).toBe(false)
  })

  it('khoảng ngày giờ Việt Nam đúng với UTC trong database: lấy 00:00, không lấy 23:59:59.999 hôm trước và 00:00 hôm sau', async () => {
    const found = [...mine(await call('GET', `/admin/audit-logs?${range}`, 'both'))]
    expect(found).toContain(ids.security)
    expect(found).not.toContain(ids.before)
    expect(found).not.toContain(ids.after)
  })

  it('lọc theo người thực hiện, tác vụ, hành động, đối tượng, kết quả; phân trang', async () => {
    const list = async (query: string) => mine(await call('GET', `/admin/audit-logs?${range}&${query}`, 'both'))
    expect(await list(`actor=B4-MEMBER-${tag}`)).toEqual([ids.business, ids.security].sort())
    expect(await list(`actor=job-${tag}`)).toEqual([ids.operations])
    expect(await list(`actor=b4-member-${tag}&action=auth.denied`)).toEqual([ids.security])
    expect(await list(`targetType=USER&targetId=business-${tag}`)).toEqual([ids.business])
    expect(await list(`targetType=EVENT&targetId=business-${tag}`)).toEqual([])
    expect(await list(`area=accounts&actor=b4-tech-${tag}`)).toEqual([ids.account, ids.role].sort())
    expect(await list(`area=events&actor=b4-tech-${tag}`)).toEqual([])
    expect(await list(`automatic=1&actor=job-${tag}`)).toEqual([ids.operations])
    expect(await list(`actor=b4-member-${tag}&result=SUCCESS`)).toEqual([ids.business])
    const paged = await call('GET', `/admin/audit-logs?from=${FROM}&to=${TO}&actor=b4-member-${tag}&page=2&pageSize=1`, 'both')
    expect(paged.json()).toMatchObject({ total: 2, page: 2, pageSize: 1, items: [{ id: ids.security }] })
  })

  it('mỗi dòng là một câu có tên đối tượng, tìm được theo tên người hoặc công việc, kèm người trong khoảng ngày', async () => {
    const target = await db.user.create({ data: { username: `b4-dich-${tag}`, email: `b4-dich-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Đích ${tag}` } })
    const row = await db.auditLog.create({
      data: {
        action: 'member.change_status', targetType: 'USER', targetId: target.id, category: 'BUSINESS', result: 'SUCCESS', actorId: users.board.id,
        createdAt: new Date('2026-11-01T06:00:00.000Z'), metadata: { oldStatus: 'ACTIVE', newStatus: 'PAUSED' },
      },
    })
    const search = async (q: string) => (await call('GET', `/admin/audit-logs?${range}&q=${encodeURIComponent(q)}`, 'board')).json()
    const byName = await search(`Đích ${tag}`)
    expect(byName.items).toEqual([
      expect.objectContaining({
        id: row.id, area: 'members', summary: `đã đổi trạng thái của Đích ${tag}`, change: { before: ['Đang hoạt động'], after: ['Tạm nghỉ'] },
      }),
    ])
    expect(byName.actors).toContainEqual({ id: users.board.id, fullName: 'B4 board' })
    expect((await search('đổi trạng thái')).items.map((item: { id: string }) => item.id)).toContain(row.id)
    expect((await search(`không ai ${tag}`)).items).toEqual([])
    expect((await call('GET', `/admin/audit-logs?${range}&q=a@test.local`, 'board')).statusCode).toBe(422)
    await db.auditLog.delete({ where: { id: row.id } })
    await db.user.delete({ where: { id: target.id } })
  })

  it('link đặt lại mật khẩu nói rõ của tài khoản nào, vì người dùng link gần như luôn chưa đăng nhập', () => {
    const say = (action: string, targetId: string | null, result: 'SUCCESS' | 'FAILURE' = 'SUCCESS') => summarize({ action, targetType: 'USER', targetId, result, metadata: null }, new Map([['USER:a', 'An']]))
    expect(say('auth.password_link', 'a')).toBe('đã xin link đặt lại mật khẩu cho An')
    expect(say('auth.password_link_use', 'a')).toBe('đã đặt lại mật khẩu của An bằng link gửi qua email')
    expect(say('auth.password_link', 'a', 'FAILURE')).toBe('thử xin link đặt lại mật khẩu cho An nhưng không được')
    expect(say('auth.password_link', null, 'FAILURE')).toBe('thử xin link đặt lại mật khẩu cho một bạn nhưng không được')
  })

  it('hẹn ngày đổi trạng thái, đánh dấu hỏi thăm và đưa trang lên web có câu riêng', () => {
    const say = (action: string, targetType: string, targetId: string, metadata: object) => summarize({ action, targetType, targetId, result: 'SUCCESS', metadata }, new Map([['USER:a', 'An'], ['CONTACT:c', 'Chi'], ['SITE_PAGE:home', 'chủ']]))
    expect(say('member.change_status', 'USER', 'a', { stage: 'scheduled' })).toBe('đã hẹn ngày đổi trạng thái của An')
    expect(say('member.change_status', 'USER', 'a', { stage: 'cancelled' })).toBe('đã bỏ lịch hẹn đổi trạng thái của An')
    expect(say('follow_up.update', 'USER', 'a', { step: 'marked' })).toBe('đã đánh dấu cần hỏi thăm An')
    expect(say('contact.stop', 'CONTACT', 'c', { stop: true })).toBe('đã ghi Chi là Không liên hệ')
    expect(say('contact.stop', 'CONTACT', 'c', { stop: false })).toBe('đã cho liên hệ lại với Chi')
    expect(say('website.publish', 'SITE_PAGE', 'home', {})).toBe('đã đưa bản mới của trang chủ lên web')
  })

  it('thiếu khoảng thời gian, khoảng ngược hoặc quá 31 ngày trả 422; đúng 31 ngày thì được', async () => {
    for (const query of ['', `from=${FROM}`, `to=${TO}`, `from=${TO}&to=${FROM}`]) {
      expect((await call('GET', `/admin/audit-logs?${query}`, 'board')).statusCode).toBe(422)
    }
    const wide = await call('GET', '/admin/audit-logs?from=2026-10-01T00:00:00.000Z&to=2026-11-01T00:00:00.001Z', 'board')
    expect(wide.statusCode).toBe(422)
    expect(wide.json().message).toContain('thu hẹp')
    expect((await call('GET', '/admin/audit-logs?from=2026-10-01T00:00:00.000Z&to=2026-11-01T00:00:00.000Z', 'board')).statusCode).toBe(200)
  })

  it('không nhận email, mã hồ sơ/đăng ký làm bộ lọc', async () => {
    for (const query of ['actor=a@test.local', 'targetId=a@test.local', 'targetId=ABCDEFGH2345']) {
      expect((await call('GET', `/admin/audit-logs?${range}&${query}`, 'board')).statusCode).toBe(422)
    }
  })
})

describe('GET /admin/audit-logs/:id', () => {
  it('BOARD không nhận IP và trình duyệt khi không có sự cố; người giữ quyền kỹ thuật thì có', async () => {
    const board = await call('GET', `/admin/audit-logs/${ids.account}`, 'board')
    expect(board.statusCode).toBe(200)
    expect(board.body).not.toContain('203.0.113.9')
    expect(board.body).not.toContain('may-cua-ky-thuat')
    expect((await call('GET', `/admin/audit-logs/${ids.account}`, 'tech')).json()).toMatchObject({ ipAddress: '203.0.113.9', userAgent: 'may-cua-ky-thuat' })
  })

  it('BOARD xem chi tiết dòng BUSINESS, dữ liệu nhạy cảm và email bị loại', async () => {
    const response = await call('GET', `/admin/audit-logs/${ids.business}`, 'both')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      id: ids.business, ipAddress: '203.0.113.7', actorRole: 'BOARD', result: 'SUCCESS', reason: 'Gửi từ [email]',
      actor: { username: `b4-member-${tag}` }, metadata: { changes: ['status'], contactEmail: '[email]', nested: {} },
    })
    for (const leaked of ['@test.local', 'ABCDEFGH2345', 'bi-mat']) expect(response.body).not.toContain(leaked)
  })

  it('mở thẳng dòng ngoài quyền nhận 403 và có dòng nhật ký từ chối; id không có trả 404', async () => {
    expect((await call('GET', `/admin/audit-logs/${ids.security}`, 'board')).statusCode).toBe(403)
    expect((await call('GET', `/admin/audit-logs/${ids.operations}`, 'board')).statusCode).toBe(403)
    expect((await call('GET', `/admin/audit-logs/${ids.business}`, 'tech')).statusCode).toBe(403)
    expect(await db.auditLog.count({ where: { actorId: users.board.id, action: 'auth.denied', targetId: '/admin/audit-logs/:id', result: 'FAILURE' } })).toBe(2)
    expect((await call('GET', '/admin/audit-logs/khong-ton-tai', 'board')).statusCode).toBe(404)
  })

  it('có cả hai vai trò thì mở được mọi loại', async () => {
    for (const id of [ids.business, ids.security, ids.operations, ids.account]) {
      expect((await call('GET', `/admin/audit-logs/${id}`, 'both')).statusCode).toBe(200)
    }
  })
})

describe('Quyền INCIDENT', () => {
  const filters = { from: FROM, to: TO, pageSize: 100 }

  it('BOARD tìm được SECURITY/OPERATIONS, TECH_ADMIN tìm được BUSINESS; mỗi lần ghi một dòng SECURITY kèm mã sự cố', async () => {
    for (const [user, rows] of [['board', [ids.security, ids.operations]], ['tech', [ids.business]]] as const) {
      const response = await call('POST', '/admin/audit-logs/search', user, { ...filters, ...ACCESS })
      expect(response.statusCode).toBe(200)
      expect(mine(response)).toEqual([...rows].sort())
      const logs = await incidentLogs(user, null)
      expect(logs).toHaveLength(1)
      expect(logs[0]).toMatchObject({ category: 'SECURITY', result: 'SUCCESS', ...ACCESS })
    }
  })

  it('BOARD mở được chi tiết SECURITY, TECH_ADMIN mở được BUSINESS; lần xem có dòng nhật ký riêng', async () => {
    for (const [user, id] of [['board', ids.security], ['tech', ids.business]] as const) {
      const response = await call('POST', `/admin/audit-logs/${id}/metadata`, user, ACCESS)
      expect(response.statusCode).toBe(200)
      expect(response.json().id).toBe(id)
      expect(response.body).not.toContain('@test.local')
      const logs = await incidentLogs(user, id)
      expect(logs).toHaveLength(1)
      expect(logs[0]).toMatchObject({ category: 'SECURITY', ...ACCESS })
    }
  })

  it('thiếu hoặc sai mã sự cố, thiếu lý do, quá 31 ngày trả 422 và không ghi lượt xem', async () => {
    const before = await db.auditLog.count({ where: { actorId: users.board.id, action: 'system.incident_access' } })
    for (const body of [{}, { reason: ACCESS.reason }, { incidentId: ACCESS.incidentId }, { ...ACCESS, incidentId: 'INC-1' }, { ...ACCESS, reason: ' ' }]) {
      expect((await call('POST', '/admin/audit-logs/search', 'board', { ...filters, ...body })).statusCode).toBe(422)
      expect((await call('POST', `/admin/audit-logs/${ids.security}/metadata`, 'board', body)).statusCode).toBe(422)
    }
    expect((await call('POST', '/admin/audit-logs/search', 'board', { ...ACCESS, from: '2026-01-01T00:00:00.000Z', to: TO })).statusCode).toBe(422)
    expect(await db.auditLog.count({ where: { actorId: users.board.id, action: 'system.incident_access' } })).toBe(before)
    expect((await call('POST', '/admin/audit-logs/khong-ton-tai/metadata', 'board', ACCESS)).statusCode).toBe(404)
  })
})

it.each([[null, 401], ['member', 403], ['manager', 403]] as const)('%s bị từ chối %i ở mọi API nhật ký', async (user, status) => {
  expect((await call('GET', `/admin/audit-logs?${range}`, user)).statusCode).toBe(status)
  expect((await call('GET', `/admin/audit-logs/${ids.business}`, user)).statusCode).toBe(status)
  expect((await call('POST', '/admin/audit-logs/search', user, { from: FROM, to: TO, ...ACCESS })).statusCode).toBe(status)
  expect((await call('POST', `/admin/audit-logs/${ids.business}/metadata`, user, ACCESS)).statusCode).toBe(status)
})

it('không có API sửa, xóa nhật ký', async () => {
  for (const method of ['PATCH', 'PUT', 'DELETE'] as const) {
    expect((await call(method, `/admin/audit-logs/${ids.business}`, 'both', {})).statusCode).toBe(404)
  }
  expect(await db.auditLog.count({ where: { id: ids.business } })).toBe(1)
})
