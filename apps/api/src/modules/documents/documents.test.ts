import { randomUUID } from 'node:crypto'

import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'

const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)
const storageContext = createMemoryStorage()
const app: FastifyInstance = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage: storageContext.storage })
const userIds: string[] = []
const documentIds: string[] = []
const fileIds: string[] = []
const departmentIds: string[] = []
const users = {} as Record<'board' | 'managerA' | 'managerB' | 'memberA' | 'memberB' | 'tech', AuthUser>

app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as keyof typeof users | undefined
  request.user = key ? users[key] ?? null : null
})

function call(method: 'GET' | 'POST' | 'PATCH', url: string, user: keyof typeof users | null, body?: unknown) {
  return app.inject({
    method,
    url,
    ...(body === undefined ? {} : { payload: body as Record<string, unknown> }),
    headers: { ...(method === 'GET' ? {} : { origin: ORIGIN }), ...(user ? { 'x-test-user': user } : {}) },
  })
}

async function makeFile(uploadedById: string, key: string) {
  const storageKey = `tests/${tag}/${key}`
  storageContext.objects.set(storageKey, Buffer.from(key))
  const file = await db.storedFile.create({
    data: {
      storageKey,
      originalName: `${key}.pdf`,
      mimeType: 'application/pdf',
      size: Buffer.byteLength(key),
      purpose: 'DOCUMENT',
      visibility: 'INTERNAL',
      scanStatus: 'CLEAN',
      uploadedById,
    },
  })
  fileIds.push(file.id)
  return file
}

beforeAll(async () => {
  await app.ready()
  const departmentA = await db.department.create({ data: { name: `Documents A ${tag}`, code: `doc-a-${tag}` } })
  const departmentB = await db.department.create({ data: { name: `Documents B ${tag}`, code: `doc-b-${tag}` } })
  departmentIds.push(departmentA.id, departmentB.id)
  for (const key of ['board', 'managerA', 'managerB', 'memberA', 'memberB', 'tech'] as const) {
    const departmentId = key.endsWith('A') ? departmentA.id : key.endsWith('B') ? departmentB.id : null
    const dbUser = await db.user.create({
      data: {
        username: `documents-${key}-${tag}`,
        email: `documents-${key}-${tag}@test.local`,
        passwordHash: 'not-used',
        fullName: `Documents ${key}`,
        status: 'ACTIVE',
        mustChangePassword: false,
        departmentId,
      },
    })
    userIds.push(dbUser.id)
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId }]
    if (key === 'board') roles.push({ role: 'BOARD', departmentId: null })
    if (key === 'tech') roles.push({ role: 'TECH_ADMIN', departmentId: null })
    if (key === 'managerA') roles.push({ role: 'DEPARTMENT_MANAGER', departmentId: departmentA.id })
    if (key === 'managerB') roles.push({ role: 'DEPARTMENT_MANAGER', departmentId: departmentB.id })
    users[key] = { id: dbUser.id, departmentId, roles }
  }
})

afterAll(async () => {
  await app.close()
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: [...documentIds, '/admin/documents', '/portal/documents'] } }] } })
  await db.documentVersion.deleteMany({ where: { documentId: { in: documentIds } } })
  await db.document.deleteMany({ where: { id: { in: documentIds } } })
  await db.storedFile.deleteMany({ where: { id: { in: fileIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
})

describe('D4 document library', () => {
  it('checks department access at download time and hides TECH_ADMIN content', async () => {
    const file = await makeFile(users.managerA.id, 'initial')
    const created = await call('POST', '/admin/documents', 'managerA', {
      title: 'Quy trình Ban A', category: 'Quy trình', departmentId: users.managerA.roles.find((role) => role.role === 'DEPARTMENT_MANAGER')?.departmentId,
      scope: 'DEPARTMENT', allowedRoles: [], storedFileId: file.id, reason: 'Tạo tài liệu thử nghiệm',
    })
    expect(created.statusCode).toBe(201)
    const document = created.json<{ id: string; currentVersion: { id: string }; updatedAt: string }>()
    documentIds.push(document.id)

    expect((await call('GET', `/portal/documents/${document.id}`, 'memberA')).statusCode).toBe(200)
    expect((await call('GET', `/portal/documents/${document.id}`, 'memberB')).statusCode).toBe(404)
    expect((await call('GET', `/portal/documents/${document.id}/versions/${document.currentVersion.id}/download`, 'memberB')).statusCode).toBe(404)
    expect((await call('GET', '/admin/documents', 'tech')).statusCode).toBe(404)
    expect((await call('GET', `/admin/documents/${document.id}`, 'tech')).statusCode).toBe(404)
    expect((await call('GET', '/portal/documents', 'tech')).statusCode).toBe(404)
    // Vừa giữ quyền kỹ thuật vừa ở Ban Chủ nhiệm thì đọc như Ban Chủ nhiệm (RP-19).
    users.tech.roles.push({ role: 'BOARD', departmentId: null })
    expect((await call('GET', `/admin/documents/${document.id}`, 'tech')).statusCode).toBe(200)
    expect((await call('GET', `/portal/documents/${document.id}`, 'tech')).statusCode).toBe(200)
    users.tech.roles.pop()

    expect((await call('PATCH', `/admin/documents/${document.id}`, 'managerA', {
      title: 'Tài liệu CLB', category: 'Quy trình', departmentId: null, scope: 'CLUB', allowedRoles: [],
      reason: 'Thử mở rộng quyền', updatedAt: document.updatedAt,
    })).statusCode).toBe(403)

    const updated = await call('PATCH', `/admin/documents/${document.id}`, 'board', {
      title: 'Tài liệu giới hạn vai trò', category: 'Quy trình', departmentId: users.managerA.roles.find((role) => role.role === 'DEPARTMENT_MANAGER')?.departmentId,
      scope: 'DEPARTMENT', allowedRoles: ['BOARD'], reason: 'Giới hạn quyền xem', updatedAt: (await db.document.findUniqueOrThrow({ where: { id: document.id } })).updatedAt.toISOString(),
    })
    expect(updated.statusCode).toBe(200)
    expect((await call('GET', `/portal/documents/${document.id}`, 'memberA')).statusCode).toBe(404)
    expect((await call('GET', `/portal/documents/${document.id}/versions/${document.currentVersion.id}/download`, 'memberA')).statusCode).toBe(404)
  })

  it('retains old files, restores by appending a version, and archives access', async () => {
    const first = await makeFile(users.managerA.id, 'first')
    const created = await call('POST', '/admin/documents', 'managerA', {
      title: 'Tài liệu phiên bản', category: 'Biểu mẫu', departmentId: users.managerA.roles.find((role) => role.role === 'DEPARTMENT_MANAGER')?.departmentId,
      scope: 'DEPARTMENT', allowedRoles: [], storedFileId: first.id, reason: 'Tạo tài liệu thử nghiệm',
    })
    const document = created.json<{ id: string; currentVersion: { id: string }; updatedAt: string }>()
    documentIds.push(document.id)
    const second = await makeFile(users.managerA.id, 'second')

    expect((await call('POST', `/admin/documents/${document.id}/versions`, 'managerA', {
      storedFileId: second.id, reason: 'Cập nhật bản mới', updatedAt: document.updatedAt,
    })).statusCode).toBe(200)
    let current = await db.document.findUniqueOrThrow({ where: { id: document.id }, include: { versions: { orderBy: { versionNumber: 'desc' } } } })
    expect(current.versions).toHaveLength(2)
    expect((await call('GET', `/portal/documents/${document.id}/versions/${current.versions[0]?.id}/download`, 'memberA')).statusCode).toBe(200)
    // Bản đã bị thay: chỉ người quản lý tài liệu còn tải được (docs/02 mục 8.5).
    const oldFile = `/portal/documents/${document.id}/versions/${document.currentVersion.id}/download`
    expect((await call('GET', oldFile, 'memberA')).statusCode).toBe(404)
    expect((await call('GET', oldFile, 'managerA')).statusCode).toBe(200)
    expect((await call('GET', oldFile, 'board')).statusCode).toBe(200)
    // Bản mới còn chờ quét thì bản sạch gần nhất vẫn tải được.
    await db.storedFile.update({ where: { id: second.id }, data: { scanStatus: 'PENDING' } })
    expect((await call('GET', oldFile, 'memberA')).statusCode).toBe(200)
    await db.storedFile.update({ where: { id: second.id }, data: { scanStatus: 'CLEAN' } })

    const restored = await call('POST', `/admin/documents/${document.id}/versions/${document.currentVersion.id}/restore`, 'managerA', {
      reason: 'Khôi phục bản cũ', updatedAt: current.updatedAt.toISOString(),
    })
    expect(restored.statusCode).toBe(200)
    current = await db.document.findUniqueOrThrow({ where: { id: document.id }, include: { versions: { orderBy: { versionNumber: 'desc' } } } })
    expect(current.versions).toHaveLength(3)
    expect(current.versions[0]?.storedFileId).toBe(first.id)
    expect((await call('GET', `/portal/documents/${document.id}/versions/${current.versions[0]?.id}/download`, 'memberA')).statusCode).toBe(200)

    const archived = await call('POST', `/admin/documents/${document.id}/archive`, 'managerA', {
      reason: 'Tài liệu không còn dùng', updatedAt: current.updatedAt.toISOString(),
    })
    expect(archived.statusCode).toBe(200)
    expect((await call('GET', `/portal/documents/${document.id}`, 'memberA')).statusCode).toBe(404)
    const portalList = await call('GET', '/portal/documents?page=1&pageSize=100', 'memberA')
    expect(portalList.json<{ items: { id: string }[] }>().items.some((item) => item.id === document.id)).toBe(false)
    expect((await call('GET', `/portal/documents/${document.id}/versions/${current.versions[0]?.id}/download`, 'memberA')).statusCode).toBe(404)
    const restoredDocument = await call('POST', `/admin/documents/${document.id}/restore`, 'managerA', {
      reason: 'Tài liệu cần sử dụng lại', updatedAt: archived.json<{ updatedAt: string }>().updatedAt,
    })
    expect(restoredDocument.statusCode).toBe(200)
    expect((await call('GET', `/portal/documents/${document.id}`, 'memberA')).statusCode).toBe(200)
  })

  it('không tải được tệp của ban khác bằng cách ghép mã bản tệp vào tài liệu mình xem được', async () => {
    const make = async (key: 'managerA' | 'managerB') => {
      const file = await makeFile(users[key].id, `ghep-${key}`)
      const created = (await call('POST', '/admin/documents', key, {
        title: `Ghép ${key}`, category: 'Quy trình', departmentId: users[key].departmentId, scope: 'DEPARTMENT', storedFileId: file.id,
      })).json<{ id: string; currentVersion: { id: string }; updatedAt: string }>()
      documentIds.push(created.id)
      return created
    }
    const [mine, theirs] = [await make('managerA'), await make('managerB')]
    for (const user of ['memberA', 'managerA'] as const) {
      expect((await call('GET', `/portal/documents/${mine.id}/versions/${theirs.currentVersion.id}/download`, user)).statusCode).toBe(404)
    }
    const swapped = await call('POST', `/admin/documents/${mine.id}/versions/${theirs.currentVersion.id}/restore`, 'managerA', { updatedAt: mine.updatedAt })
    expect(swapped.statusCode).toBe(404)
  })

  it('hides another department from managers and audits incident metadata access', async () => {
    const file = await makeFile(users.managerB.id, 'metadata')
    const created = await call('POST', '/admin/documents', 'managerB', {
      title: 'Metadata Ban B', category: 'Tài liệu', departmentId: users.managerB.roles.find((role) => role.role === 'DEPARTMENT_MANAGER')?.departmentId,
      scope: 'DEPARTMENT', allowedRoles: [], storedFileId: file.id, reason: 'Tạo tài liệu thử nghiệm',
    })
    const document = created.json<{ id: string; currentVersion: { id: string } }>()
    documentIds.push(document.id)
    expect((await call('GET', `/admin/documents/${document.id}`, 'managerA')).statusCode).toBe(404)
    const outsiderEdit = await call('PATCH', `/admin/documents/${document.id}`, 'managerA', {
      title: 'Không có quyền', category: 'Tài liệu', departmentId: users.managerB.roles.find((role) => role.role === 'DEPARTMENT_MANAGER')?.departmentId,
      scope: 'DEPARTMENT', allowedRoles: [], reason: 'Thử sửa ngoài ban', updatedAt: (await db.document.findUniqueOrThrow({ where: { id: document.id } })).updatedAt.toISOString(),
    })
    expect(outsiderEdit.statusCode).toBe(404)
    expect((await call('POST', `/admin/documents/${document.id}/versions/${document.currentVersion.id}/metadata`, 'tech', {})).statusCode).toBe(422)

    const metadata = await call('POST', `/admin/documents/${document.id}/versions/${document.currentVersion.id}/metadata`, 'tech', {
      incidentId: 'INC-20261111-01', reason: 'Điều tra cảnh báo bảo mật',
    })
    expect(metadata.statusCode).toBe(200)
    expect(metadata.json()).toMatchObject({ storageKey: file.storageKey, size: file.size, scanStatus: 'CLEAN' })
    const auditLog = await db.auditLog.findFirst({ where: { actorId: users.tech.id, targetId: document.currentVersion.id } })
    expect(auditLog).toMatchObject({ action: 'system.incident_access', category: 'SECURITY', incidentId: 'INC-20261111-01' })
  })
  it('rejects unauthenticated, members, other managers, stale updates and invalid transitions', async () => {
    const departmentA = users.managerA.roles.find((role) => role.role === 'DEPARTMENT_MANAGER')?.departmentId
    const file = await makeFile(users.board.id, 'denied')
    const created = await call('POST', '/admin/documents', 'board', {
      title: 'Tài liệu kiểm quyền', category: 'Quy trình', departmentId: departmentA,
      scope: 'DEPARTMENT', allowedRoles: [], storedFileId: file.id, reason: 'Tạo tài liệu thử nghiệm',
    })
    expect(created.statusCode).toBe(201)
    const document = created.json<{ id: string; currentVersion: { id: string }; updatedAt: string }>()
    documentIds.push(document.id)
    const body = { reason: 'Thao tác thử nghiệm', updatedAt: document.updatedAt, storedFileId: file.id }
    const endpoints: [method: 'GET' | 'POST', url: string][] = [
      ['GET', `/admin/documents/${document.id}/versions`],
      ['POST', `/admin/documents/${document.id}/versions`],
      ['POST', `/admin/documents/${document.id}/versions/${document.currentVersion.id}/restore`],
      ['POST', `/admin/documents/${document.id}/archive`],
      ['POST', `/admin/documents/${document.id}/restore`],
    ]
    for (const [method, url] of endpoints) {
      const payload = method === 'GET' ? undefined : body
      expect((await call(method, url, null, payload)).statusCode, `${url} chưa đăng nhập`).toBe(401)
      expect((await call(method, url, 'memberA', payload)).statusCode, `${url} member`).toBe(403)
      expect((await call(method, url, 'managerB', payload)).statusCode, `${url} trưởng ban B`).toBe(404)
    }
    expect((await call('POST', '/admin/documents', null, {})).statusCode).toBe(401)
    expect((await call('POST', '/admin/documents', 'memberA', {})).statusCode).toBe(403)
    expect((await call('GET', '/portal/documents', null)).statusCode).toBe(401)
    expect((await call('GET', `/admin/documents/${document.id}/versions`, 'managerA')).statusCode).toBe(200)

    // STATE-09: updatedAt cũ trả 409.
    const stale = new Date(new Date(document.updatedAt).getTime() - 60_000).toISOString()
    expect((await call('POST', `/admin/documents/${document.id}/archive`, 'managerA', { reason: 'Lưu trữ bản cũ', updatedAt: stale })).statusCode).toBe(409)

    // Bước chuyển sai: lưu trữ tài liệu đã lưu trữ, khôi phục phiên bản của tài liệu đã lưu trữ.
    const archived = await call('POST', `/admin/documents/${document.id}/archive`, 'managerA', { reason: 'Lưu trữ tài liệu', updatedAt: document.updatedAt })
    expect(archived.statusCode).toBe(200)
    const archivedAt = archived.json<{ updatedAt: string }>().updatedAt
    expect((await call('POST', `/admin/documents/${document.id}/archive`, 'managerA', { reason: 'Lưu trữ lần nữa', updatedAt: archivedAt })).statusCode).toBe(409)
    expect((await call('POST', `/admin/documents/${document.id}/versions/${document.currentVersion.id}/restore`, 'managerA', {
      reason: 'Khôi phục khi đã lưu trữ', updatedAt: archivedAt,
    })).statusCode).toBe(409)
  })

  it('keeps club-wide documents out of department managers hands', async () => {
    const departmentA = users.managerA.roles.find((role) => role.role === 'DEPARTMENT_MANAGER')?.departmentId
    const file = await makeFile(users.board.id, 'club')
    const created = await call('POST', '/admin/documents', 'board', {
      title: 'Nội quy CLB', category: 'Quy chế', departmentId: departmentA,
      scope: 'CLUB', allowedRoles: [], storedFileId: file.id, reason: 'Tạo tài liệu toàn CLB',
    })
    expect(created.statusCode).toBe(201)
    const document = created.json<{ id: string; updatedAt: string }>()
    documentIds.push(document.id)

    expect((await call('GET', `/admin/documents/${document.id}`, 'managerA')).statusCode).toBe(404)
    const list = await call('GET', '/admin/documents?page=1&pageSize=100', 'managerA')
    expect(list.json<{ items: { id: string }[] }>().items.some((item) => item.id === document.id)).toBe(false)
    expect((await call('PATCH', `/admin/documents/${document.id}`, 'managerA', {
      title: 'Thu hẹp về ban', category: 'Quy chế', departmentId: departmentA, scope: 'DEPARTMENT', allowedRoles: [],
      reason: 'Thử thu hẹp phạm vi', updatedAt: document.updatedAt,
    })).statusCode).toBe(404)
    expect((await call('POST', `/admin/documents/${document.id}/archive`, 'managerA', { reason: 'Thử lưu trữ', updatedAt: document.updatedAt })).statusCode).toBe(404)
    expect((await call('GET', `/portal/documents/${document.id}`, 'memberB')).statusCode).toBe(200)
  })
})

describe('Cất, lấy lại, chỗ gắn và cựu thành viên', () => {
  const departmentOf = (key: keyof typeof users) => users[key].departmentId

  async function create(key: 'managerA' | 'managerB' | 'board', name: string, extra: Record<string, unknown> = {}) {
    const file = await makeFile(users[key].id, name)
    const response = await call('POST', '/admin/documents', key, {
      title: name, category: 'Quy trình', departmentId: departmentOf(key), scope: 'DEPARTMENT', storedFileId: file.id, ...extra,
    })
    if (response.statusCode === 201) documentIds.push(response.json<{ id: string }>().id)
    return response
  }

  type Saved = { id: string; updatedAt: string; archivedAt: string | null; archivedBy: { fullName: string } | null; restoreUntil: string | null }

  it('ghi người cất và chỉ cho lấy lại trong 30 ngày', async () => {
    const created = (await create('managerA', 'cat-30-ngay')).json<Saved>()
    const archived = await call('POST', `/admin/documents/${created.id}/archive`, 'managerA', { updatedAt: created.updatedAt })
    expect(archived.statusCode).toBe(200)
    const saved = archived.json<Saved>()
    expect(saved.archivedBy?.fullName).toBe('Documents managerA')
    const rename = { title: 'Đổi tên khi đang cất', category: 'Quy trình', departmentId: departmentOf('managerA'), scope: 'DEPARTMENT', updatedAt: saved.updatedAt }
    expect((await call('PATCH', `/admin/documents/${created.id}`, 'managerA', rename)).statusCode).toBe(409)
    expect(new Date(saved.restoreUntil!).getTime() - new Date(saved.archivedAt!).getTime()).toBe(30 * 86_400_000)

    const old = await db.document.update({ where: { id: created.id }, data: { archivedAt: new Date(Date.now() - 31 * 86_400_000) } })
    const late = await call('POST', `/admin/documents/${created.id}/restore`, 'managerA', { updatedAt: old.updatedAt.toISOString() })
    expect(late.statusCode).toBe(409)
    expect(late.json<{ message: string }>().message).toContain('30 ngày')

    const fresh = await db.document.update({ where: { id: created.id }, data: { archivedAt: new Date(Date.now() - 29 * 86_400_000) } })
    const restored = await call('POST', `/admin/documents/${created.id}/restore`, 'managerA', { updatedAt: fresh.updatedAt.toISOString() })
    expect(restored.statusCode).toBe(200)
    expect(restored.json<Saved>()).toMatchObject({ archivedAt: null, archivedBy: null, restoreUntil: null })
  })

  it('gửi thừa trường thì bỏ qua, bấm hai lần chỉ thêm một bản', async () => {
    const created = (await create('managerA', 'thua-truong', { status: 'ARCHIVED', createdById: users.board.id, linkUrl: 'javascript:alert(1)' })).json<Saved>()
    expect(await db.document.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ status: 'ACTIVE', createdById: users.managerA.id, linkUrl: null })
    const file = await makeFile(users.managerA.id, 'thua-truong-2')
    const send = () => call('POST', `/admin/documents/${created.id}/versions`, 'managerA', { storedFileId: file.id, updatedAt: created.updatedAt })
    const codes = (await Promise.all([send(), send()])).map((res) => res.statusCode)
    expect(codes.sort()).toEqual([200, 409])
    expect(await db.documentVersion.count({ where: { documentId: created.id } })).toBe(2)
    // Tệp của người khác tải lên thì không gắn được.
    const theirs = await makeFile(users.managerB.id, 'tep-ban-khac')
    const { updatedAt } = await db.document.findUniqueOrThrow({ where: { id: created.id } })
    expect((await call('POST', `/admin/documents/${created.id}/versions`, 'managerA', { storedFileId: theirs.id, updatedAt })).statusCode).toBe(422)
  })

  it('lưu lời ghi của bản mới và giữ nguyên quyền xem khi chỉ đổi tên', async () => {
    const created = (await create('board', 'ban-ghi-chu', { scope: 'CLUB', allowedRoles: ['BOARD'], description: 'Giữ lại' })).json<Saved>()
    const file = await makeFile(users.board.id, 'ban-ghi-chu-2')
    expect((await call('POST', `/admin/documents/${created.id}/versions`, 'board', {
      storedFileId: file.id, note: 'Thêm bước xin phòng', updatedAt: created.updatedAt,
    })).statusCode).toBe(200)
    const versions = await call('GET', `/admin/documents/${created.id}/versions`, 'board')
    expect(versions.json<{ note: string | null }[]>()[0]?.note).toBe('Thêm bước xin phòng')

    const current = await db.document.findUniqueOrThrow({ where: { id: created.id } })
    const renamed = await call('PATCH', `/admin/documents/${created.id}`, 'board', {
      title: 'Tên mới', category: 'Quy trình', departmentId: null, scope: 'DEPARTMENT', updatedAt: current.updatedAt.toISOString(),
    })
    expect(renamed.statusCode).toBe(422)
    const ok = await call('PATCH', `/admin/documents/${created.id}`, 'board', {
      title: 'Tên mới', category: 'Quy trình', departmentId: departmentOf('managerA'), scope: 'DEPARTMENT', updatedAt: current.updatedAt.toISOString(),
    })
    expect(ok.json()).toMatchObject({ title: 'Tên mới', allowedRoles: ['BOARD'], description: 'Giữ lại' })
  })

  it('chỉ gắn được vào buổi của ban mình và chỉ liệt kê buổi đó', async () => {
    const makeEvent = async (key: 'managerA' | 'managerB') => {
      const startAt = new Date(Date.now() + 86_400_000)
      return db.event.create({
        data: {
          title: `Buổi ${key} ${tag}`, slug: `doc-${key}-${tag}`, description: 'Thử', eventType: 'Workshop', startAt,
          endAt: new Date(startAt.getTime() + 3_600_000), departmentId: departmentOf(key), createdById: users[key].id,
        },
      })
    }
    const [mine, theirs] = [await makeEvent('managerA'), await makeEvent('managerB')]
    try {
      expect((await create('managerA', 'gan-buoi-ban-minh', { eventId: mine.id })).json()).toMatchObject({ eventId: mine.id })
      expect((await create('managerA', 'gan-buoi-ban-khac', { eventId: theirs.id })).statusCode).toBe(404)

      const targets = await call('GET', '/admin/documents/targets', 'managerA')
      const ids = targets.json<{ events: { id: string }[] }>().events.map((event) => event.id)
      expect(ids).toContain(mine.id)
      expect(ids).not.toContain(theirs.id)
      expect((await call('GET', '/admin/documents/targets', 'memberA')).statusCode).toBe(403)
      expect((await call('GET', '/admin/documents/targets', 'tech')).statusCode).toBe(404)
    } finally {
      await db.event.deleteMany({ where: { id: { in: [mine.id, theirs.id] } } })
    }
  })

  it('chưa quét xong thì chưa tải được, cựu thành viên không vào thư viện', async () => {
    const created = (await create('managerA', 'cho-quet')).json<{ id: string; currentVersion: { id: string } }>()
    const download = `/portal/documents/${created.id}/versions/${created.currentVersion.id}/download`
    const version = await db.documentVersion.findUniqueOrThrow({ where: { id: created.currentVersion.id } })
    await db.storedFile.update({ where: { id: version.storedFileId }, data: { scanStatus: 'PENDING' } })
    expect((await call('GET', download, 'memberA')).statusCode).toBe(404)
    await db.storedFile.update({ where: { id: version.storedFileId }, data: { scanStatus: 'CLEAN' } })
    expect((await call('GET', download, 'memberA')).statusCode).toBe(200)

    await db.user.update({ where: { id: users.memberA.id }, data: { memberStatus: 'ALUMNI' } })
    try {
      for (const url of ['/portal/documents', `/portal/documents/${created.id}`, download]) {
        expect((await call('GET', url, 'memberA')).statusCode, url).toBe(403)
      }
    } finally {
      await db.user.update({ where: { id: users.memberA.id }, data: { memberStatus: 'ACTIVE' } })
    }
  })
})
