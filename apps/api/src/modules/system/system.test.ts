import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { vnDay } from '../../lib/vnTime.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'
import { backupTime } from './service.js'

const tag = randomUUID().slice(0, 8)
const users = {} as Record<'board' | 'tech' | 'member', AuthUser>
let folder = ''
let healthy: ReturnType<typeof buildApp>
let broken: ReturnType<typeof buildApp>
const config = loadConfig({ NODE_ENV: 'test' })

const as = (app: ReturnType<typeof buildApp>) =>
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as keyof typeof users | undefined
    request.user = key ? users[key] : null
  })

const status = (app: ReturnType<typeof buildApp>, user: keyof typeof users | null) =>
  app.inject({ method: 'GET', url: '/admin/system/status', headers: user ? { 'x-test-user': user } : {} })
const drill = (user: keyof typeof users, payload: object) =>
  healthy.inject({ method: 'POST', url: '/admin/system/restore-drills', payload, headers: { origin: config.WEB_URL, 'x-test-user': user } })

beforeAll(async () => {
  for (const key of ['board', 'tech', 'member'] as const) {
    const { id } = await db.user.create({
      data: { username: `ht-${key}-${tag}`, email: `ht-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `HT ${key}`, status: 'ACTIVE' },
    })
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId: null }]
    if (key === 'board') roles.push({ role: 'BOARD', departmentId: null })
    if (key === 'tech') roles.push({ role: 'TECH_ADMIN', departmentId: null })
    users[key] = { id, departmentId: null, roles }
  }
  folder = await mkdtemp(path.join(tmpdir(), 'apc-sao-luu-'))
  await writeFile(path.join(folder, 'last-success'), 'apc-20260101T190000Z\n')

  healthy = buildApp(
    loadConfig({ NODE_ENV: 'test', BACKUP_STATUS_FILE: path.join(folder, 'last-success'), IMAGE_TAG: 'abcdef1234567890' }),
    { storage: createMemoryStorage().storage },
  )
  // Cổng 9 không ai nghe: mọi dịch vụ ngoài đều coi như hỏng.
  const fail = async () => {
    throw new Error('http://kho-bi-mat.noi-bo:9000 từ chối')
  }
  broken = buildApp(
    loadConfig({
      NODE_ENV: 'test', SMTP_FROM: 'APC <hop-thu@test.local>', SMTP_HOST: '127.0.0.1', SMTP_PORT: '9', SMTP_PASSWORD: 'mat-khau-thu',
      FILE_SCAN_MODE: 'clamav', CLAMAV_PORT: '9', MEDIA_URL: 'http://127.0.0.1:9', BACKUP_STATUS_FILE: path.join(folder, 'khong-co'),
    }),
    { storage: { put: fail, get: fail, delete: fail } },
  )
  for (const app of [healthy, broken]) {
    as(app)
    await app.ready()
  }
})

afterAll(async () => {
  await Promise.all([healthy.close(), broken.close()])
  await rm(folder, { recursive: true, force: true })
  const ids = Object.values(users).map((user) => user.id)
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
})

describe('GET /admin/system/status', () => {
  it('Ban Chủ nhiệm xem được tình trạng thật, không thấy phiên bản; người giữ quyền kỹ thuật thấy phiên bản rút gọn', async () => {
    const response = await status(healthy, 'board')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      database: { ok: true },
      storage: { ok: true },
      email: { configured: false, reachable: false },
      scanner: { enabled: false },
      media: { configured: false },
      backup: { configured: true, lastAt: '2026-01-01T19:00:00.000Z' },
      jobs: [],
    })
    expect(response.json().server.version).toBeUndefined()
    expect((await status(healthy, 'tech')).json().server.version).toBe('abcdef123456')
  })

  it('dịch vụ hỏng thì báo không được, không để lộ địa chỉ, khóa hay câu lỗi', async () => {
    const response = await status(broken, 'tech')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      database: { ok: true },
      storage: { ok: false },
      email: { configured: true, reachable: false, from: 'hop-thu@test.local' },
      scanner: { enabled: true, ok: false },
      media: { configured: true, ok: false },
      backup: { configured: true, lastAt: null },
    })
    for (const secret of ['127.0.0.1', 'kho-bi-mat', 'mat-khau-thu', 'khong-co', 'ECONNREFUSED']) expect(response.body).not.toContain(secret)
  }, 20_000)

  it('chưa đăng nhập 401, thành viên 403', async () => {
    expect((await status(healthy, null)).statusCode).toBe(401)
    expect((await status(healthy, 'member')).statusCode).toBe(403)
  })
})

describe('POST /admin/system/restore-drills', () => {
  it('người giữ quyền kỹ thuật ghi được, trang đọc lại lần mới nhất', async () => {
    const date = vnDay(new Date())
    expect((await drill('tech', { date, result: 'failure', note: 'Thiếu khóa giải mã' })).statusCode).toBe(204)
    expect((await status(healthy, 'board')).json().restoreDrill).toEqual({ date, result: 'failure' })
    expect(await db.auditLog.findFirst({ where: { actorId: users.tech.id, action: 'system.restore' } })).toMatchObject({ category: 'OPERATIONS', targetType: 'RESTORE_DRILL' })
  })

  it('Ban Chủ nhiệm chỉ xem nên bị 403; ngày sau hôm nay, ngày sai, thiếu kết quả trả 422', async () => {
    expect((await drill('board', { date: vnDay(new Date()), result: 'success' })).statusCode).toBe(403)
    const tomorrow = vnDay(new Date(Date.now() + 86_400_000))
    for (const body of [{ date: tomorrow, result: 'success' }, { date: '2026-02-30', result: 'success' }, { date: vnDay(new Date()) }]) {
      expect((await drill('tech', body)).statusCode).toBe(422)
    }
  })
})

it('đọc giờ từ tên bản sao lưu, tên lạ thì bỏ', () => {
  expect(backupTime('apc-20261223T190512Z')?.toISOString()).toBe('2026-12-23T19:05:12.000Z')
  for (const name of ['', 'apc-2026', 'apc-20269999T000000Z', '../x']) expect(backupTime(name)).toBeNull()
})
