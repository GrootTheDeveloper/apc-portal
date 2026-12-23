import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { publicCode } from '../../lib/ids.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const DAY = 86_400_000
const days = (count: number) => new Date(Date.now() + count * DAY)

let deptA: string
let deptB: string
let outside: string
let roundId: string
/** đợt chưa đặt buổi đầu tiên, hạn trả lời */
let bareRoundId: string
const users: Record<'board' | 'manager', { id: string; token: string }> = {} as never
const newUserIds: string[] = []

const call = (who: keyof typeof users | null, method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({ method, url, headers: { origin: config.WEB_URL }, ...(who ? { cookies: { [SESSION_COOKIE]: users[who].token } } : {}), ...(payload ? { payload } : {}) })

let count = 0
function apply(data: Partial<Prisma.MembershipApplicationUncheckedCreateInput> = {}) {
  count += 1
  return db.membershipApplication.create({
    data: {
      profileCode: publicCode(),
      recruitmentRoundId: roundId,
      applicantName: `Ứng viên Số${count}`,
      applicantEmail: `kq-${count}-${tag}@test.local`,
      studentId: `K${count}-${tag}`,
      desiredDepartmentId: deptA,
      phoneNumber: '0900000188',
      status: 'INTERVIEW',
      ...data,
    },
  })
}
const read = (id: string) => db.membershipApplication.findUniqueOrThrow({ where: { id } })
const steps = async (id: string) => (await db.applicationStatusHistory.findMany({ where: { applicationId: id }, orderBy: { changedAt: 'asc' } })).map(({ fromStatus, toStatus }) => `${fromStatus}>${toStatus}`)
const emails = (id: string) => db.notificationDelivery.count({ where: { refType: 'APPLICATION', refId: id, type: 'APPLICATION_RESULT' } })

type Pick = { id: string; decision: 'ACCEPT' | 'WAITLIST' | 'REJECT'; departmentId?: string | null }
async function decide(picks: Pick[], { who = 'board' as keyof typeof users | null, round = roundId, ...extra }: { who?: keyof typeof users | null; round?: string; firstMeetingAt?: string; replyDueAt?: string } = {}) {
  const items = await Promise.all(picks.map(async ({ id, ...pick }) => ({ applicationId: id, updatedAt: (await read(id)).updatedAt.toISOString(), departmentId: pick.decision === 'ACCEPT' ? deptA : null, ...pick })))
  return call(who, 'POST', `/admin/recruitment/${round}/decisions`, { items, ...extra })
}
/** Gọi một việc của đơn với mốc cập nhật mới nhất. */
async function act(who: keyof typeof users | null, id: string, action: 'result-notified' | 'reply' | 'correct-result' | 'convert', body: object = {}) {
  const { updatedAt, recruitmentRoundId } = await read(id)
  return call(who, 'POST', `/admin/recruitment/${recruitmentRoundId}/applications/${id}/${action}`, { updatedAt: updatedAt.toISOString(), ...body })
}
const message = (who: keyof typeof users | null, id: string, kind: string, round = roundId) => call(who, 'GET', `/admin/recruitment/${round}/applications/${id}/message?kind=${kind}`)

beforeAll(async () => {
  await app.ready()
  const department = async (code: string) => (await db.department.create({ data: { name: `Mảng ${code} ${tag}`, code: `kq-${code}-${tag}` } })).id
  deptA = await department('a')
  deptB = await department('b')
  outside = await department('c')
  for (const [name, grant] of [['board', { role: 'BOARD' as const }], ['manager', { role: 'DEPARTMENT_MANAGER' as const, departmentId: deptA }]] as const) {
    const user = await db.user.create({
      data: {
        username: `kq-${name}-${tag}`, email: `kq-${name}-${tag}@test.local`, fullName: `Người ${name}`, passwordHash: 'dummy', status: 'ACTIVE', mustChangePassword: false,
        roles: { create: { ...grant, status: 'ACTIVE', startsAt: days(-1), reason: 'test' } },
      },
    })
    const { token } = await createSession(user.id, { ipAddress: '127.0.0.1', userAgent: 'test' })
    users[name] = { id: user.id, token: name === 'board' ? await passTwoFactor(token) : token }
  }
  const round = async (slug: string, dates: object) =>
    (
      await db.recruitmentRound.create({
        data: { title: `Đợt ${slug}`, slug: `${slug}-${tag}`, description: 'Đợt để thử', status: 'OPEN', opensAt: days(-3), closesAt: days(3), createdById: users.board.id, departments: { connect: [{ id: deptA }, { id: deptB }] }, ...dates },
      })
    ).id
  roundId = await round('kq', { firstMeetingAt: days(12), replyDueAt: days(8) })
  bareRoundId = await round('kq-trong', {})
})

afterAll(async () => {
  const rounds = { recruitmentRoundId: { in: [roundId, bareRoundId] } }
  const ids = (await db.membershipApplication.findMany({ where: rounds, select: { id: true } })).map(({ id }) => id)
  const userIds = [...Object.values(users).map(({ id }) => id), ...newUserIds]
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: [...ids, ...userIds] } }, { actorId: { in: userIds } }] } })
  await db.notificationDelivery.deleteMany({ where: { refId: { in: ids } } })
  await db.membershipApplication.deleteMany({ where: rounds })
  await db.recruitmentRound.deleteMany({ where: { id: { in: [roundId, bareRoundId] } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: [deptA, deptB, outside] } } })
  await app.close()
})

describe('Chốt kết quả', () => {
  it('chốt nhiều bạn: chỉ ghi kết quả, chưa đổi trạng thái, chưa gửi thư, trang tra cứu chưa lộ', async () => {
    const [yes, wait, no] = [await apply(), await apply(), await apply({ status: 'NEW' })]
    const res = await decide([{ id: yes.id, decision: 'ACCEPT', departmentId: deptB }, { id: wait.id, decision: 'WAITLIST', departmentId: deptA }, { id: no.id, decision: 'REJECT', departmentId: deptA }])
    expect(res.statusCode).toBe(200)
    expect(res.json().waitlisted).toContain(wait.applicantName)

    expect(await read(yes.id)).toMatchObject({ status: 'INTERVIEW', decision: 'ACCEPT', decidedDepartmentId: deptB, decidedById: users.board.id, resultNotifiedAt: null })
    expect(await read(wait.id)).toMatchObject({ status: 'INTERVIEW', decision: 'WAITLIST', decidedDepartmentId: deptA })
    expect(await read(no.id)).toMatchObject({ status: 'NEW', decision: 'REJECT', decidedDepartmentId: null })
    expect(await emails(yes.id)).toBe(0)
    expect(await steps(yes.id)).toEqual([])
    expect(await db.auditLog.count({ where: { targetId: yes.id, action: 'recruitment.finalize' } })).toBe(1)

    const lookup = await call(null, 'POST', '/public/lookup', { email: yes.applicantEmail, code: yes.profileCode })
    expect(lookup.json().status).toBe('INTERVIEW')
    expect(lookup.body).not.toMatch(/decision|decided|resultNotified/)
  })

  it('tất cả hoặc không ai: một đơn vừa bị sửa hay sai bước thì không bạn nào được chốt', async () => {
    const good = await apply()
    const fresh = await apply({ status: 'NEW' })
    const reported = await apply({ status: 'REJECTED', decision: 'REJECT', resultNotifiedAt: new Date() })
    for (const bad of [fresh, reported]) {
      const res = await decide([{ id: good.id, decision: 'ACCEPT' }, { id: bad.id, decision: 'ACCEPT' }])
      expect(res.statusCode).toBe(409)
      expect(res.json().message).toContain(bad.applicantName)
    }
    const stale = await call('board', 'POST', `/admin/recruitment/${roundId}/decisions`, {
      items: [
        { applicationId: good.id, updatedAt: good.updatedAt.toISOString(), decision: 'REJECT' },
        { applicationId: fresh.id, updatedAt: days(-1).toISOString(), decision: 'REJECT' },
      ],
    })
    expect(stale.statusCode).toBe(409)
    expect(await read(good.id)).toMatchObject({ decision: null, updatedAt: good.updatedAt })
  })

  it('nhận thì phải có ban của đợt, buổi đầu tiên và hạn trả lời', async () => {
    const { id } = await apply()
    for (const departmentId of [null, outside]) expect((await decide([{ id, decision: 'ACCEPT', departmentId }])).json().issues[0].path).toEqual(['departmentId'])

    const bare = await apply({ recruitmentRoundId: bareRoundId })
    const picks: Pick[] = [{ id: bare.id, decision: 'ACCEPT' }]
    expect((await decide(picks, { round: bareRoundId })).json().issues[0].path).toEqual(['firstMeetingAt'])
    expect((await decide(picks, { round: bareRoundId, firstMeetingAt: days(9).toISOString(), replyDueAt: days(-2).toISOString() })).json().issues[0].path).toEqual(['replyDueAt'])
    expect(await read(bare.id)).toMatchObject({ decision: null })
    expect((await decide(picks, { round: bareRoundId, firstMeetingAt: days(9).toISOString(), replyDueAt: days(5).toISOString() })).statusCode).toBe(200)
    const round = await db.recruitmentRound.findUniqueOrThrow({ where: { id: bareRoundId } })
    // Hạn trả lời là hết ngày theo giờ Việt Nam.
    expect(round.replyDueAt?.toISOString()).toMatch(/T16:59:59/)
  })

  it('chỉ Ban Chủ nhiệm chốt được; đơn của đợt khác thì 404', async () => {
    const { id } = await apply()
    expect((await decide([{ id, decision: 'REJECT' }], { who: null })).statusCode).toBe(401)
    expect((await decide([{ id, decision: 'REJECT' }], { who: 'manager' })).statusCode).toBe(403)
    expect((await decide([{ id, decision: 'REJECT' }], { round: bareRoundId })).statusCode).toBe(404)
  })
})

describe('Báo kết quả', () => {
  it('báo nhận: đổi trạng thái, chốt hạn trả lời, một thư; bấm lại không gửi thư lần hai', async () => {
    const { id } = await apply()
    await decide([{ id, decision: 'ACCEPT' }])
    expect((await act('manager', id, 'result-notified')).statusCode).toBe(403)
    expect((await act('board', id, 'result-notified')).json()).toMatchObject({ status: 'ACCEPTED' })
    expect((await act('board', id, 'result-notified')).statusCode).toBe(200)
    const { replyDueAt } = await db.recruitmentRound.findUniqueOrThrow({ where: { id: roundId } })
    expect(await read(id)).toMatchObject({ status: 'ACCEPTED', resultNotifiedById: users.board.id, replyDueAt })
    expect(await emails(id)).toBe(1)
    expect(await steps(id)).toEqual(['INTERVIEW>ACCEPTED'])
    // Đã báo thì không chốt lại được nữa.
    expect((await decide([{ id, decision: 'REJECT' }])).statusCode).toBe(409)
  })

  it('trưởng ban nhận không thấy thư kết quả của đơn chưa rõ hay đơn vào ban khác', async () => {
    const outOfScope = [await apply({ desiredDepartmentId: null }), await apply({ desiredDepartmentId: deptB })]
    const own = await apply()
    for (const { id } of [...outOfScope, own]) {
      await decide([{ id, decision: 'ACCEPT' }])
      await act('board', id, 'result-notified')
      expect(await emails(id)).toBe(1)
    }
    const list = await call('manager', 'GET', '/admin/email-deliveries?pageSize=100')
    expect(list.body).toContain(own.applicantEmail)
    for (const { applicantEmail } of outOfScope) expect(list.body).not.toContain(applicantEmail)
  })

  it('không nhận từ đơn mới thì đi qua Đang xét; chưa chốt thì chưa báo được', async () => {
    const { id } = await apply({ status: 'NEW' })
    expect((await act('board', id, 'result-notified')).statusCode).toBe(409)
    await decide([{ id, decision: 'REJECT' }])
    expect((await act('board', id, 'result-notified')).statusCode).toBe(200)
    expect(await steps(id)).toEqual(['NEW>REVIEWING', 'REVIEWING>REJECTED'])
  })

  it('mời bạn dự bị: nhận thì báo lại, đổi ý về dự bị thì giữ lần báo cũ', async () => {
    const { id } = await apply()
    await decide([{ id, decision: 'WAITLIST' }])
    await act('board', id, 'result-notified')
    const first = await read(id)
    expect((await decide([{ id, decision: 'ACCEPT' }])).statusCode).toBe(200)
    expect(await read(id)).toMatchObject({ status: 'WAITLISTED', decision: 'ACCEPT', resultNotifiedAt: null })
    await decide([{ id, decision: 'WAITLIST' }])
    expect((await read(id)).resultNotifiedAt).toEqual(first.resultNotifiedAt)
    await decide([{ id, decision: 'ACCEPT' }])
    expect((await act('board', id, 'result-notified')).json()).toMatchObject({ status: 'ACCEPTED' })
    expect(await emails(id)).toBe(2)
  })

  it('tin soạn sẵn theo kết quả đã chốt, có link và mã đơn; tin nhắc khi chưa trả lời', async () => {
    const { id, profileCode } = await apply()
    expect((await message('board', id, 'result')).statusCode).toBe(409)
    await decide([{ id, decision: 'ACCEPT', departmentId: deptB }])
    const { text } = (await message('board', id, 'result')).json()
    expect(text).toContain(`Ban Mảng b ${tag}`)
    expect(text).toContain(profileCode)
    expect((await message('board', id, 'reminder')).statusCode).toBe(409)
    await act('board', id, 'result-notified')
    expect((await message('board', id, 'reminder')).json().text).toContain(profileCode)
    expect((await message('manager', id, 'result')).statusCode).toBe(403)
    expect((await message('board', id, 'mat-khau')).statusCode).toBe(422)
    expect((await message('board', id, 'result', bareRoundId)).statusCode).toBe(404)
  })
})

describe('Ghi trả lời và tạo tài khoản', () => {
  it('ghi hộ được, gỡ được; đồng ý rồi mới tạo tài khoản, có tài khoản thì khóa câu trả lời', async () => {
    const { id, applicantEmail } = await apply()
    await decide([{ id, decision: 'ACCEPT', departmentId: deptB }])
    expect((await act('board', id, 'reply', { reply: 'JOIN' })).statusCode).toBe(409)
    await act('board', id, 'result-notified')
    expect((await act('manager', id, 'reply', { reply: 'JOIN' })).statusCode).toBe(403)
    expect((await act('board', id, 'reply', { reply: 'DECLINE' })).statusCode).toBe(200)
    expect(await read(id)).toMatchObject({ offerReply: 'DECLINE', offerRepliedById: users.board.id })
    await act('board', id, 'reply', { reply: null })
    expect(await read(id)).toMatchObject({ offerReply: null, offerRepliedAt: null, offerRepliedById: null })
    expect((await act('board', id, 'convert')).statusCode).toBe(409)

    await act('board', id, 'reply', { reply: 'JOIN' })
    const [one, two] = await Promise.all([act('board', id, 'convert'), act('board', id, 'convert')])
    const created = [one!.json(), two!.json()].find((body) => !body.alreadyConverted)
    newUserIds.push(created.user.id)
    expect([one!.json(), two!.json()].filter((body) => body.temporaryPassword)).toHaveLength(1)
    expect(await db.user.findUnique({ where: { id: created.user.id } })).toMatchObject({ email: applicantEmail, departmentId: deptB, phoneNumber: '0900000188', status: 'PENDING_ACTIVATION' })
    expect((await act('board', id, 'reply', { reply: 'DECLINE' })).statusCode).toBe(409)
    expect((await act('board', id, 'correct-result', { decision: 'REJECT', reason: 'Báo nhầm dòng' })).statusCode).toBe(409)
  })
})

describe('Sửa kết quả đã báo', () => {
  it('đổi sang kết quả đúng, đi qua Phỏng vấn, ghi lý do, trả tin đính chính, không tự gửi thư', async () => {
    const { id } = await apply()
    await decide([{ id, decision: 'ACCEPT' }])
    await act('board', id, 'result-notified')
    await act('board', id, 'reply', { reply: 'JOIN' })
    const res = await act('board', id, 'correct-result', { decision: 'WAITLIST', reason: 'Ghi nhầm dòng' })
    expect(res.statusCode).toBe(200)
    expect(res.json().text).toContain('dự bị')
    expect(await read(id)).toMatchObject({ status: 'WAITLISTED', decision: 'WAITLIST', decidedDepartmentId: deptA, offerReply: null, replyDueAt: null })
    expect(await steps(id)).toEqual(['INTERVIEW>ACCEPTED', 'ACCEPTED>INTERVIEW', 'INTERVIEW>WAITLISTED'])
    expect(await emails(id)).toBe(1)
    expect(await db.auditLog.findFirst({ where: { targetId: id, action: 'application.correct_result' } })).toMatchObject({ reason: 'Ghi nhầm dòng', actorId: users.board.id })

    // Đóng hộp khi chưa nhắn: nhắn lại vẫn là tin đính chính. Báo kết quả mới sau đó thì thôi xin lỗi.
    expect(res.json().text).toContain('nhắn nhầm')
    expect((await message('board', id, 'result')).json()).toEqual(res.json())
    await decide([{ id, decision: 'REJECT' }])
    await act('board', id, 'result-notified')
    expect((await message('board', id, 'result')).json().text).not.toContain('nhắn nhầm')
  })

  it('thiếu lý do, kết quả y như cũ, chưa báo, sai người hay sai đợt đều bị chặn', async () => {
    const { id } = await apply()
    const fix = { decision: 'WAITLIST', reason: 'Ghi nhầm dòng' }
    await decide([{ id, decision: 'REJECT' }])
    expect((await act('board', id, 'correct-result', fix)).statusCode).toBe(409)
    await act('board', id, 'result-notified')
    const before = await read(id)
    expect((await act('board', id, 'correct-result', { decision: 'WAITLIST' })).statusCode).toBe(422)
    expect((await act('board', id, 'correct-result', { ...fix, decision: 'REJECT' })).statusCode).toBe(422)
    expect((await act('board', id, 'correct-result', { ...fix, decision: 'ACCEPT' })).json().issues[0].path).toEqual(['departmentId'])
    expect((await act('manager', id, 'correct-result', fix)).statusCode).toBe(403)
    expect((await call('board', 'POST', `/admin/recruitment/${bareRoundId}/applications/${id}/correct-result`, { ...fix, updatedAt: before.updatedAt.toISOString() })).statusCode).toBe(404)
    expect(await read(id)).toEqual(before)
  })
})
