import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import type { Role } from '../../db/generated/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { hasActiveConsent } from '../consent/service.js'
import { createMemoryStorage } from '../files/storage.js'

// B5: đồng ý công khai và yêu cầu dữ liệu cá nhân. Đăng nhập giả bằng header `x-test-user`.
const tag = randomUUID().slice(0, 8)
const { storage } = createMemoryStorage()
const app = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage })
type UserKey = 'board' | 'board2' | 'managerA' | 'memberA' | 'memberA2' | 'memberB'
const users = {} as Record<UserKey, AuthUser>
app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as UserKey | undefined
  request.user = key ? users[key] : null
})

const PASSWORD = `mat-khau-${tag}`
let SECRET_HASH = ''
const SECRET_TOTP = `totp-${tag}-khong-duoc-lo`
const departmentIds: string[] = []
const projectIds: string[] = []
let projectA: { id: string; slug: string }
let projectB: { id: string; slug: string }
let roundId: string

function call(user: UserKey | null, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    ...(payload ? { payload } : {}),
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
  })
}

async function createRequest(user: UserKey, payload: object) {
  const response = await call(user, 'POST', '/portal/data-requests', payload)
  expect(response.statusCode).toBe(201)
  return response.json<{ id: string; updatedAt: string; status: string }>()
}
const exportInput = { type: 'EXPORT', reason: 'Muốn giữ một bản', scopes: ['PROFILE', 'ACTIVITY', 'RECRUITMENT', 'CONSENT'] }

/** Tạo yêu cầu rồi để `board` nhận xử lý; trả bản mới nhất. */
async function processing(user: UserKey, payload: object) {
  const created = await createRequest(user, payload)
  const response = await call('board', 'PATCH', `/admin/data-requests/${created.id}`, {
    status: 'PROCESSING',
    updatedAt: created.updatedAt,
  })
  expect(response.statusCode).toBe(200)
  expect(response.json().status).toBe('PROCESSING')
  return response.json<{ id: string; updatedAt: string }>()
}

beforeAll(async () => {
  await app.ready()
  SECRET_HASH = await hashPassword(PASSWORD)
  for (const code of ['a', 'b']) {
    const row = await db.department.create({ data: { name: `Ban B5 ${code} ${tag}`, code: `b5-${code}-${tag}` } })
    departmentIds.push(row.id)
  }
  const people: [UserKey, string | null, Role | null][] = [
    ['board', null, 'BOARD'],
    ['board2', null, 'BOARD'],
    ['managerA', departmentIds[0]!, 'DEPARTMENT_MANAGER'],
    ['memberA', departmentIds[0]!, null],
    ['memberA2', departmentIds[0]!, null],
    ['memberB', departmentIds[1]!, null],
  ]
  for (const [key, departmentId, role] of people) {
    const user = await db.user.create({
      data: {
        username: `b5-${key}-${tag}`,
        email: `b5-${key}-${tag}@test.local`,
        passwordHash: SECRET_HASH,
        totpSecret: SECRET_TOTP,
        fullName: `Người ${key} ${tag}`,
        studentId: `B5-${key}-${tag}`,
        phoneNumber: `0900-${key}-${tag}`,
        contactEmail: `lien-he-${key}-${tag}@test.local`,
        skills: [`skill-${key}-${tag}`],
        interestAreas: [`area-${key}-${tag}`],
        status: 'ACTIVE',
        mustChangePassword: false,
        departmentId,
      },
    })
    users[key] = {
      id: user.id,
      departmentId,
      roles: [{ role: 'MEMBER', departmentId }, ...(role ? [{ role, departmentId }] : [])],
    }
  }
  const createProject = (code: string, departmentId: string) =>
    db.project.create({
      data: {
        title: `Dự án B5 ${code} ${tag}`,
        slug: `b5-${code}-${tag}`,
        description: 'Mô tả',
        status: 'PUBLISHED',
        departmentId,
        createdById: users.board.id,
        members: { create: [{ userId: users.memberA.id }] },
      },
    })
  projectA = await createProject('a', departmentIds[0]!)
  projectB = await createProject('b', departmentIds[1]!)
  projectIds.push(projectA.id, projectB.id)

  const round = await db.recruitmentRound.create({
    data: {
      title: `Đợt B5 ${tag}`,
      slug: `b5-round-${tag}`,
      description: 'x',
      opensAt: new Date(),
      closesAt: new Date(),
      createdById: users.board.id,
      questions: [{ id: 'q1', type: 'short_text', label: 'Vì sao tham gia?' }],
      applications: {
        create: {
          profileCode: `MAHOSO-${tag}`,
          applicantName: 'Người memberA',
          applicantEmail: `b5-memberA-${tag}@test.local`,
          studentId: `B5-memberA-${tag}`,
          answers: { q1: 'Thích lập trình' },
          internalNote: `ghi-chu-noi-bo-${tag}`,
          status: 'ACCEPTED',
          convertedUserId: users.memberA.id,
        },
      },
    },
  })
  roundId = round.id
})

afterAll(async () => {
  await app.close()
  const ids = Object.values(users).map((user) => user.id)
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } })
  await db.dataRequest.deleteMany({ where: { OR: [{ requesterId: { in: ids } }, { subjectName: { contains: tag } }] } })
  await db.contact.deleteMany({ where: { userId: { in: ids } } })
  await db.exportFile.deleteMany({ where: { downloaderId: { in: ids } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: ids } } })
  await db.memberNotice.deleteMany({ where: { userId: { in: ids } } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.deleteMany({ where: { id: roundId } })
  await db.project.deleteMany({ where: { id: { in: projectIds } } })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
})

describe('đồng ý công khai của chính mình', () => {
  const setConsent = (user: UserKey | null, body: object) => call(user, 'PUT', '/portal/privacy/consents', body)
  const photo = () => ({ subjectType: 'USER' as const, subjectId: users.memberA.id, purpose: 'PUBLIC_PHOTO' as const })

  it('tắt đồng ý ảnh thì hasActiveConsent trả false ngay; bật hai lần chỉ có một dòng', async () => {
    const [on] = await Promise.all([
      setConsent('memberA', { purpose: 'PUBLIC_PHOTO', granted: true }),
      setConsent('memberA', { purpose: 'PUBLIC_PHOTO', granted: true }),
    ])
    expect(on.statusCode).toBe(200)
    expect(await db.consentRecord.count({ where: { ...photo(), revokedAt: null } })).toBe(1)
    const general = on.json().targets[0].consents.find((item: { purpose: string }) => item.purpose === 'PUBLIC_PHOTO')
    expect(general).toMatchObject({ active: true, effective: true, policyVersion: on.json().policyVersion })
    expect(general.grantedAt).toBeTruthy()

    expect((await setConsent('memberA', { purpose: 'PUBLIC_PHOTO', granted: false })).statusCode).toBe(200)
    expect(await hasActiveConsent(photo())).toBe(false)
  })

  it('ảnh đặt từ trang hồ sơ hiện trên trang dự án khi đồng ý, tắt đồng ý thì 404', async () => {
    const storageKey = `files/${randomUUID()}`
    await storage.put(storageKey, Buffer.from('anh'), 'image/png')
    const file = await db.storedFile.create({
      data: {
        storageKey,
        originalName: 'a.png',
        mimeType: 'image/png',
        size: 3,
        purpose: 'AVATAR',
        scanStatus: 'CLEAN',
        uploadedById: users.memberA.id,
      },
    })
    const profile = await call('memberA', 'GET', '/portal/me/profile')
    const saved = await call('memberA', 'PATCH', '/portal/me/profile', {
      avatarFileId: file.id,
      updatedAt: profile.json().updatedAt,
    })
    expect(saved.statusCode).toBe(200)

    const avatar = () => call(null, 'GET', `/public/projects/${projectA.slug}/members/${users.memberA.id}/avatar`)
    await setConsent('memberA', { purpose: 'PUBLIC_PHOTO', projectId: projectA.id, granted: true })
    expect((await avatar()).statusCode).toBe(200)
    await setConsent('memberA', { purpose: 'PUBLIC_PHOTO', projectId: projectA.id, granted: false })
    expect((await avatar()).statusCode).toBe(404)
  })

  it('từ chối: chưa đăng nhập 401, dự án không tham gia 404, mục đích không công khai 422', async () => {
    expect((await setConsent(null, { purpose: 'PUBLIC_NAME', granted: true })).statusCode).toBe(401)
    expect((await call(null, 'GET', '/portal/privacy/consents')).statusCode).toBe(401)
    expect((await setConsent('memberB', { purpose: 'PUBLIC_NAME', projectId: projectA.id, granted: true })).statusCode).toBe(404)
    expect((await setConsent('memberA', { purpose: 'RECRUITMENT_PROCESSING', granted: true })).statusCode).toBe(422)
    // Không nhận id người khác trong body.
    expect((await setConsent('memberA', { purpose: 'PUBLIC_NAME', granted: true, userId: users.memberB.id })).statusCode).toBe(422)
  })

  it('đổi cả cụm một lần; tắt chung thì tắt luôn đồng ý riêng từng dự án', async () => {
    const levels = async () => {
      const { targets, eventMedia } = (await call('memberA', 'GET', '/portal/privacy/consents')).json<{ targets: { consents: { active: boolean }[] }[]; eventMedia: boolean }>()
      return { general: targets[0]!.consents.map((item) => item.active), projects: targets.slice(1).some((item) => item.consents.some(({ active }) => active)), eventMedia }
    }
    await setConsent('memberA', { level: 'FULL' })
    await setConsent('memberA', { level: 'NAME_PHOTO', projectId: projectA.id })
    await setConsent('memberA', { purpose: 'EVENT_MEDIA', granted: true })
    expect(await levels()).toEqual({ general: [true, true, true], projects: true, eventMedia: true })
    await setConsent('memberA', { level: 'NAME_PHOTO' })
    expect(await levels()).toMatchObject({ general: [true, true, false], projects: true })
    expect((await setConsent('memberA', { level: 'OFF' })).statusCode).toBe(200)
    expect(await levels()).toEqual({ general: [false, false, false], projects: false, eventMedia: true })
    // Tự gạt công tắc cũng là đã trả lời lời mời lên trang Gương mặt.
    expect((await db.faceCard.findUniqueOrThrow({ where: { userId: users.memberA.id } })).answeredAt).not.toBeNull()

    expect((await setConsent(null, { level: 'FULL' })).statusCode).toBe(401)
    expect((await setConsent('memberB', { level: 'NAME_PHOTO', projectId: projectA.id })).statusCode).toBe(404)
    expect((await setConsent('memberA', { purpose: 'EVENT_MEDIA', projectId: projectA.id, granted: true })).statusCode).toBe(422)
  })

  it('quản lý Ban A chỉ đọc đồng ý của thành viên Ban A và dự án của ban mình', async () => {
    await setConsent('memberA', { purpose: 'PUBLIC_NAME', projectId: projectA.id, granted: true })
    const url = (key: UserKey) => `/admin/members/${users[key].id}/consents`

    const own = await call('managerA', 'GET', url('memberA'))
    expect(own.statusCode).toBe(200)
    expect(own.json().targets.map((item: { project: { id: string } | null }) => item.project?.id ?? null)).toEqual([null, projectA.id])
    expect(own.json().targets[1].consents[0]).toEqual({ purpose: 'PUBLIC_NAME', effective: true })

    const all = await call('board', 'GET', url('memberA'))
    expect(all.json().targets).toHaveLength(3)

    expect((await call('managerA', 'GET', url('memberB'))).statusCode).toBe(404)
    expect((await call('memberA', 'GET', url('memberA2'))).statusCode).toBe(403)
    for (const key of ['managerA', 'board'] as const) {
      const toggled = await call(key, 'PUT', url('memberA'), { purpose: 'PUBLIC_NAME', granted: false })
      expect(toggled.statusCode).toBe(403)
    }
    expect((await call('managerA', 'PUT', url('memberB'), { purpose: 'PUBLIC_NAME', granted: true })).statusCode).toBe(404)
    expect(
      await hasActiveConsent({ ...photo(), purpose: 'PUBLIC_NAME', targetType: 'PROJECT', targetId: projectA.id }),
    ).toBe(true)
  })
})

describe('yêu cầu dữ liệu cá nhân', () => {
  it('tạo yêu cầu có audit không chứa lý do; người khác mở thì 404; danh sách chỉ có của mình', async () => {
    const created = await createRequest('memberA', { ...exportInput, reason: `ly-do-rieng-${tag}` })
    expect(created.status).toBe('NEW')
    const log = await db.auditLog.findFirstOrThrow({ where: { targetId: created.id, action: 'data_request.create' } })
    expect(log.actorId).toBe(users.memberA.id)
    expect(JSON.stringify(log)).not.toContain(`ly-do-rieng-${tag}`)

    expect((await call('memberA', 'GET', `/portal/data-requests/${created.id}`)).statusCode).toBe(200)
    for (const other of ['memberA2', 'managerA', 'board'] as const) {
      expect((await call(other, 'GET', `/portal/data-requests/${created.id}`)).statusCode).toBe(404)
    }
    expect((await call('memberA', 'GET', '/portal/data-requests?status=NEW')).json().total).toBe(1)
    expect((await call('memberA2', 'GET', '/portal/data-requests')).json().total).toBe(0)
    expect((await call(null, 'GET', '/portal/data-requests')).statusCode).toBe(401)
    expect((await call(null, 'GET', `/portal/data-requests/${created.id}`)).statusCode).toBe(401)
    expect((await call(null, 'POST', '/portal/data-requests', exportInput)).statusCode).toBe(401)
  })

  it('thiếu lý do hoặc phạm vi, từ chối không lý do, hoàn thành không kết quả: 422', async () => {
    const post = (body: object) => call('memberA', 'POST', '/portal/data-requests', body)
    expect((await post({ type: 'EXPORT', scopes: ['PROFILE'] })).statusCode).toBe(422)
    expect((await post({ type: 'EXPORT', reason: '   ', scopes: ['PROFILE'] })).statusCode).toBe(422)
    expect((await post({ type: 'EXPORT', reason: 'x', scopes: [] })).statusCode).toBe(422)
    expect((await post({ type: 'DELETION' })).statusCode).toBe(422)

    const row = await processing('memberA', { type: 'CORRECTION', reason: 'Sai MSSV', scopes: ['PROFILE'] })
    const patch = (body: object) => call('board', 'PATCH', `/admin/data-requests/${row.id}`, { updatedAt: row.updatedAt, ...body })
    expect((await patch({ status: 'REJECTED' })).statusCode).toBe(422)
    expect((await patch({ status: 'REJECTED', reason: ' ' })).statusCode).toBe(422)
    expect((await patch({ status: 'COMPLETED' })).statusCode).toBe(422)

    const rejected = await patch({ status: 'REJECTED', reason: 'Không đúng người' })
    expect(rejected.json()).toMatchObject({ status: 'REJECTED', rejectReason: 'Không đúng người', handledBy: { id: users.board.id } })
    const log = await db.auditLog.findFirstOrThrow({ where: { targetId: row.id, reason: 'Không đúng người' } })
    expect(log).toMatchObject({ action: 'data_request.process', result: 'SUCCESS' })
  })

  it('bước chuyển sai và thao tác sai loại trả 409', async () => {
    const created = await createRequest('memberA', { type: 'CORRECTION', reason: 'Sai MSSV', scopes: ['PROFILE'] })
    const patch = (body: object) => call('board', 'PATCH', `/admin/data-requests/${created.id}`, body)
    expect((await patch({ status: 'COMPLETED', result: 'x', updatedAt: created.updatedAt })).statusCode).toBe(409)
    expect((await patch({ status: 'REJECTED', reason: 'x', updatedAt: created.updatedAt })).statusCode).toBe(409)

    const started = await patch({ status: 'PROCESSING', updatedAt: created.updatedAt })
    const current = started.json<{ updatedAt: string }>()
    for (const action of ['export', 'anonymize']) {
      const response = await call('board', 'POST', `/admin/data-requests/${created.id}/${action}`, current && { updatedAt: current.updatedAt })
      expect(response.statusCode).toBe(409)
    }
    const done = await patch({ status: 'COMPLETED', result: 'Đã sửa MSSV', updatedAt: current.updatedAt })
    expect(done.json()).toMatchObject({ status: 'COMPLETED', result: 'Đã sửa MSSV' })
    expect((await patch({ status: 'PROCESSING', updatedAt: done.json().updatedAt })).statusCode).toBe(409)

    // Xuất và xóa không đánh dấu hoàn thành bằng tay.
    const exporting = await processing('memberA', exportInput)
    const manual = await call('board', 'PATCH', `/admin/data-requests/${exporting.id}`, {
      status: 'COMPLETED',
      result: 'x',
      updatedAt: exporting.updatedAt,
    })
    expect(manual.statusCode).toBe(409)
  })

  it('hai BOARD bấm đồng thời: một người thắng, người kia 409, một dòng audit', async () => {
    const row = await processing('memberA', { type: 'CORRECTION', reason: 'Sai', scopes: ['PROFILE'] })
    const results = await Promise.all([
      call('board', 'PATCH', `/admin/data-requests/${row.id}`, { status: 'COMPLETED', result: 'Xong', updatedAt: row.updatedAt }),
      call('board2', 'PATCH', `/admin/data-requests/${row.id}`, { status: 'REJECTED', reason: 'Không', updatedAt: row.updatedAt }),
    ])
    expect(results.map((item) => item.statusCode).sort()).toEqual([200, 409])
    expect(await db.auditLog.count({ where: { targetId: row.id, metadata: { path: ['from'], equals: 'PROCESSING' } } })).toBe(1)
  })

  it('chỉ BOARD xử lý; BOARD không tự xử lý yêu cầu của mình', async () => {
    const created = await createRequest('memberA', exportInput)
    const body = { status: 'PROCESSING', updatedAt: created.updatedAt }
    for (const key of ['memberA', 'managerA'] as const) {
      expect((await call(key, 'GET', '/admin/data-requests')).statusCode).toBe(403)
      expect((await call(key, 'GET', `/admin/data-requests/${created.id}`)).statusCode).toBe(403)
      expect((await call(key, 'PATCH', `/admin/data-requests/${created.id}`, body)).statusCode).toBe(403)
      expect((await call(key, 'POST', `/admin/data-requests/${created.id}/export`, body)).statusCode).toBe(403)
      expect((await call(key, 'POST', `/admin/data-requests/${created.id}/anonymize`, body)).statusCode).toBe(403)
    }
    const list = await call('board', 'GET', '/admin/data-requests?status=NEW&type=EXPORT&pageSize=100')
    expect(list.json().items.map((item: { id: string }) => item.id)).toContain(created.id)
    expect((await call('board', 'GET', '/admin/data-requests/khong-co')).statusCode).toBe(404)

    const own = await createRequest('board', exportInput)
    const ownBody = { status: 'PROCESSING', updatedAt: own.updatedAt }
    expect((await call('board', 'PATCH', `/admin/data-requests/${own.id}`, ownBody)).statusCode).toBe(403)
    expect(await db.auditLog.count({ where: { targetId: own.id, result: 'FAILURE' } })).toBe(1)
    expect((await call('board2', 'PATCH', `/admin/data-requests/${own.id}`, ownBody)).statusCode).toBe(200)
  })

  it('file xuất: đúng dữ liệu người yêu cầu, chỉ người đó tải được trong 24 giờ', async () => {
    const row = await processing('memberA', exportInput)
    const url = `/admin/data-requests/${row.id}/export`
    expect((await call('board', 'POST', url, { updatedAt: new Date(0).toISOString() })).statusCode).toBe(409)
    const done = await call('board', 'POST', url, { updatedAt: row.updatedAt })
    expect(done.statusCode).toBe(200)
    expect(done.json()).toMatchObject({ status: 'COMPLETED', exportFile: { status: 'READY' } })
    const fileId = done.json().exportFile.id as string
    expect(await db.auditLog.count({ where: { targetId: fileId, action: 'data_request.export', result: 'SUCCESS' } })).toBe(1)

    const download = (key: UserKey | null) => call(key, 'GET', `/portal/exports/${fileId}/download`)
    const csv = await download('memberA')
    expect(csv.statusCode).toBe(200)
    for (const text of [`B5-memberA-${tag}`, `lien-he-memberA-${tag}`, `skill-memberA-${tag}`, 'Vì sao tham gia?', 'Thích lập trình', 'PUBLIC_PHOTO']) {
      expect(csv.body).toContain(text)
    }
    for (const text of [SECRET_HASH, SECRET_TOTP, `MAHOSO-${tag}`, `ghi-chu-noi-bo-${tag}`, 'memberB', 'board']) {
      expect(csv.body).not.toContain(text)
    }
    for (const other of ['board', 'memberA2', 'managerA'] as const) expect((await download(other)).statusCode).toBe(404)

    await db.exportFile.update({ where: { id: fileId }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect((await download('memberA')).statusCode).toBe(404)
    expect((await call('memberA', 'GET', `/portal/data-requests/${row.id}`)).json().exportFile.status).toBe('EXPIRED')
  })

  it('file xuất chỉ chứa phạm vi đã chọn; hai BOARD cùng tạo thì chỉ một file còn hiệu lực', async () => {
    const row = await processing('memberA2', { type: 'EXPORT', reason: 'x', scopes: ['CONSENT'] })
    const results = await Promise.all(
      (['board', 'board2'] as const).map((key) =>
        call(key, 'POST', `/admin/data-requests/${row.id}/export`, { updatedAt: row.updatedAt }),
      ),
    )
    expect(results.map((item) => item.statusCode).sort()).toEqual([200, 409])
    const live = await db.exportFile.findMany({ where: { downloaderId: users.memberA2.id, expiresAt: { gt: new Date() } } })
    expect(live).toHaveLength(1)
    const csv = await call('memberA2', 'GET', `/portal/exports/${live[0]!.id}/download`)
    expect(csv.body).not.toContain(`B5-memberA2-${tag}`)
  })

  it('Ban Chủ nhiệm lọc được mọi loại yêu cầu; thành viên không gửi được loại ghi giúp người ngoài', async () => {
    for (const type of ['EXPORT', 'CORRECTION', 'DELETION', 'STOP_CONTACT', 'PHOTO_REMOVAL']) {
      expect((await call('board', 'GET', `/admin/data-requests?type=${type}`)).statusCode, type).toBe(200)
    }
    const response = await call('memberA', 'POST', '/portal/data-requests', { type: 'STOP_CONTACT', reason: 'x', scopes: ['PROFILE'] })
    expect(response.statusCode).toBe(422)
    expect(response.json().issues[0].path).toEqual(['type'])
  })

  it('yêu cầu của người ngoài CLB: thấy tên, chưa xuất, ẩn danh hay hoàn thành được (409)', async () => {
    const outside = (type: 'EXPORT' | 'DELETION' | 'PHOTO_REMOVAL' | 'STOP_CONTACT') =>
      db.dataRequest.create({ data: { subjectName: `Khách ${tag}`, subjectEmail: 'khach@test.local', type, reason: 'Nhắn Zalo', scopes: [], status: 'PROCESSING' } })
    for (const [type, action] of [['EXPORT', 'export'], ['DELETION', 'anonymize']] as const) {
      const row = await outside(type)
      expect((await call('board', 'GET', `/admin/data-requests/${row.id}`)).json()).toMatchObject({ requester: null, subjectName: `Khách ${tag}`, subjectEmail: 'khach@test.local' })
      expect((await call('board', 'POST', `/admin/data-requests/${row.id}/${action}`, { updatedAt: row.updatedAt })).statusCode).toBe(409)
    }
    for (const type of ['PHOTO_REMOVAL', 'STOP_CONTACT'] as const) {
      const row = await outside(type)
      const response = await call('board', 'PATCH', `/admin/data-requests/${row.id}`, { status: 'COMPLETED', result: 'Xong', updatedAt: row.updatedAt })
      expect(response.statusCode).toBe(409)
      expect(response.json().message).not.toContain('ẩn danh')
      expect((await db.dataRequest.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('PROCESSING')
    }
  })

  it('ẩn danh hồ sơ: trường tùy chọn trống, mọi đồng ý hết hiệu lực, audit chỉ có tên trường', async () => {
    const purposes = ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] as const
    const { id: userId } = users.memberA
    for (const purpose of purposes) await call('memberA', 'PUT', '/portal/privacy/consents', { purpose, granted: true })
    await call('memberA', 'PUT', '/portal/privacy/consents', { purpose: 'PUBLIC_PHOTO', projectId: projectA.id, granted: true })

    await db.user.update({ where: { id: userId }, data: { coverUrl: '/api/portal/files/anh-bia', tagline: 'Câu cũ', bio: 'Kể cũ', linkUrl: 'https://cu.test', showZalo: true, className: 'SE23A' } })
    await db.contact.create({ data: { userId, fullName: 'x', groups: ['ALUMNI'], phoneNumber: '0900', quote: 'Câu nói cũ' } })
    for (const purpose of ['EVENT_MEDIA', 'CONTACT_KEEP'] as const) await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: userId, purpose, policyVersion: 'x' } })
    const row = await processing('memberA', { type: 'DELETION', reason: 'Không muốn lưu nữa' })
    const url = `/admin/data-requests/${row.id}/anonymize`
    expect((await call('board', 'POST', url, { updatedAt: new Date(0).toISOString() })).statusCode).toBe(409)
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).phoneNumber).not.toBeNull()

    const done = await call('board', 'POST', url, { updatedAt: row.updatedAt })
    expect(done.json().status).toBe('COMPLETED')
    expect(await db.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({
      avatarUrl: null,
      coverUrl: null,
      contactEmail: null,
      phoneNumber: null,
      skills: null,
      interestAreas: null,
      showZalo: false,
      tagline: null,
      bio: null,
      linkUrl: null,
      className: null,
      fullName: `Người memberA ${tag}`,
      studentId: `B5-memberA-${tag}`,
    })
    for (const purpose of purposes) {
      const key = { subjectType: 'USER' as const, subjectId: userId, purpose }
      expect(await hasActiveConsent(key)).toBe(false)
      expect(await hasActiveConsent({ ...key, targetType: 'PROJECT', targetId: projectA.id })).toBe(false)
    }

    expect(await db.consentRecord.count({ where: { subjectType: 'USER', subjectId: userId, revokedAt: null } })).toBe(0)
    expect(await db.contact.findUniqueOrThrow({ where: { userId } })).toMatchObject({ phoneNumber: null, quote: null })

    const log = await db.auditLog.findFirstOrThrow({ where: { targetId: row.id, action: 'data_request.anonymize' } })
    expect((log.metadata as { fields: string[] }).fields).toEqual([
      'avatarUrl',
      'coverUrl',
      'contactEmail',
      'phoneNumber',
      'skills',
      'interestAreas',
      'tagline',
      'bio',
      'linkUrl',
      'className',
    ])
    const text = JSON.stringify(log)
    for (const old of ['0900-memberA', 'lien-he-memberA', 'skill-memberA', 'area-memberA', '/api/portal/files/', 'Câu cũ', 'Kể cũ']) {
      expect(text).not.toContain(old)
    }
    expect((await call('board', 'POST', url, { updatedAt: done.json().updatedAt })).statusCode).toBe(409)
  })
})

describe('báo ảnh cần gỡ và tự tải dữ liệu', () => {
  it('báo ảnh cần link; Ban Chủ nhiệm gỡ xong thì đóng bằng tay; yêu cầu xóa chỉ có một cái đang mở', async () => {
    const send = (body: object) => call('memberB', 'POST', '/portal/data-requests', body)
    expect((await send({ type: 'PHOTO_REMOVAL', reason: 'Ảnh ngoài cùng bên trái' })).statusCode).toBe(422)
    expect((await send({ type: 'PHOTO_REMOVAL', reason: 'x', imageUrl: 'javascript:alert(1)' })).statusCode).toBe(422)
    const row = await processing('memberB', { type: 'PHOTO_REMOVAL', reason: 'Ảnh ngoài cùng bên trái', imageUrl: 'facebook.com/apc/photos/1' })
    const done = await call('board', 'PATCH', `/admin/data-requests/${row.id}`, { status: 'COMPLETED', result: 'Đã gỡ', updatedAt: row.updatedAt })
    expect(done.json()).toMatchObject({ status: 'COMPLETED', imageUrl: 'https://facebook.com/apc/photos/1' })

    const deletion = await send({ type: 'DELETION', reason: 'Gửi từ trang Quyền riêng tư' })
    expect(deletion.statusCode).toBe(201)
    const { createdAt, dueAt } = deletion.json<{ createdAt: string; dueAt: string }>()
    expect(Date.parse(dueAt) - Date.parse(createdAt)).toBe(20 * 86_400_000)
    expect((await send({ type: 'DELETION', reason: 'Gửi lần hai' })).statusCode).toBe(409)
  })

  it('tự tải dữ liệu: đúng mật khẩu mới được, chỉ dữ liệu của mình, tối đa 3 lần một ngày kể cả bấm cùng lúc', async () => {
    const load = (user: UserKey | null, password: string) => call(user, 'POST', '/portal/me/data-export', { password })
    expect((await load(null, PASSWORD)).statusCode).toBe(401)
    expect((await load('memberB', 'sai-mat-khau')).statusCode).toBe(422)

    const results = await Promise.all([1, 2, 3, 4].map(() => load('memberB', PASSWORD)))
    expect(results.map((item) => item.statusCode).sort()).toEqual([200, 200, 200, 429])
    const response = results.find((item) => item.statusCode === 200)!
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.json()).toMatchObject({ filename: expect.stringMatching(/^du-lieu-cua-toi-\d{4}-\d{2}-\d{2}\.csv$/) })
    expect(response.json().csv).toContain(`B5-memberB-${tag}`)
    for (const text of [SECRET_HASH, SECRET_TOTP, 'memberA']) expect(response.body).not.toContain(text)
    expect(await db.auditLog.count({ where: { actorId: users.memberB.id, action: 'data.self_export' } })).toBe(3)
  })
})
