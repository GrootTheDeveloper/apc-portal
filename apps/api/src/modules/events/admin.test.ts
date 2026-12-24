import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { formatVnTime, vnDay } from '../../lib/vnTime.js'
import type { AuthUser } from '../auth/rbac.js'
import { EMAIL_TEMPLATES } from '../email/templates.js'

// Test tích hợp với Postgres thật (như events.test.ts), người dùng giả qua header x-test-user
// (như files.test.ts). Mọi request POST/PATCH gửi Origin đúng WEB_URL để qua kiểm tra CSRF.
const config = loadConfig({ NODE_ENV: 'test' })
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)
const HOUR_MS = 3_600_000

type UserKey = 'manager' | 'managerB' | 'managerBoth' | 'board' | 'member'
const users = {} as Record<UserKey, AuthUser>
const userIds: string[] = []
const departmentIds: string[] = []
const eventIds: string[] = []

let app: ReturnType<typeof buildApp>
let deptA = ''
let deptB = ''
let deptArchived = ''

const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS)

async function get(user: UserKey | null, url: string) {
  return app.inject({ method: 'GET', url, headers: user ? { 'x-test-user': user } : {} })
}
async function post(user: UserKey | null, url: string, payload?: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url,
    ...(payload && { payload }), // exactOptionalPropertyTypes: không gửi khóa khi không có payload
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
  })
}
/** Sửa buổi thì tự kèm bản đang có trong database, như màn hình vừa mở; test tự gửi `updatedAt` thì giữ nguyên. */
async function patchReq(user: UserKey | null, url: string, payload?: Record<string, unknown>) {
  const eventId = /^\/admin\/events\/([^/]+)$/.exec(url)?.[1]
  if (eventId && payload && !('updatedAt' in payload)) {
    const event = await db.event.findUnique({ where: { id: eventId }, select: { updatedAt: true } })
    payload = { ...payload, updatedAt: (event?.updatedAt ?? new Date()).toISOString() }
  }
  return app.inject({
    method: 'PATCH',
    url,
    ...(payload && { payload }),
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
  })
}

/** Dữ liệu gửi lên POST /admin/events, hợp lệ mặc định (startAt +48h, endAt +50h). */
function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: `Sự kiện mới ${randomUUID().slice(0, 6)}`,
    description: 'Mô tả sự kiện quản trị.',
    eventType: 'Workshop',
    audience: 'DEPARTMENT',
    startAt: inHours(48).toISOString(),
    endAt: inHours(50).toISOString(),
    ...overrides,
  }
}

/** Tạo sự kiện trực tiếp trong DB cho các tình huống có sẵn trạng thái/phạm vi. */
async function createEventFixture(opts: {
  departmentId?: string | null
  status?: 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'ENDED'
  audience?: 'PUBLIC' | 'CLUB' | 'DEPARTMENT'
  capacity?: number | null
  createdBy?: string
  startAt?: Date
}) {
  const suffix = randomUUID().slice(0, 6)
  const startAt = opts.startAt ?? inHours(48)
  const event = await db.event.create({
    data: {
      title: `Sự kiện E4 ${suffix}`,
      slug: `evt-e4-${randomUUID()}`,
      description: 'Mô tả sự kiện test.',
      eventType: 'Workshop',
      status: opts.status ?? 'PUBLISHED',
      audience: opts.audience ?? 'DEPARTMENT',
      departmentId: opts.departmentId ?? null,
      createdById: opts.createdBy ?? userIds[0]!,
      startAt,
      endAt: new Date(startAt.getTime() + 2 * HOUR_MS),
      capacity: opts.capacity ?? null,
    },
  })
  eventIds.push(event.id)
  return event
}

async function createGuestRegistration(eventId: string, email: string) {
  await db.eventRegistration.create({
    data: { eventId, guestFullName: 'Khách test', guestEmail: email, registrationCode: randomUUID().slice(0, 12).toUpperCase() },
  })
}

beforeAll(async () => {
  app = buildApp(config)
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as UserKey | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()

  const [a, b, archived] = await Promise.all([
    db.department.create({ data: { name: `Ban A ${tag}`, code: `evt4-a-${tag}` } }),
    db.department.create({ data: { name: `Ban B ${tag}`, code: `evt4-b-${tag}` } }),
    db.department.create({ data: { name: `Ban C ${tag}`, code: `evt4-c-${tag}`, status: 'ARCHIVED' } }),
  ])
  deptA = a.id
  deptB = b.id
  deptArchived = archived.id
  departmentIds.push(deptA, deptB, deptArchived)

  const mkUser = async (key: string, departmentId: string | null, fullName: string) => {
    const user = await db.user.create({
      data: {
        username: `evt4-${key}-${tag}`,
        email: `evt4-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName,
        departmentId,
        mustChangePassword: false,
      },
    })
    userIds.push(user.id)
    return user
  }

  const managerA = await mkUser('manager', deptA, 'Quản lý Ban A')
  const managerB = await mkUser('managerB', deptB, 'Quản lý Ban B')
  const managerBoth = await mkUser('managerBoth', deptA, 'Quản lý hai ban')
  const board = await mkUser('board', null, 'Thành viên Ban Chủ nhiệm')
  const member = await mkUser('member', deptA, 'Thành viên thường')

  // roles luôn có dòng MEMBER nền (RP-01); ROLE bảng user_roles không cần tạo vì rbac đọc request.user.
  const base = (departmentId: string | null) => ({ role: 'MEMBER' as const, departmentId })
  users.manager = { id: managerA.id, departmentId: deptA, roles: [base(deptA), { role: 'DEPARTMENT_MANAGER', departmentId: deptA }] }
  users.managerB = { id: managerB.id, departmentId: deptB, roles: [base(deptB), { role: 'DEPARTMENT_MANAGER', departmentId: deptB }] }
  users.managerBoth = {
    id: managerBoth.id,
    departmentId: deptA,
    roles: [base(deptA), { role: 'DEPARTMENT_MANAGER', departmentId: deptA }, { role: 'DEPARTMENT_MANAGER', departmentId: deptB }],
  }
  users.board = { id: board.id, departmentId: null, roles: [base(null), { role: 'BOARD', departmentId: null }] }
  users.member = { id: member.id, departmentId: deptA, roles: [base(deptA)] }
})

afterAll(async () => {
  await app.close()
  const seats = await db.eventRegistration.findMany({ where: { eventId: { in: eventIds } }, select: { id: true } })
  await db.notificationDelivery.deleteMany({ where: { refId: { in: [...eventIds, ...seats.map(({ id }) => id)] } } })
  // 401/403 bị chặn cũng ghi audit (targetType ROUTE, actorId là người gọi) — xóa theo actorId luôn.
  await db.auditLog.deleteMany({
    where: { OR: [{ targetType: 'EVENT', targetId: { in: eventIds } }, { actorId: { in: userIds } }] },
  })
  await db.eventRegistration.deleteMany({ where: { eventId: { in: eventIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
})

// ─── GET /admin/events ──────────────────────────────────────────────────────

describe('GET /admin/events', () => {
  it('sắp tới lên trước (gần nhất ở trên), đã qua xuống sau (mới nhất ở trên), phân trang nối đúng', async () => {
    const dept = await db.department.create({ data: { name: `Ban xếp ${tag}`, code: `evt4-xep-${tag}` } })
    departmentIds.push(dept.id)
    const ids: Record<string, string> = {}
    for (const [key, hours] of [['cũ', -200], ['xa', 100], ['vừa qua', -50], ['gần', 5]] as const) {
      ids[key] = (await createEventFixture({ departmentId: dept.id, startAt: inHours(hours) })).id
    }
    const order: string[] = []
    for (const page of [1, 2]) {
      const response = await get('board', `/admin/events?departmentId=${dept.id}&pageSize=3&page=${page}`)
      expect(response.json().total).toBe(4)
      order.push(...(response.json().items as { id: string }[]).map((item) => item.id))
    }
    expect(order).toEqual([ids['gần'], ids['xa'], ids['vừa qua'], ids['cũ']])
  })

  it('board thấy mọi sự kiện, kể cả DRAFT và ARCHIVED', async () => {
    const draft = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })
    const archived = await createEventFixture({ departmentId: deptA, status: 'PUBLISHED' })
    await db.event.update({ where: { id: archived.id }, data: { status: 'ARCHIVED' } })
    const otherDept = await createEventFixture({ departmentId: deptB })

    // Lọc theo ban của test này để kết quả tất định: các file test chạy song song tạo thêm sự kiện
    // (kể cả departmentId null) nên KHÔNG khẳng định gì về items[0] của danh sách không lọc.
    const response = await get('board', `/admin/events?departmentId=${deptA}&pageSize=100`)
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body).toEqual(expect.objectContaining({ page: 1, pageSize: 100 }))
    const items = body.items as { id: string; status: string; registeredCount: number; department: { id: string } | null }[]
    const byId = new Map(items.map((item) => [item.id, item]))
    expect(byId.get(draft.id)?.status).toBe('DRAFT')
    expect(byId.get(archived.id)?.status).toBe('ARCHIVED')
    for (const item of items) {
      // Mọi dòng trả ra đều đủ số đăng ký và thông tin ban quản lý.
      expect(item.registeredCount).toEqual(expect.any(Number))
      expect(item.department).toEqual(expect.objectContaining({ id: deptA }))
    }

    // Không lọc ban: BOARD vẫn thấy được sự kiện của ban khác trong danh sách.
    const unfilteredIds = ((await get('board', '/admin/events?pageSize=100')).json().items as { id: string }[]).map((item) => item.id)
    expect(unfilteredIds).toContain(otherDept.id)
  })

  it('manager lọc ?departmentId= sang ban khác nhận danh sách rỗng, không lộ dữ liệu', async () => {
    const theirs = await createEventFixture({ departmentId: deptB })
    const mine = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })

    // Lọc ban khác phải gộp AND với phạm vi ban mình: AND(ban A theo phạm vi, ban B theo lọc) → rỗng,
    // tuyệt đối không trả dữ liệu Ban B (docs/02 §12 — không cho biết dữ liệu có tồn tại hay không).
    const response = await get('manager', `/admin/events?departmentId=${deptB}&pageSize=100`)
    expect(response.statusCode).toBe(200)
    expect(response.json().items).toHaveLength(0)

    // Lọc đúng ban mình vẫn hoạt động bình thường.
    const ownIds = ((await get('manager', `/admin/events?departmentId=${deptA}&pageSize=100`)).json().items as { id: string }[]).map(
      (item) => item.id,
    )
    expect(ownIds).toContain(mine.id)
    expect(ownIds).not.toContain(theirs.id)
  })

  it('manager chỉ thấy sự kiện các ban mình quản lý, lọc status hoạt động', async () => {
    const mine = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })
    await createEventFixture({ departmentId: deptB })

    const response = await get('manager', '/admin/events?status=DRAFT&pageSize=100')
    expect(response.statusCode).toBe(200)
    const body = response.json()
    const ids: string[] = body.items.map((item: { id: string }) => item.id)
    expect(ids).toContain(mine.id)
    for (const item of body.items as { departmentId: string; status: string }[]) {
      expect(item.departmentId).toBe(deptA)
      expect(item.status).toBe('DRAFT')
    }
  })

  it('lọc theo tên, loại, năm học; số trên các mục không phụ thuộc mục đang chọn', async () => {
    const dept = await db.department.create({ data: { name: `Ban lọc ${tag}`, code: `evt4-loc-${tag}` } })
    departmentIds.push(dept.id)
    const add = async (title: string, startAt: string, data: { eventType?: string; status?: 'DRAFT' } = {}) => {
      const { id } = await createEventFixture({ departmentId: dept.id })
      await db.event.update({ where: { id }, data: { title, startAt: new Date(startAt), endAt: new Date(new Date(startAt).getTime() + 3_600_000), ...data } })
      return id
    }
    // 0 giờ ngày 01/09 giờ Việt Nam là ranh giới hai năm học.
    const before = await add('Học Git', '2024-08-31T16:59:00Z')
    const after = await add('Học GIT nâng cao', '2024-08-31T17:00:00Z', { eventType: 'Training' })
    const draft = await add('Họp ban', '2024-10-01T10:00:00Z', { status: 'DRAFT' })

    const list = async (query: string) => {
      const response = await get('board', `/admin/events?departmentId=${dept.id}&${query}`)
      expect(response.statusCode).toBe(200)
      const body = response.json() as { items: { id: string }[]; viewCounts: Record<string, number> }
      return { ids: body.items.map((item) => item.id).sort(), viewCounts: body.viewCounts }
    }
    expect((await list('q=git')).ids).toEqual([before, after].sort())
    expect((await list('type=Training')).ids).toEqual([after])
    expect((await list('year=2023')).ids).toEqual([before])
    const drafts = await list('year=2024&view=draft')
    expect(drafts.ids).toEqual([draft])
    expect(drafts.viewCounts).toEqual({ upcoming: 0, draft: 1, done: 1, cancelled: 0, archived: 0 })

    // Ban khác: không thấy dòng nào, số đếm cũng không để lộ.
    const other = (await get('manager', `/admin/events?departmentId=${dept.id}`)).json()
    expect(other.items).toEqual([])
    expect(Object.values(other.viewCounts as Record<string, number>).every((count) => count === 0)).toBe(true)
    expect((await get('board', '/admin/events?year=abc')).statusCode).toBe(422)
  })

  it('chưa đăng nhập trả 401, thành viên thường trả 403', async () => {
    expect((await get(null, '/admin/events')).statusCode).toBe(401)
    expect((await get('member', '/admin/events')).statusCode).toBe(403)
  })
})

// ─── POST /admin/events ─────────────────────────────────────────────────────

describe('POST /admin/events', () => {
  it('manager tạo sự kiện: 201, DRAFT, ban quản lý tự gán là ban mình', async () => {
    const payload = validPayload({ title: 'Workshop Git nội bộ Ban A' })
    const response = await post('manager', '/admin/events', payload)
    expect(response.statusCode).toBe(201)
    const body = response.json()
    eventIds.push(body.id)
    expect(body).toEqual(
      expect.objectContaining({ status: 'DRAFT', departmentId: deptA, audience: 'DEPARTMENT', registeredCount: 0 }),
    )
    expect(body.slug).toMatch(/^workshop-git-noi-bo-ban-a/)

    const stored = await db.event.findUniqueOrThrow({ where: { id: body.id } })
    expect(stored.createdById).toBe(users.manager.id)
  })

  it('board tạo được sự kiện cho ban khác đang hoạt động, và không chọn ban thì departmentId null', async () => {
    const forDeptB = await post('board', '/admin/events', validPayload({ departmentId: deptB }))
    expect(forDeptB.statusCode).toBe(201)
    expect(forDeptB.json().departmentId).toBe(deptB)
    eventIds.push(forDeptB.json().id)

    const withoutDept = await post('board', '/admin/events', validPayload())
    expect(withoutDept.statusCode).toBe(201)
    expect(withoutDept.json().departmentId).toBeNull()
    eventIds.push(withoutDept.json().id)
  })

  it('manager tự chọn ban khác bị từ chối 403', async () => {
    const response = await post('manager', '/admin/events', validPayload({ departmentId: deptB }))
    expect(response.statusCode).toBe(403)
    expect(response.json().error).toBe('forbidden')
  })

  it('endAt không sau startAt trả 422 kèm issues chỉ vào endAt', async () => {
    const response = await post('manager', '/admin/events', validPayload({ endAt: inHours(47).toISOString() }))
    expect(response.statusCode).toBe(422)
    const body = response.json()
    expect(body.error).toBe('validation')
    expect(body.issues[0].path).toEqual(['endAt'])
  })

  it('registrationClosesAt sau endAt trả 422', async () => {
    const response = await post('manager', '/admin/events', validPayload({ registrationClosesAt: inHours(60).toISOString() }))
    expect(response.statusCode).toBe(422)
    expect(response.json().issues[0].path).toEqual(['registrationClosesAt'])
  })

  it('audience CLUB mà cho khách đăng ký trả 422', async () => {
    const response = await post('manager', '/admin/events', validPayload({ audience: 'CLUB', allowGuestRegistration: true }))
    expect(response.statusCode).toBe(422)
    expect(response.json().issues[0].path).toEqual(['allowGuestRegistration'])
  })

  it('thời gian không phải chuỗi ISO 8601 kèm múi giờ trả 422 (không coerce "5" thành mốc lịch sử)', async () => {
    const garbage = await post('manager', '/admin/events', validPayload({ startAt: '5' }))
    expect(garbage.statusCode).toBe(422)
    expect(garbage.json().issues[0].path).toEqual(['startAt'])

    // Thiếu múi giờ cũng bị từ chối (BR-14): không cho máy chủ tự đoán múi giờ.
    const naive = await post('manager', '/admin/events', validPayload({ endAt: '2026-11-05T08:00:00' }))
    expect(naive.statusCode).toBe(422)
    expect(naive.json().issues[0].path).toEqual(['endAt'])
  })

  it('ảnh bìa chỉ nhận tệp nội bộ /api/public/files/<id>: URL ngoài và javascript: trả 422', async () => {
    const external = await post('manager', '/admin/events', validPayload({ coverImageUrl: 'https://example.com/anh.png' }))
    expect(external.statusCode).toBe(422)
    const xss = await post('manager', '/admin/events', validPayload({ coverImageUrl: 'javascript:alert(1)' }))
    expect(xss.statusCode).toBe(422)

    const ok = await post('manager', '/admin/events', validPayload({ coverImageUrl: '/api/public/files/ckx8h2q9f4' }))
    expect(ok.statusCode).toBe(201)
    expect(ok.json().coverImageUrl).toBe('/api/public/files/ckx8h2q9f4')
    eventIds.push(ok.json().id)
  })

  it('capacity trên 1.000.000 trả 422', async () => {
    const response = await post('manager', '/admin/events', validPayload({ capacity: 1_000_001 }))
    expect(response.statusCode).toBe(422)
    expect(response.json().issues[0].path).toEqual(['capacity'])
  })

  it('tiêu đề sinh slug trùng trang tĩnh /events/registration-lookup được tự thêm hậu tố', async () => {
    const response = await post('manager', '/admin/events', validPayload({ title: 'Registration lookup' }))
    expect(response.statusCode).toBe(201)
    const slug = response.json().slug as string
    expect(slug).not.toBe('registration-lookup')
    expect(slug).toMatch(/^registration-lookup-/)
    eventIds.push(response.json().id)
  })

  it('board tạo cho ban đã lưu trữ trả 422 (ORG-06)', async () => {
    const response = await post('board', '/admin/events', validPayload({ departmentId: deptArchived }))
    expect(response.statusCode).toBe(422)
    expect(response.json().message).toContain('lưu trữ')
  })

  it('manager quản lý hai ban mà không chọn ban trả 422', async () => {
    const response = await post('managerBoth', '/admin/events', validPayload())
    expect(response.statusCode).toBe(422)
    expect(response.json().message).toContain('nhiều ban')
  })

  it('thành viên thường trả 403, khách chưa đăng nhập trả 401', async () => {
    expect((await post('member', '/admin/events', validPayload())).statusCode).toBe(403)
    expect((await post(null, '/admin/events', validPayload())).statusCode).toBe(401)
  })
})

// ─── GET /admin/events/:id ──────────────────────────────────────────────────

describe('GET /admin/events/:id', () => {
  it('manager xem chi tiết sự kiện ban mình, có registeredCount', async () => {
    const event = await createEventFixture({ departmentId: deptA, capacity: 40 })
    await createGuestRegistration(event.id, `khach-${randomUUID().slice(0, 6)}@test.local`)

    const response = await get('manager', `/admin/events/${event.id}`)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ id: event.id, registeredCount: 1, status: 'PUBLISHED' }))
  })

  it('manager mở sự kiện Ban B nhận 404, board vẫn xem được', async () => {
    const other = await createEventFixture({ departmentId: deptB })
    expect((await get('manager', `/admin/events/${other.id}`)).statusCode).toBe(404)
    expect((await get('board', `/admin/events/${other.id}`)).statusCode).toBe(200)
  })
})

// ─── PATCH /admin/events/:id ────────────────────────────────────────────────

describe('PATCH /admin/events/:id', () => {
  it('sửa tiêu đề sự kiện đang công bố: 200 và dữ liệu cập nhật', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const response = await patchReq('manager', `/admin/events/${event.id}`, { title: 'Tiêu đề mới E4' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ id: event.id, title: 'Tiêu đề mới E4' }))
    expect(response.json().slug).toBe(event.slug) // slug không đổi khi sửa
  })

  it('sức chứa nhỏ hơn số đã đăng ký trả 422', async () => {
    const event = await createEventFixture({ departmentId: deptA, capacity: 5 })
    await createGuestRegistration(event.id, `khach-a-${randomUUID().slice(0, 6)}@test.local`)
    await createGuestRegistration(event.id, `khach-b-${randomUUID().slice(0, 6)}@test.local`)

    const response = await patchReq('board', `/admin/events/${event.id}`, { capacity: 1 })
    expect(response.statusCode).toBe(422)
    expect(response.json().message).toContain('bạn giữ chỗ')
  })

  it('gửi kèm updatedAt cũ thì 409 và không ghi đè; đúng bản đang có thì lưu được', async () => {
    const event = (await post('manager', '/admin/events', validPayload())).json()
    eventIds.push(event.id)
    const saved = await patchReq('manager', `/admin/events/${event.id}`, { location: 'Phòng A', updatedAt: event.updatedAt })
    expect(saved.statusCode).toBe(200)
    const stale = await patchReq('manager', `/admin/events/${event.id}`, { location: 'Phòng B', updatedAt: event.updatedAt })
    expect(stale.statusCode).toBe(409)
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).location).toBe('Phòng A')
  })

  it('PATCH riêng startAt vẫn phải trước endAt đang có (kiểm trên dữ liệu gộp)', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const response = await patchReq('manager', `/admin/events/${event.id}`, { startAt: inHours(72).toISOString() })
    expect(response.statusCode).toBe(422)
    expect(response.json().issues[0].path).toEqual(['endAt'])
  })

  it('sự kiện đã hủy trả 409', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'CANCELLED' })
    const response = await patchReq('board', `/admin/events/${event.id}`, { title: 'Sửa sau khi hủy' })
    expect(response.statusCode).toBe(409)
  })

  it('manager sửa sự kiện Ban B nhận 404', async () => {
    const other = await createEventFixture({ departmentId: deptB })
    expect((await patchReq('manager', `/admin/events/${other.id}`, { title: 'X' })).statusCode).toBe(404)
  })

  it('leo thang quyền: công bố sự kiện nội bộ xong PATCH audience thành PUBLIC nhận 403, có audit FAILURE', async () => {
    // Kịch bản tấn công: manager công bố sự kiện DEPARTMENT (được phép), rồi PATCH đổi đối tượng
    // thành PUBLIC để công khai mà không qua BOARD (docs/02 §8.3).
    const event = await createEventFixture({ departmentId: deptA, status: 'DRAFT', audience: 'DEPARTMENT' })
    expect((await post('manager', `/admin/events/${event.id}/publish`)).statusCode).toBe(200)

    const response = await patchReq('manager', `/admin/events/${event.id}`, { audience: 'PUBLIC' })
    expect(response.statusCode).toBe(403)
    expect(response.json().error).toBe('forbidden')

    // Dữ liệu không đổi: vẫn nội bộ, vẫn đang công bố.
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } })
    expect(stored).toEqual(expect.objectContaining({ audience: 'DEPARTMENT', status: 'PUBLISHED' }))

    // Vụ bị chặn phải có dấu vết audit FAILURE (ngay cả khi không có dòng nào được sửa).
    const audits = await db.auditLog.findMany({
      where: { targetType: 'EVENT', targetId: event.id, action: 'event.publish', result: 'FAILURE' },
    })
    expect(audits).toHaveLength(1)
    expect(audits[0]?.reason).toContain('PUBLIC')
  })

  it('manager PATCH audience thành CLUB cũng nhận 403; sửa nội dung khác vẫn bình thường', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'PUBLISHED', audience: 'DEPARTMENT' })
    expect((await patchReq('manager', `/admin/events/${event.id}`, { audience: 'CLUB' })).statusCode).toBe(403)

    // PATCH không đụng audience thì không bị chặn: công bố CLUB/PUBLIC chỉ chặn ở bước publish (§8.3).
    const ok = await patchReq('manager', `/admin/events/${event.id}`, { title: 'Tiêu đề vẫn nội bộ' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toEqual(expect.objectContaining({ title: 'Tiêu đề vẫn nội bộ', audience: 'DEPARTMENT' }))
  })

  it('manager sửa sự kiện PUBLIC của ban mình mà form gửi lại đối tượng cũ không bị 403', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'PUBLISHED', audience: 'PUBLIC' })
    // Form quản trị gửi lại cả biểu mẫu: audience cũ 'PUBLIC' lẫn trong payload, không đổi đối tượng
    // thì không phải hành vi công bố — chỉ chặn khi đối tượng thay đổi thật.
    const response = await patchReq('manager', `/admin/events/${event.id}`, { title: 'Sửa sự kiện công khai của ban', audience: 'PUBLIC' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ id: event.id, title: 'Sửa sự kiện công khai của ban', audience: 'PUBLIC' }))
  })

  it('manager sửa sự kiện CLUB của ban mình mà form gửi lại audience cũ cũng không bị 403', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'PUBLISHED', audience: 'CLUB' })
    const response = await patchReq('manager', `/admin/events/${event.id}`, { title: 'Sửa sự kiện CLUB của ban', audience: 'CLUB' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ title: 'Sửa sự kiện CLUB của ban', audience: 'CLUB' }))
  })

  it('PATCH và hủy sự kiện với thành viên thường nhận 403', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    expect((await patchReq('member', `/admin/events/${event.id}`, { title: 'Thành viên tự sửa' })).statusCode).toBe(403)
    expect((await post('member', `/admin/events/${event.id}/cancel`, { reason: 'Thành viên tự hủy' })).statusCode).toBe(403)
  })

  it('manager hạ sự kiện PUBLIC về nội bộ: email báo hủy cho người còn đăng ký + audit', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'PUBLISHED', audience: 'PUBLIC' })
    const guestEmail = `khach-ha-${randomUUID().slice(0, 6)}@test.local`
    await createGuestRegistration(event.id, guestEmail)

    const response = await patchReq('manager', `/admin/events/${event.id}`, { audience: 'DEPARTMENT', allowGuestRegistration: false, location: 'Phòng 402' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ audience: 'DEPARTMENT', allowGuestRegistration: false }))

    // Sự kiện nội bộ biến mất khỏi trang công khai (docs/02 §12) nhưng đăng ký vẫn giữ nguyên.
    expect((await get(null, `/public/events/${event.slug}`)).statusCode).toBe(404)
    const registration = await db.eventRegistration.findFirstOrThrow({ where: { eventId: event.id } })
    expect(registration.status).toBe('REGISTERED')

    // NTF-01: khách còn đăng ký nhận thư báo hủy xếp hàng trong cùng transaction.
    const deliveries = await db.notificationDelivery.findMany({ where: { refType: 'EVENT', refId: event.id, type: 'EVENT_CANCELLED' } })
    expect(deliveries.map((row) => row.recipient)).toEqual([guestEmail])
    expect(deliveries.every((row) => row.status === 'PENDING')).toBe(true)
    // Đổi phòng trong cùng lần lưu thì khách vẫn chỉ nhận thư báo hủy.
    expect(await db.notificationDelivery.count({ where: { refId: registration.id } })).toBe(0)

    // Thu hồi công khai là hành động nhạy cảm: phải có audit SUCCESS kèm đối tượng trước/sau.
    const audits = await db.auditLog.findMany({
      where: { targetType: 'EVENT', targetId: event.id, action: 'event.unpublish', result: 'SUCCESS' },
    })
    expect(audits).toHaveLength(1)
    expect(audits[0]?.metadata).toEqual(expect.objectContaining({ audience: 'DEPARTMENT', previousAudience: 'PUBLIC', notified: 1 }))
  })

  it('manager bỏ trống ban quản lý bị chặn 403, sự kiện không rơi khỏi phạm vi', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const response = await patchReq('manager', `/admin/events/${event.id}`, { departmentId: null })
    expect(response.statusCode).toBe(403)
    expect(response.json().error).toBe('forbidden')

    // Dữ liệu không đổi: vẫn thuộc Ban A và manager vẫn mở được (không mất ngầm khỏi phạm vi).
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } })
    expect(stored.departmentId).toBe(deptA)
    expect((await get('manager', `/admin/events/${event.id}`)).statusCode).toBe(200)
  })

  it('board vẫn sửa được sự kiện toàn CLB khi form gửi lại departmentId rỗng', async () => {
    const event = await createEventFixture({ departmentId: null, status: 'PUBLISHED', audience: 'CLUB' })
    const response = await patchReq('board', `/admin/events/${event.id}`, { title: 'Sửa sự kiện toàn CLB', departmentId: null })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ title: 'Sửa sự kiện toàn CLB', departmentId: null }))
  })
})

// ─── POST /admin/events/:id/publish ─────────────────────────────────────────

describe('POST /admin/events/:id/publish', () => {
  it('manager công bố sự kiện nội bộ ban mình: 200 PUBLISHED', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'DRAFT', audience: 'DEPARTMENT' })
    const response = await post('manager', `/admin/events/${event.id}/publish`)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ id: event.id, status: 'PUBLISHED' }))
  })

  it('manager công bố sự kiện PUBLIC hoặc CLUB nhận 403', async () => {
    const publicEvent = await createEventFixture({ departmentId: deptA, status: 'DRAFT', audience: 'PUBLIC' })
    const clubEvent = await createEventFixture({ departmentId: deptA, status: 'DRAFT', audience: 'CLUB' })
    expect((await post('manager', `/admin/events/${publicEvent.id}/publish`)).statusCode).toBe(403)
    expect((await post('manager', `/admin/events/${clubEvent.id}/publish`)).statusCode).toBe(403)
  })

  it('board công bố sự kiện PUBLIC: 200', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'DRAFT', audience: 'PUBLIC' })
    const response = await post('board', `/admin/events/${event.id}/publish`)
    expect(response.statusCode).toBe(200)
    expect(response.json().status).toBe('PUBLISHED')
  })

  it('nháp vừa được sửa sau khi người duyệt mở thì 409 và vẫn là nháp; gửi đúng bản mới thì công bố được', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'DRAFT', audience: 'PUBLIC' })
    const url = `/admin/events/${event.id}`
    const { updatedAt } = (await get('board', url)).json()
    const edited = await patchReq('manager', url, { onlineUrl: 'https://meet.example.com/moi' })
    expect((await post('board', `${url}/publish`, { updatedAt })).statusCode).toBe(409)
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe('DRAFT')
    expect((await post('board', `${url}/publish`, { updatedAt: edited.json().updatedAt })).statusCode).toBe(200)
  })

  it('công bố khi không còn DRAFT trả 409', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'PUBLISHED' })
    const response = await post('manager', `/admin/events/${event.id}/publish`)
    expect(response.statusCode).toBe(409)
    // Bị chặn cũng phải có dấu vết audit FAILURE.
    const audits = await db.auditLog.findMany({ where: { targetType: 'EVENT', targetId: event.id, action: 'event.publish' } })
    expect(audits.some((row) => row.result === 'FAILURE')).toBe(true)
  })
})

// ─── POST /admin/events/:id/cancel ──────────────────────────────────────────

describe('POST /admin/events/:id/cancel', () => {
  it('hủy có lý do: cancelReason lưu, đăng ký giữ nguyên, email + audit SUCCESS', async () => {
    const event = await createEventFixture({ departmentId: deptA, capacity: 40 })
    const guestEmail = `khach-huy-${randomUUID().slice(0, 6)}@test.local`
    await createGuestRegistration(event.id, guestEmail)
    await db.eventRegistration.create({
      data: {
        eventId: event.id,
        userId: users.member.id,
        registrationCode: randomUUID().slice(0, 12).toUpperCase(),
      },
    })

    const response = await post('manager', `/admin/events/${event.id}/cancel`, { reason: 'Thiếu người tham dự' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(expect.objectContaining({ status: 'CANCELLED', cancelReason: 'Thiếu người tham dự', registeredCount: 2 }))

    // EVT-09: dữ liệu đăng ký vẫn còn REGISTERED.
    const registrations = await db.eventRegistration.findMany({ where: { eventId: event.id } })
    expect(registrations).toHaveLength(2)
    expect(registrations.every((row) => row.status === 'REGISTERED')).toBe(true)

    // NTF-01: một thư cho khách, một thư cho thành viên (email lấy từ User).
    const deliveries = await db.notificationDelivery.findMany({ where: { refType: 'EVENT', refId: event.id, type: 'EVENT_CANCELLED' } })
    expect(deliveries.map((row) => row.recipient).sort()).toEqual([guestEmail, `evt4-member-${tag}@test.local`].sort())
    expect(deliveries.every((row) => row.status === 'PENDING')).toBe(true)

    const audits = await db.auditLog.findMany({ where: { targetType: 'EVENT', targetId: event.id, action: 'event.cancel' } })
    expect(audits.filter((row) => row.result === 'SUCCESS')).toHaveLength(1)
  })

  it('hủy không có lý do trả 422', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const response = await post('manager', `/admin/events/${event.id}/cancel`, {})
    expect(response.statusCode).toBe(422)
  })

  it('DRAFT → CANCELLED bị chặn 409', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })
    const response = await post('manager', `/admin/events/${event.id}/cancel`, { reason: 'Hủy nháp' })
    expect(response.statusCode).toBe(409)
    const stored = await db.event.findUniqueOrThrow({ where: { id: event.id } })
    expect(stored.status).toBe('DRAFT')
  })

  it('hủy hai lần trả 409', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'CANCELLED' })
    const response = await post('manager', `/admin/events/${event.id}/cancel`, { reason: 'Hủy lần nữa' })
    expect(response.statusCode).toBe(409)
  })

  it('manager hủy sự kiện Ban B nhận 404', async () => {
    const other = await createEventFixture({ departmentId: deptB })
    expect((await post('manager', `/admin/events/${other.id}/cancel`, { reason: 'X' })).statusCode).toBe(404)
  })
})

// ─── POST /admin/events/:id/archive ─────────────────────────────────────────

describe('POST /admin/events/:id/archive', () => {
  it('lưu trữ từ ENDED và từ CANCELLED: 200 ARCHIVED', async () => {
    const ended = await createEventFixture({ departmentId: deptA, status: 'ENDED' })
    const endedResponse = await post('manager', `/admin/events/${ended.id}/archive`)
    expect(endedResponse.statusCode).toBe(200)
    expect(endedResponse.json().status).toBe('ARCHIVED')

    const cancelled = await createEventFixture({ departmentId: deptA, status: 'CANCELLED' })
    expect((await post('manager', `/admin/events/${cancelled.id}/archive`)).json().status).toBe('ARCHIVED')
  })

  it('PUBLISHED → ARCHIVED bị chặn 409 (lưu trữ chỉ từ CANCELLED/ENDED)', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'PUBLISHED' })
    const response = await post('manager', `/admin/events/${event.id}/archive`)
    expect(response.statusCode).toBe(409)
  })

  it('DRAFT → ARCHIVED và lưu trữ ARCHIVED lần nữa đều 409', async () => {
    const draft = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })
    expect((await post('manager', `/admin/events/${draft.id}/archive`)).statusCode).toBe(409)

    const archivedEvent = await createEventFixture({ departmentId: deptA, status: 'ENDED' })
    await post('manager', `/admin/events/${archivedEvent.id}/archive`)
    expect((await post('manager', `/admin/events/${archivedEvent.id}/archive`)).statusCode).toBe(409)
  })

  it('manager lưu trữ sự kiện Ban B nhận 404, thành viên thường nhận 403', async () => {
    const other = await createEventFixture({ departmentId: deptB, status: 'ENDED' })
    expect((await post('manager', `/admin/events/${other.id}/archive`)).statusCode).toBe(404)

    const own = await createEventFixture({ departmentId: deptA, status: 'ENDED' })
    expect((await post('member', `/admin/events/${own.id}/archive`)).statusCode).toBe(403)
  })
})

// ─── Bốn mục của danh sách ──────────────────────────────────────────────────

describe('GET /admin/events?view=', () => {
  it('xếp buổi vào đúng mục, buổi đang hoãn vẫn ở Sắp tới; kèm giấy còn thiếu và số bạn dự kiến', async () => {
    const dept = await db.department.create({ data: { name: `Ban mục ${tag}`, code: `evt4-muc-${tag}` } })
    departmentIds.push(dept.id)
    const make = (opts: Parameters<typeof createEventFixture>[0]) => createEventFixture({ departmentId: dept.id, ...opts })
    const next = await make({ audience: 'PUBLIC', capacity: 40 })
    const inside = await make({ audience: 'DEPARTMENT', startAt: inHours(60) })
    const postponed = await make({ startAt: inHours(-30) })
    await db.event.update({ where: { id: postponed.id }, data: { postponedAt: new Date() } })
    const passed = await make({ audience: 'PUBLIC', startAt: inHours(-20) })
    const ended = await make({ audience: 'PUBLIC', status: 'ENDED', startAt: inHours(-90) })
    await db.eventPaper.createMany({
      data: [
        { eventId: ended.id, kind: 'PLAN', status: 'APPROVED', statusDate: new Date() },
        { eventId: ended.id, kind: 'PROPOSAL', status: 'RETURNED', statusDate: new Date() },
      ],
    })
    const draft = await make({ status: 'DRAFT' })
    const cancelled = await make({ status: 'CANCELLED' })

    const view = async (name: string) => {
      const response = await get('board', `/admin/events?departmentId=${dept.id}&view=${name}`)
      expect(response.statusCode).toBe(200)
      return response.json() as { items: { id: string; missingPapers: string[]; expectedCount: number | null; onlineUrl?: string; description?: string }[]; viewCounts: Record<string, number> }
    }
    const ids = (page: Awaited<ReturnType<typeof view>>) => page.items.map((item) => item.id)
    const upcoming = await view('upcoming')
    expect(ids(upcoming)).toEqual([next.id, inside.id, postponed.id])
    expect(upcoming.viewCounts).toEqual({ upcoming: 3, draft: 1, done: 2, cancelled: 1, archived: 0 })
    expect(upcoming.items.map((item) => item.expectedCount)).toEqual([null, 0, 0])
    expect(upcoming.items[0]).not.toHaveProperty('description')
    expect(upcoming.items[0]).not.toHaveProperty('onlineUrl')

    const past = await view('done')
    expect(ids(past)).toEqual([passed.id, ended.id])
    expect(past.items[1]!.missingPapers).toEqual(['PROPOSAL', 'REPORT'])
    expect(ids(await view('draft'))).toEqual([draft.id])
    expect(ids(await view('cancelled'))).toEqual([cancelled.id])
    expect((await get('board', '/admin/events?view=khac')).statusCode).toBe(422)
  })

  it('tháng 8 vẫn thấy buổi tháng 9: Sắp tới và Nháp gồm mọi năm, mục đã qua lấy năm học này; chọn năm thì lọc đúng năm đó', async () => {
    const dept = await db.department.create({ data: { name: `Ban giao năm ${tag}`, code: `evt4-giao-${tag}` } })
    departmentIds.push(dept.id)
    const make = async (startAt: string, status: 'DRAFT' | 'PUBLISHED' | 'ENDED' | 'CANCELLED') =>
      (await createEventFixture({ departmentId: dept.id, startAt: new Date(startAt), status })).id
    const welcome = await make('2027-09-05T01:00:00Z', 'PUBLISHED')
    const nextDraft = await make('2027-09-20T01:00:00Z', 'DRAFT')
    const oldDraft = await make('2026-05-10T01:00:00Z', 'DRAFT')
    const thisYear = await make('2027-03-10T01:00:00Z', 'ENDED')
    const lastYear = await make('2026-03-10T01:00:00Z', 'ENDED')
    const lastCancelled = await make('2026-04-10T01:00:00Z', 'CANCELLED')

    // Chỉ giả đồng hồ, không giả bộ đếm giờ mà kết nối database cần.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-08-10T03:00:00Z') })
    try {
      const list = async (query: string) => {
        const response = await get('board', `/admin/events?departmentId=${dept.id}&${query}`)
        expect(response.statusCode).toBe(200)
        const body = response.json() as { items: { id: string }[]; viewCounts: Record<string, number> }
        return { ids: body.items.map((item) => item.id), viewCounts: body.viewCounts }
      }
      const upcoming = await list('view=upcoming')
      expect(upcoming.ids).toEqual([welcome])
      expect(upcoming.viewCounts).toEqual({ upcoming: 1, draft: 2, done: 1, cancelled: 0, archived: 0 })
      expect((await list('view=draft')).ids.sort()).toEqual([nextDraft, oldDraft].sort())
      expect((await list('view=done')).ids).toEqual([thisYear])

      // Buổi chờ duyệt đứng đầu mục Nháp, dù ngày xa hơn hay đã qua.
      await db.event.update({ where: { id: oldDraft }, data: { publishRequestedAt: new Date() } })
      expect((await list('view=draft')).ids).toEqual([oldDraft, nextDraft])

      const nextYear = await list('view=draft&year=2027')
      expect(nextYear.ids).toEqual([nextDraft])
      expect(nextYear.viewCounts).toEqual({ upcoming: 1, draft: 1, done: 0, cancelled: 0, archived: 0 })
      expect((await list('view=done&year=2025')).ids).toEqual([lastYear])
      expect((await list('view=cancelled&year=2025')).ids).toEqual([lastCancelled])
    } finally {
      vi.useRealTimers()
    }
  })

  it('buổi gắn kế hoạch năm thì xếp theo năm của kế hoạch, dù diễn ra sang tháng 10 năm sau', async () => {
    const dept = await db.department.create({ data: { name: `Ban kế hoạch ${tag}`, code: `evt4-kh-${tag}` } })
    departmentIds.push(dept.id)
    const event = await createEventFixture({ departmentId: dept.id, status: 'ENDED', startAt: new Date('2080-10-05T01:00:00Z') })
    await db.clubYear.create({ data: { startYear: 2079 } })
    const program = await db.yearProgram.create({ data: { year: 2079, title: 'Việc cuối năm', month: new Date('2080-10-01'), eventId: event.id } })
    try {
      const list = async (year: number) => ((await get('board', `/admin/events?departmentId=${dept.id}&view=done&year=${year}`)).json().items as { id: string }[]).map((item) => item.id)
      expect(await list(2079)).toEqual([event.id])
      expect(await list(2080)).toEqual([])
    } finally {
      await db.yearProgram.delete({ where: { id: program.id } })
      await db.clubYear.delete({ where: { startYear: 2079 } })
    }
  })
})

// ─── Thêm tùy chọn, cuộc thi ────────────────────────────────────────────────

describe('các trường thêm của buổi', () => {
  it('lưu đủ khi tạo và sửa; đơn vị đồng hành bỏ được; trường trạng thái gửi kèm bị bỏ qua', async () => {
    const response = await post('manager', '/admin/events', {
      ...validPayload(),
      arriveAt: inHours(47.5).toISOString(),
      agenda: ['Cài Git', 'Mở pull request'],
      speaker: 'Hồ Gia Long',
      bringNote: '',
      partner: { name: 'Quán cà phê Góc Sân', contribution: 'Mời nước' },
      questions: [{ id: 'q1', type: 'scale', label: 'Bạn quen Git tới đâu?' }],
      status: 'PUBLISHED',
      cancelledAt: inHours(1).toISOString(),
    })
    expect(response.statusCode).toBe(201)
    const body = response.json()
    eventIds.push(body.id)
    expect(body).toMatchObject({ status: 'DRAFT', cancelledAt: null, agenda: ['Cài Git', 'Mở pull request'], speaker: 'Hồ Gia Long', bringNote: null, surveyEnabled: true, guestCertificate: false })
    expect(body.partner).toMatchObject({ name: 'Quán cà phê Góc Sân' })
    expect(body.questions).toMatchObject([{ id: 'q1', type: 'scale' }])

    const patched = await patchReq('manager', `/admin/events/${body.id}`, { partner: null, guestCertificate: true })
    expect(patched.json()).toMatchObject({ partner: null, guestCertificate: true, speaker: 'Hồ Gia Long' })
  })

  it('người khác vừa lưu bản mới hơn thì 409, không ghi đè', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const url = `/admin/events/${event.id}`
    const { updatedAt } = (await get('manager', url)).json()
    expect((await patchReq('board', url, { speaker: 'Hồ Gia Long', updatedAt })).statusCode).toBe(200)
    expect((await patchReq('manager', url, { speaker: 'Người khác', updatedAt })).statusCode).toBe(409)
    // Không nói đang sửa bản nào thì không lưu.
    expect((await patchReq('manager', url, { speaker: 'Người khác', updatedAt: undefined })).statusCode).toBe(422)
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).speaker).toBe('Hồ Gia Long')
  })

  it('giờ có mặt sau giờ bắt đầu, sơ loại sau chung kết, link không phải http: 422 đúng ô', async () => {
    const wrong = async (extra: Record<string, unknown>) => {
      const response = await post('manager', '/admin/events', validPayload(extra))
      expect(response.statusCode).toBe(422)
      return response.json().issues[0].path[0]
    }
    expect(await wrong({ arriveAt: inHours(49).toISOString() })).toBe('arriveAt')
    expect(await wrong({ qualifierStartAt: inHours(20).toISOString() })).toBe('qualifierEndAt')
    expect(await wrong({ qualifierStartAt: inHours(47).toISOString(), qualifierEndAt: inHours(49).toISOString() })).toBe('qualifierEndAt')
    expect(await wrong({ groupUrl: 'javascript:alert(1)' })).toBe('groupUrl')
    expect(await wrong({ partner: { name: 'A', url: 'ftp://a' } })).toBe('partner')
  })

  it('thể lệ chỉ nhận tệp PDF thể lệ do chính mình tải lên', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const upload = (purpose: 'EVENT_RULES' | 'DOCUMENT', uploadedById: string) =>
      db.storedFile.create({
        data: { storageKey: `files/${randomUUID()}`, originalName: 'the-le.pdf', mimeType: 'application/pdf', size: 10, purpose, visibility: 'PUBLIC', scanStatus: 'CLEAN', uploadedById },
      })
    const mine = await upload('EVENT_RULES', users.manager.id)
    const others = [await upload('EVENT_RULES', users.managerB.id), await upload('DOCUMENT', users.manager.id)]
    try {
      for (const file of others) expect((await patchReq('manager', `/admin/events/${event.id}`, { rulesFileId: file.id })).statusCode).toBe(422)
      const ok = await patchReq('manager', `/admin/events/${event.id}`, { rulesFileId: mine.id })
      expect(ok.json().rulesFile).toEqual({ id: mine.id, originalName: 'the-le.pdf' })
    } finally {
      await db.event.update({ where: { id: event.id }, data: { rulesFileId: null } })
      await db.storedFile.deleteMany({ where: { id: { in: [mine, ...others].map((file) => file.id) } } })
    }
  })
})

// ─── Đổi giờ, báo cho khách ─────────────────────────────────────────────────

describe('đổi giờ hoặc địa điểm', () => {
  it('buổi khỏi giữ chỗ: lời báo bận không tính là giữ chỗ; đổi giờ thì cả ban thấy ở chuông, không gửi thư riêng cho bạn báo bận', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const [busy, coming] = await Promise.all(
      ['ban', 'di'].map((name) => db.user.create({ data: { username: `${name}-${tag}`, fullName: name, email: `${name}-${tag}@test.local`, passwordHash: 'x', departmentId: deptA } })),
    )
    userIds.push(busy!.id, coming!.id)
    await db.eventRegistration.create({ data: { eventId: event.id, userId: busy!.id, registrationCode: randomUUID(), busyReason: 'EXAM' } })
    const response = await patchReq('manager', `/admin/events/${event.id}`, { startAt: inHours(72).toISOString(), endAt: inHours(74).toISOString() })
    expect(response.json()).toMatchObject({ registeredCount: 0, noticeAt: expect.any(String) })
    expect(await db.memberNotice.count({ where: { refId: event.id, type: 'EVENT_TIME_CHANGED', userId: { in: [busy!.id, coming!.id] } } })).toBe(2)
    expect(await db.notificationDelivery.count({ where: { type: 'EVENT_RESCHEDULED', recipient: busy!.email! } })).toBe(0)
    // Sang ngày khác thì lời báo bận cho ngày cũ hết hiệu lực.
    expect(await db.eventRegistration.findFirstOrThrow({ where: { eventId: event.id } })).toMatchObject({ status: 'CANCELLED', busyReason: null })
  })

  it('buổi đã công bố: giữ giờ cũ, hết hoãn, kéo hạn nhận theo giờ mới và liệt kê khách chưa báo', async () => {
    const event = await createEventFixture({ departmentId: deptA, audience: 'PUBLIC' })
    await db.event.update({
      where: { id: event.id },
      data: { postponedAt: new Date(), postponeReason: 'Trùng lịch thi', registrationClosesAt: event.startAt, arriveAt: new Date(event.startAt.getTime() - HOUR_MS) },
    })
    const email = `doi-gio-${randomUUID().slice(0, 6)}@test.local`
    await createGuestRegistration(event.id, email)

    const startAt = inHours(24)
    const response = await patchReq('manager', `/admin/events/${event.id}`, { startAt: startAt.toISOString(), endAt: inHours(26).toISOString() })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      previousStartAt: event.startAt.toISOString(),
      postponedAt: null,
      postponeReason: null,
      registrationClosesAt: startAt.toISOString(),
      arriveAt: new Date(startAt.getTime() - HOUR_MS).toISOString(),
    })
    expect(await db.auditLog.count({ where: { targetId: event.id, action: 'event.reschedule', result: 'SUCCESS' } })).toBe(1)
    expect((await get('manager', `/admin/events/${event.id}`)).json().pendingNotices).toBe(1)

    const notices = (await get('manager', `/admin/events/${event.id}/notices`)).json()
    expect(notices.guests).toHaveLength(1)
    expect(notices.guests[0]).toMatchObject({ fullName: 'Khách test', email, notified: false })
    const guestId = notices.guests[0].id as string
    expect((await post('managerB', `/admin/events/${event.id}/notices/${guestId}`, { noticeAt: notices.noticeAt })).statusCode).toBe(404)
    const { noticeAt } = notices as { noticeAt: string }
    expect((await post('manager', `/admin/events/${event.id}/notices/khong-co`, { noticeAt })).statusCode).toBe(404)
    expect((await post('manager', `/admin/events/${event.id}/notices/${guestId}`)).statusCode).toBe(422)
    // Tin vừa nhắn là của lần đổi trước: không đánh dấu đã báo.
    expect((await post('manager', `/admin/events/${event.id}/notices/${guestId}`, { noticeAt: inHours(-1).toISOString() })).statusCode).toBe(409)
    expect((await get('manager', `/admin/events/${event.id}`)).json().pendingNotices).toBe(1)
    expect((await post('manager', `/admin/events/${event.id}/notices/${guestId}`, { noticeAt })).statusCode).toBe(200)
    expect((await get('manager', `/admin/events/${event.id}`)).json().pendingNotices).toBe(0)

    expect((await get('manager', `/admin/events/${event.id}`)).json().lastChange).toEqual({ startAt: true, endAt: true, place: false, link: false, qualifier: false })

    // Đổi phòng: báo lại từ đầu, giờ cũ không đổi.
    const room = await patchReq('manager', `/admin/events/${event.id}`, { location: 'Phòng 402' })
    expect(room.json().lastChange).toEqual({ startAt: false, endAt: false, place: true, link: false, qualifier: false })
    expect(room.json().previousStartAt).toBe(event.startAt.toISOString())
    expect((await get('manager', `/admin/events/${event.id}`)).json().pendingNotices).toBe(1)
  })

  it('mỗi bạn giữ chỗ nhận một thư nói đúng chuyện vừa đổi; sửa chữ thì không, đang hoãn thì thư cũ không gửi nữa', async () => {
    const event = await createEventFixture({ departmentId: deptA, audience: 'PUBLIC', startAt: new Date(`${vnDay(inHours(48))}T10:00:00+07:00`) })
    const url = `/admin/events/${event.id}`
    const email = `thu-doi-${randomUUID().slice(0, 6)}@test.local`
    await createGuestRegistration(event.id, email)
    await db.eventRegistration.create({ data: { eventId: event.id, userId: users.member.id, registrationCode: randomUUID().slice(0, 12).toUpperCase() } })
    const seats = await db.eventRegistration.findMany({ where: { eventId: event.id }, select: { id: true, guestEmail: true } })
    const mails = () => db.notificationDelivery.findMany({ where: { type: 'EVENT_RESCHEDULED', refId: { in: seats.map(({ id }) => id) } } })
    const guest = seats.find((seat) => seat.guestEmail === email)!.id
    const member = seats.find((seat) => seat.guestEmail === null)!.id

    await patchReq('manager', url, { description: 'Mô tả mới' })
    expect(await mails()).toHaveLength(0)

    const startAt = new Date(event.startAt.getTime() + HOUR_MS / 2)
    expect((await patchReq('manager', url, { startAt: startAt.toISOString() })).statusCode).toBe(200)
    expect((await mails()).map((row) => row.recipient).sort()).toEqual([email, `evt4-member-${tag}@test.local`].sort())
    const mail = await EMAIL_TEMPLATES.EVENT_RESCHEDULED(guest)
    expect(mail?.subject).toBe(`[APC] Đổi giờ: ${event.title} sang ${formatVnTime(startAt)}`)
    expect(mail?.text).toContain('Buổi này sẽ bắt đầu trễ hơn 30 phút')
    expect(mail?.text).toContain('/lookup')
    expect((await EMAIL_TEMPLATES.EVENT_RESCHEDULED(member))?.text).toContain(`/portal/events/${event.id}`)

    // Đổi tiếp khi thư trước chưa đi: không thêm thư, thư đang chờ kể gộp cả hai lần.
    await patchReq('manager', url, { location: 'Phòng 402' })
    expect(await mails()).toHaveLength(2)
    expect((await EMAIL_TEMPLATES.EVENT_RESCHEDULED(guest))?.text).toContain('trễ hơn 30 phút và chuyển sang Phòng 402')

    // Thư trước đã đi thì lần sau chỉ kể chuyện mới.
    const markSent = () => db.notificationDelivery.updateMany({ where: { refId: { in: [guest, member] } }, data: { status: 'SENT', lockedAt: new Date(Date.now() + 2_000) } })
    await markSent()
    await patchReq('manager', url, { onlineUrl: 'https://meet.example.com/moi' })
    expect(await mails()).toHaveLength(4)
    expect((await EMAIL_TEMPLATES.EVENT_RESCHEDULED(guest))?.subject).toBe(`[APC] Link họp mới: ${event.title}`)

    expect((await post('manager', `${url}/postpone`, {})).statusCode).toBe(200)
    expect(await EMAIL_TEMPLATES.EVENT_RESCHEDULED(guest)).toBeNull()
    // Còn hoãn mà chỉ đổi giờ kết thúc thì chưa có lịch mới để báo.
    await markSent()
    const later = await patchReq('manager', url, { endAt: new Date(event.endAt.getTime() + HOUR_MS).toISOString() })
    expect(later.json().postponedAt).not.toBeNull()
    expect(await mails()).toHaveLength(4)
  })

  it('cuộc thi chỉ đổi giờ sơ loại: thí sinh vẫn được báo giờ mới, chung kết giữ nguyên', async () => {
    const contest = await createEventFixture({ departmentId: deptA, audience: 'PUBLIC', startAt: inHours(240) })
    await db.event.update({ where: { id: contest.id }, data: { eventType: 'Cuộc thi', qualifierStartAt: inHours(120), qualifierEndAt: inHours(122), registrationClosesAt: inHours(100) } })
    const email = `so-loai-${randomUUID().slice(0, 6)}@test.local`
    await createGuestRegistration(contest.id, email)
    const qualifierStartAt = inHours(144)
    const response = await patchReq('manager', `/admin/events/${contest.id}`, { qualifierStartAt: qualifierStartAt.toISOString(), qualifierEndAt: inHours(146).toISOString() })
    expect(response.json()).toMatchObject({ previousStartAt: null, lastChange: { startAt: false, endAt: false, place: false, link: false, qualifier: true } })
    const [mail] = await db.notificationDelivery.findMany({ where: { type: 'EVENT_RESCHEDULED', recipient: email } })
    const text = (await EMAIL_TEMPLATES.EVENT_RESCHEDULED(mail!.refId))?.text
    expect(text).toContain(`Vòng sơ loại diễn ra ${formatVnTime(qualifierStartAt)}`)
    expect(text).toContain('chung kết')
  })

  it('hạn nhận riêng dời theo số ngày: hoãn quá hạn rồi đặt ngày mới thì khách giữ chỗ và hủy được', async () => {
    const event = await createEventFixture({ departmentId: deptA, audience: 'PUBLIC', startAt: inHours(24) })
    const closesAt = inHours(-24)
    await db.event.update({ where: { id: event.id }, data: { allowGuestRegistration: true, postponedAt: new Date(), registrationClosesAt: closesAt } })
    const move = 20 * 24 * HOUR_MS
    const response = await patchReq('manager', `/admin/events/${event.id}`, {
      startAt: new Date(event.startAt.getTime() + move).toISOString(),
      endAt: new Date(event.endAt.getTime() + move).toISOString(),
    })
    expect(response.json()).toMatchObject({ postponedAt: null, registrationClosesAt: new Date(closesAt.getTime() + move).toISOString() })

    const email = `dat-lai-${randomUUID().slice(0, 6)}@test.local`
    const seat = await post(null, `/public/events/${event.slug}/registrations`, { fullName: 'Khách mới', email, studentId: 'S1234', consent: true })
    expect(seat.statusCode).toBe(201)
    expect((await post(null, '/public/event-registrations/cancel', { email, code: seat.json().registrationCode })).statusCode).toBe(200)
  })

  it('dời sớm hơn thì hạn nhận không vượt giờ bắt đầu; dời chung kết không kéo sơ loại, trừ khi cả cuộc thi đang hoãn', async () => {
    const event = await createEventFixture({ departmentId: deptA, startAt: inHours(96) })
    await db.event.update({ where: { id: event.id }, data: { registrationClosesAt: inHours(72) } })
    const sooner = inHours(48).toISOString()
    expect((await patchReq('manager', `/admin/events/${event.id}`, { startAt: sooner })).json().registrationClosesAt).toBe(sooner)

    const contest = await createEventFixture({ departmentId: deptA, startAt: inHours(240) })
    const qualifier = { qualifierStartAt: inHours(120), qualifierEndAt: inHours(122), registrationClosesAt: inHours(120) }
    await db.event.update({ where: { id: contest.id }, data: { eventType: 'Cuộc thi', ...qualifier } })
    const later = (by: number) => ({ startAt: inHours(240 + by).toISOString(), endAt: inHours(242 + by).toISOString() })
    const kept = (await patchReq('manager', `/admin/events/${contest.id}`, later(48))).json()
    expect(kept.qualifierStartAt).toBe((await db.event.findUniqueOrThrow({ where: { id: contest.id } })).qualifierStartAt!.toISOString())
    expect(kept.qualifierStartAt).toBe(qualifier.qualifierStartAt.toISOString())
    expect(kept.registrationClosesAt).toBe(qualifier.registrationClosesAt.toISOString())

    expect((await post('manager', `/admin/events/${contest.id}/postpone`, {})).statusCode).toBe(200)
    const moved = (await patchReq('manager', `/admin/events/${contest.id}`, later(48 + 240))).json()
    expect(moved.qualifierStartAt).toBe(new Date(qualifier.qualifierStartAt.getTime() + 240 * HOUR_MS).toISOString())
    expect(moved.registrationClosesAt).toBe(moved.qualifierStartAt)
  })

  it('buổi đang hoãn: đổi phòng hoặc giữ lịch cũ là hết hoãn; chỉ sửa chữ thì vẫn hoãn', async () => {
    for (const [body, postponed] of [
      [{ location: 'Phòng 503' }, false],
      [{ reopen: true }, false],
      [{ description: 'Mô tả mới', startAt: undefined }, true],
    ] as const) {
      const event = await createEventFixture({ departmentId: deptA })
      await db.event.update({ where: { id: event.id }, data: { postponedAt: new Date(), postponeReason: 'Trùng phòng' } })
      const response = await patchReq('manager', `/admin/events/${event.id}`, { ...body, startAt: event.startAt.toISOString() })
      expect(response.statusCode).toBe(200)
      expect(response.json().postponedAt === null).toBe(!postponed)
      expect(response.json().noticeAt === null).toBe(postponed)
      expect(response.json().previousStartAt).toBeNull()
    }
  })

  it('đổi về giờ đã qua, hoặc mở lại lịch cũ đã qua: 422 ở ô kết thúc và không đổi gì', async () => {
    const live = await createEventFixture({ departmentId: deptA })
    const past = await patchReq('manager', `/admin/events/${live.id}`, { startAt: inHours(-5).toISOString(), endAt: inHours(-3).toISOString() })
    expect(past.statusCode).toBe(422)
    expect(past.json().issues).toMatchObject([{ path: ['endAt'] }])
    expect((await db.event.findUniqueOrThrow({ where: { id: live.id } })).startAt).toEqual(live.startAt)

    const waiting = await createEventFixture({ departmentId: deptA, startAt: inHours(-10) })
    await db.event.update({ where: { id: waiting.id }, data: { postponedAt: new Date() } })
    expect((await patchReq('manager', `/admin/events/${waiting.id}`, { reopen: true })).statusCode).toBe(422)
    // Chỉ đổi phòng khi ngày cũ đã qua: lưu được, vẫn chờ ngày mới.
    expect((await patchReq('manager', `/admin/events/${waiting.id}`, { location: 'Phòng 503' })).json().postponedAt).toEqual(expect.any(String))
  })

  it('bản nháp hoặc chỉ sửa chữ thì không có gì phải báo; ban khác xem danh sách báo nhận 404', async () => {
    const draft = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })
    await patchReq('manager', `/admin/events/${draft.id}`, { location: 'Phòng 1' })
    const live = await createEventFixture({ departmentId: deptA })
    await patchReq('manager', `/admin/events/${live.id}`, { description: 'Mô tả mới' })
    for (const { id } of [draft, live]) {
      const notices = await get('manager', `/admin/events/${id}/notices`)
      expect(notices.json()).toEqual({ noticeAt: null, memberCount: 0, guests: [] })
    }
    expect((await post('manager', `/admin/events/${live.id}/notices/x`, { noticeAt: new Date().toISOString() })).statusCode).toBe(409)
    expect((await get('managerB', `/admin/events/${live.id}/notices`)).statusCode).toBe(404)
  })
})

// ─── Gửi duyệt, hoãn, lấy lại, lặp lại ──────────────────────────────────────

describe('POST /admin/events/:id/request-publish', () => {
  it('quản lý ban gửi duyệt buổi công khai: vẫn là nháp, gửi lại giữ nguyên lần đầu; công bố xong thì hết chờ', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'DRAFT', audience: 'PUBLIC' })
    const first = (await post('manager', `/admin/events/${event.id}/request-publish`)).json()
    expect(first.status).toBe('DRAFT')
    expect(first.publishRequestedAt).toEqual(expect.any(String))
    expect((await post('manager', `/admin/events/${event.id}/request-publish`)).json().publishRequestedAt).toBe(first.publishRequestedAt)
    expect((await post('board', `/admin/events/${event.id}/publish`)).json().publishRequestedAt).toBeNull()
    expect((await post('manager', `/admin/events/${event.id}/request-publish`)).statusCode).toBe(409)
  })

  it('buổi trong ban không cần gửi (409); ban khác 404', async () => {
    const event = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })
    expect((await post('manager', `/admin/events/${event.id}/request-publish`)).statusCode).toBe(409)
    expect((await post('managerB', `/admin/events/${event.id}/request-publish`)).statusCode).toBe(404)
  })
})

describe('POST /admin/events/:id/postpone', () => {
  it('hoãn: vẫn là đã công bố, giữ chỗ cũ, không nhận chỗ mới', async () => {
    const event = await createEventFixture({ departmentId: deptA, audience: 'PUBLIC' })
    await db.event.update({ where: { id: event.id }, data: { allowGuestRegistration: true } })
    await createGuestRegistration(event.id, `hoan-${randomUUID().slice(0, 6)}@test.local`)
    const response = await post('manager', `/admin/events/${event.id}/postpone`, { reason: 'Phòng trùng lịch thi' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'PUBLISHED', postponeReason: 'Phòng trùng lịch thi', registeredCount: 1, postponedAt: expect.any(String) })

    const guest = await post(null, `/public/events/${event.slug}/registrations`, { fullName: 'Khách mới', email: 'moi@test.local', studentId: 'S1234', consent: true })
    expect(guest.statusCode).toBe(409)
    expect(guest.json().message).toContain('tạm hoãn')
    expect((await post('manager', `/admin/events/${event.id}/postpone`, {})).statusCode).toBe(409)
  })

  it('bản nháp 409 và không đổi; buổi đã qua 409; ban khác 404; thành viên 403', async () => {
    const draft = await createEventFixture({ departmentId: deptA, status: 'DRAFT' })
    expect((await post('manager', `/admin/events/${draft.id}/postpone`, {})).statusCode).toBe(409)
    expect((await db.event.findUniqueOrThrow({ where: { id: draft.id } })).postponedAt).toBeNull()
    const past = await createEventFixture({ departmentId: deptA, startAt: inHours(-10) })
    expect((await post('manager', `/admin/events/${past.id}/postpone`, {})).statusCode).toBe(409)
    expect((await post('managerB', `/admin/events/${draft.id}/postpone`, {})).statusCode).toBe(404)
    expect((await post('member', `/admin/events/${draft.id}/postpone`, {})).statusCode).toBe(403)
  })
})

describe('POST /admin/events/:id/restore', () => {
  it('buổi vừa hủy về bản nháp, giữ chỗ, không gửi thêm thư nào', async () => {
    const event = await createEventFixture({ departmentId: deptA, capacity: 40 })
    await createGuestRegistration(event.id, `lay-lai-${randomUUID().slice(0, 6)}@test.local`)
    expect((await post('manager', `/admin/events/${event.id}/cancel`, { reason: 'Người đứng lớp bận' })).json().cancelledAt).toEqual(expect.any(String))
    const mails = await db.notificationDelivery.count({ where: { refId: event.id } })

    const response = await post('manager', `/admin/events/${event.id}/restore`)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'DRAFT', cancelReason: null, cancelledAt: null, registeredCount: 1 })
    // Không xếp thêm thư nào, và thư báo hủy còn chờ thì dừng.
    expect(await db.notificationDelivery.count({ where: { refId: event.id } })).toBe(mails)
    expect(await db.notificationDelivery.count({ where: { refId: event.id, status: { in: ['PENDING', 'RETRY'] } } })).toBe(0)
    expect(await db.auditLog.count({ where: { targetId: event.id, action: 'event.restore', result: 'SUCCESS' } })).toBe(1)
    expect((await post('manager', `/admin/events/${event.id}/restore`)).statusCode).toBe(409)
  })

  it('quá 30 ngày 409; buổi công khai chỉ Ban Chủ nhiệm; ban khác 404', async () => {
    const old = await createEventFixture({ departmentId: deptA, status: 'CANCELLED' })
    await db.event.update({ where: { id: old.id }, data: { cancelledAt: inHours(-31 * 24) } })
    expect((await post('manager', `/admin/events/${old.id}/restore`)).statusCode).toBe(409)
    expect((await db.event.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('CANCELLED')

    const open = await createEventFixture({ departmentId: deptA, status: 'CANCELLED', audience: 'PUBLIC' })
    await db.event.update({ where: { id: open.id }, data: { cancelledAt: inHours(-29 * 24) } })
    expect((await post('manager', `/admin/events/${open.id}/restore`)).statusCode).toBe(403)
    expect((await post('managerB', `/admin/events/${open.id}/restore`)).statusCode).toBe(404)
    expect((await post('board', `/admin/events/${open.id}/restore`)).statusCode).toBe(200)
  })
})

describe('POST /admin/events/:id/repeat', () => {
  const day = (days: number) => new Date(Date.now() + 7 * HOUR_MS + days * 24 * HOUR_MS).toISOString().slice(0, 10)

  it('mỗi ngày một bản nháp cùng giờ, chép ban tổ chức; gửi lại hay gửi song song không tạo trùng ngày', async () => {
    const event = await createEventFixture({ departmentId: deptA, audience: 'PUBLIC', capacity: 40 })
    await db.event.update({ where: { id: event.id }, data: { partner: { name: 'Góc Sân' }, noticeAt: new Date() } })
    await db.eventOrganizer.create({ data: { eventId: event.id, userId: users.member.id, label: 'Đứng lớp', isLead: true } })
    const body = { dates: [day(16), day(9), day(9)], seriesName: `Chuỗi ${tag}` }
    const responses = await Promise.all([1, 2].map(() => post('manager', `/admin/events/${event.id}/repeat`, body)))
    const results = responses.map((response) => response.json() as { created: { id: string; startAt: string }[]; skipped: string[] })
    eventIds.push(...results.flatMap((result) => result.created.map((item) => item.id)))
    expect(responses.map((response) => response.statusCode)).toEqual([201, 201])
    expect(results.map((result) => result.created.length).sort()).toEqual([0, 2])

    const copies = await db.event.findMany({ where: { seriesName: body.seriesName, id: { not: event.id } }, orderBy: { startAt: 'asc' }, include: { organizers: true } })
    expect(copies).toHaveLength(2)
    for (const [index, copy] of copies.entries()) {
      expect(copy).toMatchObject({ status: 'DRAFT', title: event.title, capacity: 40, noticeAt: null, partner: { name: 'Góc Sân' } })
      expect(copy.startAt.toISOString().slice(11)).toBe(event.startAt.toISOString().slice(11))
      expect(new Date(copy.startAt.getTime() + 7 * HOUR_MS).toISOString().slice(0, 10)).toBe(day([9, 16][index]!))
      expect(copy.organizers).toMatchObject([{ userId: users.member.id, label: 'Đứng lớp', isLead: true }])
    }
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).seriesName).toBe(body.seriesName)
  })

  it('lặp cuộc thi thì sơ loại, giờ mở và hạn nhận dời theo cùng số ngày', async () => {
    const event = await createEventFixture({ departmentId: deptA, startAt: inHours(120) })
    const dates = { registrationOpensAt: inHours(24), registrationClosesAt: inHours(72), qualifierStartAt: inHours(72), qualifierEndAt: inHours(74) }
    await db.event.update({ where: { id: event.id }, data: { eventType: 'Cuộc thi', ...dates } })
    const response = await post('manager', `/admin/events/${event.id}/repeat`, { dates: [day(40)], seriesName: `Thi ${tag}` })
    const [copy] = response.json().created as { id: string; startAt: string }[]
    eventIds.push(copy!.id)
    const by = new Date(copy!.startAt).getTime() - event.startAt.getTime()
    const expected = Object.fromEntries(Object.entries(dates).map(([field, value]) => [field, new Date(value.getTime() + by)]))
    expect(await db.event.findUniqueOrThrow({ where: { id: copy!.id } })).toMatchObject({ status: 'DRAFT', ...expected })
  })

  it('ngày đã qua, quá 30 ngày hoặc thiếu tên chuỗi 422; ban khác 404', async () => {
    const event = await createEventFixture({ departmentId: deptA })
    const url = `/admin/events/${event.id}/repeat`
    expect((await post('manager', url, { dates: [day(-1)], seriesName: 'A' })).statusCode).toBe(422)
    expect((await post('manager', url, { dates: Array.from({ length: 31 }, (_, index) => day(index + 1)), seriesName: 'A' })).statusCode).toBe(422)
    expect((await post('manager', url, { dates: [day(9)], seriesName: ' ' })).statusCode).toBe(422)
    expect((await post('managerB', url, { dates: [day(9)], seriesName: 'A' })).statusCode).toBe(404)
  })
})
