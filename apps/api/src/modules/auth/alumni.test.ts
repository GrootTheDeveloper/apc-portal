import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { createMemoryStorage } from '../files/storage.js'
import { createSession, SESSION_COOKIE } from './session.js'

/**
 * Cựu thành viên chỉ dùng được phần của chính mình (docs/02 mục 8.9). Danh sách route lấy thẳng từ Fastify, nên route mới
 * dưới /portal hay /admin tự được thử: quên chặn là đỏ ở đây, cố ý mở thì thêm vào `OWN`.
 */
const OWN = [
  'DELETE /portal/me/achievements/:id',
  'GET /portal/certificates/:id',
  'GET /portal/data-requests',
  'GET /portal/data-requests/:id',
  'GET /portal/exports/:id/download',
  'GET /portal/files/:id',
  'GET /portal/me/achievements/:id/proofs/:proofId',
  'GET /portal/me/activity',
  'GET /portal/me/alumni',
  'GET /portal/me/card',
  'GET /portal/me/journey',
  'GET /portal/me/profile',
  'GET /portal/me/showcase',
  'GET /portal/privacy/consents',
  'PATCH /portal/me/achievements/:id',
  'PATCH /portal/me/profile',
  'POST /portal/certificates',
  'POST /portal/data-requests',
  'POST /portal/files',
  'POST /portal/me/achievements',
  'POST /portal/me/alumni',
  'POST /portal/me/data-export',
  'PUT /portal/me/showcase',
  'PUT /portal/privacy/consents',
]

const tag = randomUUID().slice(0, 8)
const config = loadConfig({ NODE_ENV: 'test' })
const { storage } = createMemoryStorage()
const app = buildApp(config, { storage })
const routes: { method: string; url: string }[] = []
app.addHook('onRoute', ({ method, url }) => {
  for (const item of [method].flat()) if (item !== 'HEAD' && /^\/(portal|admin)(\/|$)/.test(url)) routes.push({ method: item, url })
})

const userIds: string[] = []
const fileIds: string[] = []
let departmentId = ''
let alumna = ''
let memberId = ''
let token = ''
let memberToken = ''

const call = (method: string, url: string, as = token, options: { payload?: string; headers?: Record<string, string> } = {}) =>
  app.inject({
    method: method as 'GET',
    url,
    cookies: { [SESSION_COOKIE]: as },
    headers: { origin: config.WEB_URL, ...options.headers },
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  })

const signIn = async (userId: string) => (await createSession(userId, { ipAddress: '127.0.0.1', userAgent: undefined })).token

beforeAll(async () => {
  await app.ready()
  departmentId = (await db.department.create({ data: { name: `Ban cựu ${tag}`, code: `cuu-${tag}` } })).id
  const make = async (key: string, memberStatus: 'ACTIVE' | 'ALUMNI') => {
    const { id } = await db.user.create({
      data: { username: `cuu-${key}-${tag}`, email: `cuu-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Bạn ${key}`, status: 'ACTIVE', mustChangePassword: false, memberStatus, departmentId },
    })
    userIds.push(id)
    return id
  }
  alumna = await make('a', 'ALUMNI')
  memberId = await make('b', 'ACTIVE')
  // Còn sót vai chưa thu hồi, phiên đã nhập mã 2 bước: vẫn không được vào.
  await db.userRole.createMany({
    data: [
      { userId: alumna, role: 'BOARD', status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' },
      { userId: alumna, role: 'DEPARTMENT_MANAGER', departmentId, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' },
    ],
  })
  token = await passTwoFactor(await signIn(alumna))
  memberToken = await signIn(memberId)
})

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.storedFile.deleteMany({ where: { id: { in: fileIds } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: departmentId } })
  await app.close()
  await db.$disconnect()
})

describe('cựu thành viên', () => {
  it('mọi route /portal và /admin đều từ chối, trừ phần của chính mình', async () => {
    expect(routes.length).toBeGreaterThan(150)
    const open: string[] = []
    for (const { method, url } of routes) {
      const response = await call(method, url.replace(/:\w+/g, 'khong-co'))
      expect(response.statusCode, `${method} ${url}`).not.toBe(401)
      if (response.statusCode !== 403) open.push(`${method} ${url}`)
      else expect(response.json().error, `${method} ${url}`).toBe('forbidden')
    }
    expect(open.sort()).toEqual(OWN)
  }, 60_000)

  it('/auth/me báo là cựu thành viên và không còn vai quản lý; thành viên thường thì không', async () => {
    expect((await call('GET', '/auth/me')).json()).toMatchObject({ alumni: true, canPublishWeb: false, roles: [{ role: 'MEMBER' }] })
    expect((await call('GET', '/auth/me', memberToken)).json()).toMatchObject({ alumni: false })
    expect((await call('GET', '/portal/members', memberToken)).statusCode).toBe(200)
  })

  it('chỉ xem được ảnh của mình, và chỉ tải lên ảnh trong hồ sơ', async () => {
    const photo = async (uploadedById: string) => {
      const storageKey = `${tag}/${randomUUID()}`
      await storage.put(storageKey, Buffer.from('x'), 'image/png')
      const { id } = await db.storedFile.create({
        data: { storageKey, originalName: 'a.png', mimeType: 'image/png', size: 1, purpose: 'AVATAR', visibility: 'INTERNAL', scanStatus: 'CLEAN', uploadedById },
      })
      fileIds.push(id)
      return id
    }
    const [mine, theirs] = [await photo(alumna), await photo(memberId)]
    expect((await call('GET', `/portal/files/${mine}`)).statusCode).toBe(200)
    expect((await call('GET', `/portal/files/${theirs}`)).statusCode).toBe(404)
    expect((await call('GET', `/portal/files/${theirs}`, memberToken)).statusCode).toBe(200)

    const payload = ['purpose', 'file'].map((name) => `--x\r\nContent-Disposition: form-data; name="${name}"${name === 'file' ? '; filename="a.pdf"' : ''}\r\n\r\nDOCUMENT\r\n`).join('')
    const upload = await call('POST', '/portal/files', token, { payload: `${payload}--x--\r\n`, headers: { 'content-type': 'multipart/form-data; boundary=x' } })
    expect(upload.statusCode).toBe(403)
  })
})
