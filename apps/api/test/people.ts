import { randomUUID } from 'node:crypto'

import type { buildApp } from '../src/app.js'
import { db } from '../src/db/client.js'
import type { Prisma } from '../src/db/generated/client.js'
import type { AuthUser } from '../src/modules/auth/rbac.js'

type Role = 'BOARD' | 'TECH_ADMIN' | 'DEPARTMENT_MANAGER' | null
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

/** Người dùng giả có dòng thật trong database, gọi API qua header `x-test-user`. Gọi trước `app.ready()`. */
export function testPeople(app: ReturnType<typeof buildApp>) {
  const tag = randomUUID().slice(0, 8)
  const users: Record<string, AuthUser> = {}
  const ids: string[] = []
  app.addHook('onRequest', async (request) => {
    request.user = users[String(request.headers['x-test-user'])] ?? null
  })
  return {
    tag,
    ids,
    users,
    async add(key: string, role: Role = null, data: Partial<Prisma.UserUncheckedCreateInput> = {}) {
      const user = await db.user.create({
        data: { username: `${key}-${tag}`, email: `${key}-${tag}@test.local`, passwordHash: 'x', fullName: `Bạn ${key} ${tag}`, status: 'ACTIVE', mustChangePassword: false, ...data },
      })
      ids.push(user.id)
      const departmentId = user.departmentId
      users[key] = { id: user.id, departmentId, roles: [{ role: 'MEMBER', departmentId }, ...(role ? [{ role, departmentId: role === 'DEPARTMENT_MANAGER' ? departmentId : null }] : [])] }
      return user
    },
    call: (key: string | null, method: Method, url: string, payload?: object) =>
      app.inject({ method, url, ...(payload && { payload }), headers: { origin: 'http://localhost:5173', ...(key ? { 'x-test-user': key } : {}) } }),
    async remove() {
      await db.auditLog.deleteMany({ where: { actorId: { in: ids } } })
      await db.consentRecord.deleteMany({ where: { subjectId: { in: ids } } })
      await db.exportFile.deleteMany({ where: { createdById: { in: ids } } })
      await db.userRole.deleteMany({ where: { userId: { in: ids } } })
      await db.user.deleteMany({ where: { id: { in: ids } } })
    },
  }
}

/** Chạy trong một transaction rồi hủy hết, để thử được phần đổi vai và đổi năm của cả CLB. */
export async function rolledBack(check: (tx: Prisma.TransactionClient) => Promise<void>) {
  const rollback = new Error('rollback')
  await db
    .$transaction(
      async (tx) => {
        await check(tx)
        throw rollback
      },
      { timeout: 30_000, maxWait: 10_000 },
    )
    .catch((error: unknown) => {
      if (error !== rollback) throw error
    })
}

/** Ban có quyền riêng theo mã. Nhiều tệp chạy song song cùng cần, nên có rồi thì dùng chung và không tệp nào xóa. */
export async function specialDepartment(code: 'truyen-thong' | 'nhan-su', name: string) {
  const { id } = await db.department.upsert({ where: { code }, update: {}, create: { code, name } })
  return id
}
