import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import type { Role } from '../../db/generated/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { hasActiveConsent } from '../consent/service.js'
import { createMemoryStorage } from '../files/storage.js'

// B5: đồng ý công khai và yêu cầu dữ liệu cá nhân. Đăng nhập giả bằng header `x-test-user`.
// Có bài đi trọn một luồng nhiều request, cần hạn chờ rộng hơn mặc định khi máy đang nặng.
vi.setConfig({ testTimeout: 20_000 })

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
let mergedContactId = ''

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
  await db.contact.deleteMany({ where: { id: mergedContactId } })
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
    // Chưa đồng ý hiện tên thì chưa có ảnh.
    expect((await avatar()).statusCode).toBe(404)
    await setConsent('memberA', { purpose: 'PUBLIC_NAME', projectId: projectA.id, granted: true })
    expect((await avatar()).statusCode).toBe(200)
    await setConsent('memberA', { purpose: 'PUBLIC_PHOTO', projectId: projectA.id, granted: false })
    expect((await avatar()).statusCode).toBe(404)
    await setConsent('memberA', { purpose: 'PUBLIC_NAME', projectId: projectA.id, granted: false })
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

  it('ẩn danh hồ sơ: trường tùy chọn trống, mọi đồng ý hết hiệu lực, audit chỉ có tên trường', async () => {
    const purposes = ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] as const
    const { id: userId } = users.memberA
    for (const purpose of purposes) await call('memberA', 'PUT', '/portal/privacy/consents', { purpose, granted: true })
    await call('memberA', 'PUT', '/portal/privacy/consents', { purpose: 'PUBLIC_PHOTO', projectId: projectA.id, granted: true })

    await db.user.update({ where: { id: userId }, data: { coverUrl: '/api/portal/files/anh-bia', tagline: 'Câu cũ', bio: 'Kể cũ', linkUrl: 'https://cu.test', links: ['https://github.com/cu'], showZalo: true, className: 'SE23A' } })
    await db.contact.create({ data: { userId, fullName: 'x', groups: ['ALUMNI'], phoneNumber: '0900', quote: 'Câu nói cũ' } })
    const { id: contactId } = await db.contact.findUniqueOrThrow({ where: { userId } })
    const merged = await db.contact.create({ data: { fullName: `Gộp ${tag}`, groups: ['GUEST'], phoneNumber: '0911', mergedIntoId: contactId, mergedAt: new Date(), mergeBackup: { before: { phoneNumber: '0900' } } } })
    mergedContactId = merged.id
    for (const purpose of ['EVENT_MEDIA', 'CONTACT_KEEP'] as const) await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: userId, purpose, policyVersion: 'x' } })
    await db.user.update({ where: { id: userId }, data: { avatarCutout: true, showcasePins: ['achievement:x'] } })
    await db.achievement.create({ data: { userId, title: 'Giải cũ', organizer: 'x', year: 2024, status: 'APPROVED' } })
    const row = await processing('memberA', { type: 'DELETION', reason: 'Không muốn lưu nữa' })
    const url = `/admin/data-requests/${row.id}/anonymize`
    expect((await call('board', 'POST', url, { updatedAt: new Date(0).toISOString() })).statusCode).toBe(409)
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).phoneNumber).not.toBeNull()

    const done = await call('board', 'POST', url, { updatedAt: row.updatedAt })
    expect(done.json().status).toBe('COMPLETED')
    expect(await db.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({
      avatarUrl: null,
      avatarCutout: false,
      showcasePins: [],
      coverUrl: null,
      contactEmail: null,
      phoneNumber: null,
      skills: null,
      interestAreas: null,
      showZalo: false,
      tagline: null,
      bio: null,
      linkUrl: null,
      links: [],
      className: null,
      fullName: `Người memberA ${tag}`,
      studentId: `B5-memberA-${tag}`,
    })
    expect(await db.achievement.count({ where: { userId } })).toBe(0)
    for (const purpose of purposes) {
      const key = { subjectType: 'USER' as const, subjectId: userId, purpose }
      expect(await hasActiveConsent(key)).toBe(false)
      expect(await hasActiveConsent({ ...key, targetType: 'PROJECT', targetId: projectA.id })).toBe(false)
    }

    expect(await db.consentRecord.count({ where: { subjectType: 'USER', subjectId: userId, revokedAt: null } })).toBe(0)
    expect(await db.contact.findUniqueOrThrow({ where: { userId } })).toMatchObject({ phoneNumber: null, quote: null })
    expect(await db.contact.findUniqueOrThrow({ where: { id: merged.id } })).toMatchObject({ phoneNumber: null, mergeBackup: null })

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
      'links',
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

  it('tự tải dữ liệu: đúng Mật khẩu mới được, chỉ dữ liệu của mình, tối đa 3 lần một ngày kể cả bấm cùng lúc', async () => {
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
    const logs = (result: 'SUCCESS' | 'FAILURE') => db.auditLog.count({ where: { actorId: users.memberB.id, action: 'data.self_export', result } })
    expect(await logs('SUCCESS')).toBe(3)
    // Lượt sai mật khẩu có trong nhật ký nhưng không tính vào 3 lần.
    expect(await logs('FAILURE')).toBe(1)
  })
})

describe('yêu cầu của người ngoài CLB, Ban Chủ nhiệm ghi giúp', () => {
  // Mỗi test một khách riêng, để không đụng dữ liệu của nhau.
  let serial = 0
  const phoneBase = 10_000_000 + Math.floor(Math.random() * 80_000_000)
  const newGuest = () => {
    serial += 1
    return { name: `Khách ${serial} ${tag}`, email: `khach-${serial}-${tag}@test.local`, phone: `09${phoneBase + serial}` }
  }
  type Guest = ReturnType<typeof newGuest>
  let eventId = ''
  const record = (body: object, user: UserKey | null = 'board') => call(user, 'POST', '/admin/data-requests', body)

  async function start(body: object) {
    const created = await record(body)
    expect(created.statusCode, created.body).toBe(201)
    const { id, updatedAt } = created.json<{ id: string; updatedAt: string }>()
    const response = await call('board', 'PATCH', `/admin/data-requests/${id}`, { status: 'PROCESSING', updatedAt })
    return response.json<{ id: string; updatedAt: string }>()
  }

  async function giveData(guest: Guest) {
    const application = await db.membershipApplication.create({
      data: { recruitmentRoundId: roundId, profileCode: randomUUID(), applicantName: guest.name, applicantEmail: guest.email, studentId: `K${randomUUID().slice(0, 8)}`, phoneNumber: guest.phone, internalNote: 'Ghi riêng của ban', status: 'REVIEWING' },
    })
    const registration = await db.eventRegistration.create({
      data: { eventId, registrationCode: randomUUID(), guestFullName: guest.name, guestEmail: guest.email.toUpperCase(), guestPhone: guest.phone, guestKind: 'UMT', attendanceStatus: 'PRESENT' },
    })
    await db.notificationDelivery.create({ data: { type: 'TEST', recipient: guest.email, refType: 'EVENT_REGISTRATION', refId: registration.id, status: 'SENT' } })
    const contact = await db.contact.create({ data: { fullName: guest.name, groups: ['GUEST'], phoneNumber: guest.phone, note: 'Ghi chú riêng' } })
    await db.recruitmentReminder.create({ data: { fullName: guest.name, phoneNumber: guest.phone, code: randomUUID() } })
    return { application, registration, contact }
  }

  beforeAll(async () => {
    const event = await db.event.create({
      data: { title: `Buổi của khách ${tag}`, slug: `buoi-khach-${tag}`, description: '', eventType: 'Workshop', status: 'ENDED', startAt: new Date(Date.now() - 7200_000), endAt: new Date(Date.now() - 3600_000), createdById: users.board.id },
    })
    eventId = event.id
  })
  afterAll(async () => {
    await db.notificationDelivery.deleteMany({ where: { recipient: { contains: tag } } })
    await db.eventRegistration.deleteMany({ where: { eventId } })
    await db.event.delete({ where: { id: eventId } })
    await db.recruitmentReminder.deleteMany({ where: { fullName: { contains: tag } } })
    await db.contact.deleteMany({ where: { OR: [{ fullName: { contains: tag } }, { id: { in: erasedContacts } }] } })
    await db.dataRequest.deleteMany({ where: { subjectName: { contains: tag } } })
    await db.user.deleteMany({ where: { username: `cuu-${tag}` } })
  })
  const erasedContacts: string[] = []

  it('chỉ Ban Chủ nhiệm dùng được các đường mới', async () => {
    const guest = newGuest()
    const { id, updatedAt } = await start({ ...guest, type: 'DELETION' })
    const routes = [
      ['POST', '/admin/data-requests', { ...newGuest(), type: 'EXPORT' }],
      ['GET', '/admin/data-requests/counts', undefined],
      ['GET', '/admin/data-requests/expiring', undefined],
      ['GET', `/admin/data-requests/${id}/found`, undefined],
      ['POST', `/admin/data-requests/${id}/erase`, { updatedAt }],
    ] as const
    for (const [method, url, body] of routes) {
      expect((await call(null, method, url, body)).statusCode, url).toBe(401)
      expect((await call('managerA', method, url, body)).statusCode, url).toBe(403)
    }
    expect((await call('board', 'GET', '/admin/data-requests/expiring')).statusCode).toBe(200)
    expect((await call('board', 'GET', '/admin/data-requests/khong-co/found')).statusCode).toBe(404)
  })

  it('ghi yêu cầu: cần một cách nhận ra người, gỡ ảnh cần link, ghi trùng 409, nhật ký không có tên', async () => {
    const guest = newGuest()
    const noKey = await record({ name: guest.name, type: 'EXPORT' })
    expect(noKey.statusCode).toBe(422)
    expect(noKey.json().issues[0].path).toEqual(['email'])
    const noLink = await record({ ...guest, type: 'PHOTO_REMOVAL' })
    expect(noLink.statusCode).toBe(422)
    expect(noLink.json().issues[0].path).toEqual(['imageUrl'])

    const before = (await call('board', 'GET', '/admin/data-requests/counts')).json()
    const created = await record({ ...guest, type: 'PHOTO_REMOVAL', imageUrl: 'apc.example.vn/tin/1' })
    expect(created.json()).toMatchObject({ status: 'NEW', requester: null, subjectName: guest.name, imageUrl: 'https://apc.example.vn/tin/1' })
    expect((await record({ ...guest, type: 'PHOTO_REMOVAL', imageUrl: 'apc.example.vn/tin/1' })).statusCode).toBe(409)
    expect((await call('board', 'GET', '/admin/data-requests/counts')).json().open).toBeGreaterThan(before.open - 1)
    const log = await db.auditLog.findFirstOrThrow({ where: { targetId: created.json().id } })
    expect(JSON.stringify(log)).not.toContain(guest.name)
  })

  it('người đang có tài khoản thì tự gửi (409); tài khoản đã ngừng thì gắn vào tài khoản đó', async () => {
    const active = await record({ name: 'Tên khác', email: `b5-memberB-${tag}@TEST.local`, type: 'EXPORT' })
    expect(active.statusCode).toBe(409)
    expect(active.json().field).toBe('email')

    const former = await db.user.create({
      data: { username: `cuu-${tag}`, email: `cuu-${tag}@test.local`, passwordHash: 'x', fullName: `Cựu ${tag}`, status: 'INACTIVE', memberStatus: 'ALUMNI', bio: `gioi-thieu-${tag}` },
    })
    const row = await start({ name: `Cựu ${tag}`, email: former.email, type: 'EXPORT' })
    const done = await call('board', 'POST', `/admin/data-requests/${row.id}/export`, { updatedAt: row.updatedAt })
    // Tài khoản không đăng nhập được nên Ban Chủ nhiệm tải rồi gửi, yêu cầu còn mở tới khi báo xong.
    expect(done.json()).toMatchObject({ status: 'PROCESSING', requester: { id: former.id }, executedAt: expect.any(String) })
    const file = await call('board', 'GET', `/portal/exports/${done.json().exportFile.id}/download`)
    expect(file.body).toContain(`gioi-thieu-${tag}`)
  })

  it('xóa: đếm đúng, xóa mọi chỗ, không đụng người trùng tên; bấm lại 409; chỉ đóng được sau khi xóa', async () => {
    const guest = newGuest()
    const { application, registration, contact } = await giveData(guest)
    erasedContacts.push(contact.id)
    // Cùng tên, khác email và số.
    const other = await db.eventRegistration.create({ data: { eventId, registrationCode: randomUUID(), guestFullName: guest.name, guestEmail: `khac-${tag}@test.local`, guestPhone: '0999999999' } })

    const row = await start({ ...guest, type: 'DELETION' })
    const url = `/admin/data-requests/${row.id}`
    expect((await call('board', 'GET', `${url}/found`)).json()).toMatchObject({ applications: 1, registrations: 1, attendances: 1, deliveries: 1, contacts: 1, reminders: 1, isMember: false })
    expect((await call('board', 'GET', url)).json().outsider).toMatchObject({ kind: 'APPLICANT', status: 'REVIEWING' })
    const close = (updatedAt: string) => call('board', 'PATCH', url, { status: 'COMPLETED', updatedAt })
    expect((await close(row.updatedAt)).statusCode).toBe(409)
    expect((await call('board', 'POST', `${url}/anonymize`, { updatedAt: row.updatedAt })).statusCode).toBe(409)

    const results = await Promise.all([1, 2].map(() => call('board', 'POST', `${url}/erase`, { updatedAt: row.updatedAt })))
    expect(results.map((item) => item.statusCode).sort()).toEqual([200, 409])
    const erased = results.find((item) => item.statusCode === 200)!.json()
    expect(erased).toMatchObject({ status: 'PROCESSING', result: expect.stringContaining('1 lần giữ chỗ') })

    expect(await db.membershipApplication.findUniqueOrThrow({ where: { id: application.id } })).toMatchObject({ status: 'WITHDRAWN', applicantName: 'Đã ẩn danh', phoneNumber: null, internalNote: null })
    expect(await db.eventRegistration.findUniqueOrThrow({ where: { id: registration.id } })).toMatchObject({ guestFullName: 'Đã ẩn danh', guestEmail: null, guestPhone: null, attendanceStatus: 'PRESENT' })
    expect(await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).toMatchObject({ fullName: 'Đã ẩn danh', phoneNumber: null, note: null })
    expect(await db.notificationDelivery.count({ where: { recipient: guest.email } })).toBe(0)
    expect(await db.recruitmentReminder.count({ where: { phoneNumber: guest.phone } })).toBe(0)
    expect(await db.eventRegistration.findUniqueOrThrow({ where: { id: other.id } })).toMatchObject({ guestFullName: guest.name, guestPhone: '0999999999' })

    const log = await db.auditLog.findFirstOrThrow({ where: { targetId: row.id, action: 'data_request.anonymize' } })
    for (const text of [guest.name, guest.email, guest.phone]) expect(JSON.stringify(log)).not.toContain(text)

    // Đã xóa rồi thì không từ chối được nữa, chỉ đóng.
    expect((await call('board', 'PATCH', url, { status: 'REJECTED', reason: 'x', updatedAt: erased.updatedAt })).statusCode).toBe(409)
    const closed = await close(erased.updatedAt)
    expect(closed.json()).toMatchObject({ status: 'COMPLETED', result: erased.result })
  })

  it('chỉ có số Zalo: tìm tiếp bằng email trong đơn, xóa cả thư chờ gửi và hồ sơ gộp nhiều lần; đơn đã nhận không tạo tài khoản được nữa', async () => {
    const guest = newGuest()
    const { application, contact } = await giveData(guest)
    await db.membershipApplication.update({ where: { id: application.id }, data: { status: 'ACCEPTED', offerReply: 'JOIN' } })
    const event = await db.event.create({
      data: { title: `Buổi hai ${tag}`, slug: `buoi-hai-${tag}`, description: '', eventType: 'Workshop', status: 'CANCELLED', startAt: new Date(), endAt: new Date(), createdById: users.board.id },
    })
    // Lượt này không để lại số, thư báo hủy lại gắn với buổi chứ không gắn với lượt giữ chỗ.
    const emailOnly = await db.eventRegistration.create({ data: { eventId: event.id, registrationCode: randomUUID(), guestFullName: guest.name, guestEmail: guest.email } })
    await db.notificationDelivery.create({ data: { type: 'EVENT_CANCELLED', recipient: guest.email, refType: 'EVENT', refId: event.id, nextAttemptAt: new Date(Date.now() + 86_400_000) } })
    const chain = async (mergedIntoId: string | null) => (await db.contact.create({ data: { fullName: `Hồ sơ cũ ${tag}`, groups: ['GUEST'], phoneNumber: '0988888888', mergedIntoId } })).id
    const top = await chain(null)
    const middle = await chain(top)
    await db.contact.update({ where: { id: contact.id }, data: { mergedIntoId: middle } })
    try {
      const row = await start({ name: guest.name, phone: guest.phone, type: 'DELETION' })
      const erased = await call('board', 'POST', `/admin/data-requests/${row.id}/erase`, { updatedAt: row.updatedAt })
      expect(erased.statusCode, erased.body).toBe(200)

      expect(await db.eventRegistration.findUniqueOrThrow({ where: { id: emailOnly.id } })).toMatchObject({ guestFullName: 'Đã ẩn danh', guestEmail: null })
      expect(await db.notificationDelivery.count({ where: { recipient: guest.email } })).toBe(0)
      expect(await db.contact.count({ where: { id: { in: [top, middle, contact.id] }, phoneNumber: null } })).toBe(3)
      const convert = await call('board', 'POST', `/admin/recruitment/${roundId}/applications/${application.id}/convert`, {})
      expect(convert.statusCode).toBe(409)
    } finally {
      for (const id of [contact.id, middle, top]) await db.contact.delete({ where: { id } })
      await db.eventRegistration.deleteMany({ where: { eventId: event.id } })
      await db.event.delete({ where: { id: event.id } })
    }
  })

  it('đơn đã thành tài khoản thì không xóa ở đây (409)', async () => {
    const guest = newGuest()
    const { application, contact } = await giveData(guest)
    erasedContacts.push(contact.id)
    const joined = await db.user.create({ data: { username: `vao-${tag}`, email: `vao-${tag}@test.local`, passwordHash: 'x', fullName: `Đã vào ${tag}` } })
    await db.membershipApplication.update({ where: { id: application.id }, data: { convertedUserId: joined.id, status: 'ACCEPTED' } })
    const row = await start({ ...guest, type: 'DELETION' })
    expect((await call('board', 'POST', `/admin/data-requests/${row.id}/erase`, { updatedAt: row.updatedAt })).statusCode).toBe(409)
    expect(await db.dataRequest.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ executedAt: null })
    expect((await db.membershipApplication.findUniqueOrThrow({ where: { id: application.id } })).applicantName).toBe(guest.name)
    await db.membershipApplication.update({ where: { id: application.id }, data: { convertedUserId: null } })
    await db.user.delete({ where: { id: joined.id } })
  })

  it('xem dữ liệu: tệp có đủ các bảng nhưng không có mã hay ghi chú riêng; không thấy gì thì vẫn đóng được', async () => {
    const guest = newGuest()
    const { application, registration, contact } = await giveData(guest)
    erasedContacts.push(contact.id)
    const row = await start({ ...guest, type: 'EXPORT' })
    const done = (await call('board', 'POST', `/admin/data-requests/${row.id}/export`, { updatedAt: row.updatedAt })).json()
    const download = (key: UserKey) => call(key, 'GET', `/portal/exports/${done.exportFile.id}/download`)
    const csv = (await download('board')).body
    for (const text of ['Đơn tuyển', 'Sự kiện', 'Liên hệ', 'Nhắc khi mở đợt', guest.phone]) expect(csv).toContain(text)
    for (const text of [application.profileCode, registration.registrationCode, 'Ghi riêng của ban', 'Ghi chú riêng']) expect(csv).not.toContain(text)
    expect((await download('board2')).statusCode).toBe(404)
    // Người khác tạo lại thì tệp cũ hết hạn ngay.
    const again = (await call('board2', 'POST', `/admin/data-requests/${row.id}/export`, { updatedAt: done.updatedAt })).json()
    expect(again.exportFile.id).not.toBe(done.exportFile.id)
    expect((await download('board')).statusCode).toBe(404)
    expect((await call('board', 'PATCH', `/admin/data-requests/${row.id}`, { status: 'COMPLETED', updatedAt: again.updatedAt })).statusCode).toBe(200)

    const empty = await start({ ...newGuest(), type: 'EXPORT' })
    const nothing = (await call('board', 'POST', `/admin/data-requests/${empty.id}/export`, { updatedAt: empty.updatedAt })).json()
    expect(nothing).toMatchObject({ exportFile: null, executedAt: expect.any(String) })
  })

  it('gỡ ảnh giúp khách: phải ghi đã gỡ ở đâu mới đóng được', async () => {
    const row = await start({ ...newGuest(), type: 'PHOTO_REMOVAL', imageUrl: 'https://apc.example.vn/tin/2' })
    const close = (body: object) => call('board', 'PATCH', `/admin/data-requests/${row.id}`, { status: 'COMPLETED', updatedAt: row.updatedAt, ...body })
    const missing = await close({})
    expect(missing.statusCode).toBe(422)
    expect(missing.json().issues[0].path).toEqual(['result'])
    expect((await close({ result: 'Đã gỡ khỏi bài' })).json()).toMatchObject({ status: 'COMPLETED', executedAt: expect.any(String) })
  })

  it('đừng liên hệ: gắn nhãn ngay, gỡ khỏi danh sách nhắc và đóng luôn; chưa có thẻ thì tạo', async () => {
    const guest = newGuest()
    const { contact } = await giveData(guest)
    const done = await record({ ...guest, type: 'STOP_CONTACT' })
    expect(done.json()).toMatchObject({ status: 'COMPLETED', executedAt: expect.any(String) })
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).doNotContactAt).not.toBeNull()

    // Người đang là thành viên thì không gắn; cựu thành viên còn tài khoản vẫn gắn được.
    const member = { name: `Người memberB ${tag}`, email: `b5-memberB-${tag}@test.local`, type: 'STOP_CONTACT' }
    expect((await record(member)).statusCode).toBe(409)
    await db.user.update({ where: { id: users.memberB.id }, data: { memberStatus: 'ALUMNI' } })
    expect((await record(member)).statusCode).toBe(201)
    expect((await db.contact.findUniqueOrThrow({ where: { userId: users.memberB.id } })).doNotContactAt).not.toBeNull()
    await db.user.update({ where: { id: users.memberB.id }, data: { memberStatus: 'ACTIVE' } })
    expect(await db.recruitmentReminder.count({ where: { phoneNumber: guest.phone } })).toBe(0)

    const fresh = newGuest()
    await record({ ...fresh, type: 'STOP_CONTACT' })
    expect(await db.contact.findFirstOrThrow({ where: { fullName: fresh.name } })).toMatchObject({ groups: ['GUEST'], phoneNumber: fresh.phone, doNotContactAt: expect.any(Date) })

    // Chỉ có số Zalo mà từng giữ chỗ bằng email: thẻ mang email đó để danh sách khách nhận ra.
    const visitor = newGuest()
    await db.eventRegistration.create({ data: { eventId, registrationCode: randomUUID(), guestFullName: visitor.name, guestEmail: visitor.email, guestPhone: visitor.phone } })
    expect((await record({ name: visitor.name, phone: visitor.phone, type: 'STOP_CONTACT' })).statusCode).toBe(201)
    expect(await db.contact.findFirstOrThrow({ where: { fullName: visitor.name } })).toMatchObject({ email: visitor.email, doNotContactAt: expect.any(Date) })
  })

  it('danh sách đang mở xếp theo hạn gần nhất, mục đã xong tách riêng', async () => {
    const guest = newGuest()
    const late = (await record({ ...guest, type: 'DELETION' })).json()
    const soon = (await record({ ...guest, type: 'EXPORT' })).json()
    const ids = async (state: string) => (await call('board', 'GET', `/admin/data-requests?state=${state}&pageSize=100`)).json().items.map((item: { id: string }) => item.id) as string[]
    const open = await ids('open')
    expect(open.indexOf(soon.id)).toBeGreaterThan(-1)
    expect(open.indexOf(soon.id)).toBeLessThan(open.indexOf(late.id))
    expect(await ids('closed')).not.toContain(soon.id)
    expect((await call('board', 'GET', '/admin/data-requests?state=khac')).statusCode).toBe(422)
  })
})
