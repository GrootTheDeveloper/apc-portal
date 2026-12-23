import type { FastifyRequest } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { rolledBack, testPeople } from '../../../test/people.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { openNextYear } from './rollover.service.js'

// Chỉ một năm được chạy nên phần khép năm thử trong transaction rồi hủy.
const YEAR = 2081
const app = buildApp(loadConfig({ NODE_ENV: 'test' }))
const people = testPeople(app)
const { call, users } = people
let current = 0

type View = { year: number; canOpen: boolean; members: { id: string; choice: string | null }[]; lessons: { total: number; missing: unknown[] }; targets: object }
const view = async () => (await call('board', 'GET', '/admin/years/rollover')).json() as View
const choice = async (key: string) => (await view()).members.find((member) => member.id === users[key]!.id)?.choice

beforeAll(async () => {
  await people.add('board', 'BOARD')
  await people.add('manager', 'DEPARTMENT_MANAGER')
  await people.add('member')
  await people.add('left', null, { memberStatus: 'LEFT' })
  // Tuyển vào đầu năm học mới, trước khi CLB kịp khép năm cũ.
  await people.add('recruit', null, { joinedAt: new Date(`${YEAR + 1}-10-03T00:00:00Z`) })
  await app.ready()
  current = (await view()).year
})
afterAll(async () => {
  await app.close()
  await db.clubYearMember.deleteMany({ where: { userId: { in: people.ids } } })
  await people.remove()
})

describe('sang năm mới', () => {
  it('chưa đăng nhập 401, quản lý ban 403', async () => {
    for (const [method, url] of [['GET', '/admin/years/rollover'], ['PUT', `/admin/years/${current}/rollover/members`], ['POST', `/admin/years/${current}/rollover`]] as const) {
      expect((await call(null, method, url, method === 'GET' ? undefined : {})).statusCode, url).toBe(401)
      expect((await call('manager', method, url, method === 'GET' ? undefined : {})).statusCode, url).toBe(403)
    }
  })

  it('chọn Ở lại rồi mở lại vẫn còn, chọn hai lần không nhân đôi, bỏ chọn được', async () => {
    expect(await choice('member')).toBeNull()
    const url = `/admin/years/${current}/rollover/members`
    for (let turn = 0; turn < 2; turn++) expect((await call('board', 'PUT', url, { userIds: [users.member!.id], stay: true })).statusCode).toBe(200)
    expect(await choice('member')).toBe('STAY')
    expect((await call('board', 'PUT', url, { userIds: [users.member!.id], stay: false })).statusCode).toBe(200)
    expect(await choice('member')).toBeNull()
    expect((await call('board', 'PUT', url, { userIds: [users.left!.id], stay: true })).statusCode).toBe(409)
    expect(await choice('left')).toBeUndefined()
  })

  it('năm không phải năm đang chạy thì 409', async () => {
    const targets = { programs: 10, visits: 200, posts: 40 }
    expect((await call('board', 'POST', '/admin/years/2082/rollover', targets)).statusCode).toBe(409)
    expect((await call('board', 'POST', `/admin/years/${current}/rollover`, { ...targets, programs: -1 })).statusCode).toBe(422)
    await db.clubYear.deleteMany({ where: { startYear: 2082 } })
  })

  it('chưa tới tháng 10 thì chưa mở; mở xong thì khóa năm cũ, chép chỉ tiêu, và bấm lại 409', async () => {
    await rolledBack(async (tx) => {
      await tx.clubYear.updateMany({ where: { status: 'RUNNING' }, data: { status: 'CLOSED' } })
      // Chặn tệp test khác xóa hay khóa dòng người giữa lúc chụp danh sách; khóa sau dòng năm, cùng thứ tự với API, để không chờ chéo.
      await tx.$executeRaw`LOCK TABLE users IN EXCLUSIVE MODE`
      await tx.clubYear.create({ data: { startYear: YEAR, status: 'RUNNING', targetMembers: 20 } })
      const started = new Date(`${YEAR}-11-02T00:00:00Z`)
      await tx.userRole.create({ data: { userId: users.board!.id, role: 'BOARD', position: 'CHAIR', status: 'ACTIVE', startsAt: started, reason: 'test' } })
      const request = { params: { startYear: String(YEAR) }, body: { programs: 11, visits: 240, posts: null }, user: users.board!, ip: '127.0.0.1', headers: {} } as unknown as FastifyRequest

      await expect(openNextYear(tx, request, new Date(`${YEAR + 1}-09-20T00:00:00Z`))).rejects.toMatchObject({ statusCode: 409 })
      const now = new Date(`${YEAR + 1}-10-15T00:00:00Z`)
      expect(await openNextYear(tx, request, now)).toEqual({ closed: YEAR, year: YEAR + 1 })
      const old = await tx.clubYear.findUniqueOrThrow({ where: { startYear: YEAR }, include: { officers: true, members: { select: { userId: true } } } })
      expect(old).toMatchObject({ status: 'CLOSED', lockedAt: now, closedAt: now, finalStats: { members: old.members.length } })
      expect(old.members.map((member) => member.userId)).toContain(users.member!.id)
      expect(old.members.map((member) => member.userId)).not.toContain(users.left!.id)
      expect(old.members.map((member) => member.userId)).not.toContain(users.recruit!.id)
      expect(old.officers.filter((officer) => officer.userId === users.board!.id)).toMatchObject([{ position: 'CHAIR', startsAt: started }])
      expect(await tx.clubYear.findUnique({ where: { startYear: YEAR + 1 } })).toMatchObject({ status: 'RUNNING', targetPrograms: 11, targetVisits: 240, targetPosts: null, targetMembers: 20 })
      await expect(openNextYear(tx, request, now)).rejects.toMatchObject({ statusCode: 409 })
    })
  })
})
