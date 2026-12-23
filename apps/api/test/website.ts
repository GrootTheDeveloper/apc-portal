import { randomUUID } from 'node:crypto'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { db } from '../src/db/client.js'
import type { AuthUser, RoleGrant } from '../src/modules/auth/rbac.js'

export type UserKey = 'board' | 'press' | 'manager' | 'member'

/** App thử với bốn vai; `press` là trưởng ban Truyền thông. Người dùng giả qua header x-test-user. */
export async function websiteApp() {
  const app = buildApp(loadConfig({ NODE_ENV: 'test' }))
  const tag = randomUUID().slice(0, 8)
  const users = {} as Record<UserKey, AuthUser>
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as UserKey] ?? null
  })
  await app.ready()
  const department = await db.department.create({ data: { name: `Ban web ${tag}`, code: `web-${tag}` } })
  const grants: Record<UserKey, RoleGrant[]> = {
    board: [{ role: 'BOARD', departmentId: null }],
    press: [{ role: 'DEPARTMENT_MANAGER', departmentId: department.id, departmentCode: 'truyen-thong' }],
    manager: [{ role: 'DEPARTMENT_MANAGER', departmentId: department.id, departmentCode: department.code }],
    member: [],
  }
  for (const key of Object.keys(grants) as UserKey[]) {
    const { id } = await db.user.create({
      data: { username: `web-${key}-${tag}`, email: `web-${key}-${tag}@test.local`, passwordHash: 'x', fullName: `Bạn ${key} ${tag}`, status: 'ACTIVE', memberStatus: 'ACTIVE', mustChangePassword: false, departmentId: department.id, studentId: `W${key}${tag}` },
    })
    users[key] = { id, departmentId: department.id, roles: [{ role: 'MEMBER', departmentId: department.id }, ...grants[key]] }
  }
  const ids = Object.values(users).map((user) => user.id)

  const call = async (user: UserKey | null, method: 'GET' | 'PUT' | 'POST', url: string, payload?: object) => {
    const response = await app.inject({ method, url, ...(payload && { payload }), headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) } })
    return { status: response.statusCode, body: response.json() }
  }
  const image = async (data: { scanStatus?: 'CLEAN' | 'PENDING' | 'REJECTED'; visibility?: 'PUBLIC' | 'INTERNAL' } = {}) => {
    const file = await db.storedFile.create({ data: { storageKey: `test/${randomUUID()}`, originalName: 'anh.webp', mimeType: 'image/webp', size: 1, purpose: 'CONTENT_IMAGE', visibility: 'PUBLIC', scanStatus: 'CLEAN', uploadedById: users.board.id, ...data } })
    return `/api/public/files/${file.id}`
  }
  const close = async () => {
    await db.sitePageVersion.deleteMany()
    await db.sitePage.deleteMany()
    await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetType: 'SITE_PAGE' }] } })
    await db.storedFile.deleteMany({ where: { uploadedById: { in: ids } } })
    await db.consentRecord.deleteMany({ where: { subjectId: { in: ids } } })
    await db.user.deleteMany({ where: { id: { in: ids } } })
    await db.department.delete({ where: { id: department.id } })
    await app.close()
  }
  return { users, call, image, close }
}
