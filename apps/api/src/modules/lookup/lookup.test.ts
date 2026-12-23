import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { formatCode, publicCode } from '../../lib/ids.js'
import { formatVnDay, formatVnTime } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS } from '../audit/service.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { EMAIL_TEMPLATES } from '../email/templates.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR)

let roundId: string
let eventId: string
let wantedId: string
let givenId: string
const people: { id: string; shareCode: string }[] = []

let ip = 0
const post = (url: string, payload: Record<string, unknown>, headers: Record<string, string> = { origin: config.WEB_URL }) =>
  app.inject({ method: 'POST', url, payload, headers, remoteAddress: `10.77.0.${(ip += 1)}` })

let count = 0
/** Một đơn ở đúng trạng thái cần thử, tạo thẳng trong database. */
async function application(data: Partial<Prisma.MembershipApplicationUncheckedCreateInput> = {}) {
  count += 1
  const row = await db.membershipApplication.create({
    data: {
      profileCode: publicCode(),
      recruitmentRoundId: roundId,
      applicantName: 'Lê Ngọc Hân',
      applicantEmail: `han${count}-${tag}@st.umt.edu.vn`,
      studentId: `LK${count}${tag}`,
      desiredDepartmentId: wantedId,
      ...data,
    },
  })
  return { id: row.id, key: { email: row.applicantEmail, code: row.profileCode } }
}

const interview = (applicationId: string, data: Partial<Prisma.InterviewUncheckedCreateInput> = {}) =>
  db.interview.create({
    data: {
      applicationId,
      startAt: inHours(24),
      endAt: inHours(24.5),
      mode: 'ONLINE',
      onlineUrl: 'https://meet.example.com/phong-van',
      invitedAt: new Date(),
      createdById: people[0]!.id,
      assessments: { create: people.map(({ id }) => ({ interviewerId: id, recommendation: 'YES' as const, comment: 'Nhận xét kín' })) },
      ...data,
    },
  })

beforeAll(async () => {
  await app.ready()
  for (const name of ['Nguyễn Minh Anh', 'Phạm An Khang']) {
    people.push(
      (await db.user.create({
        data: { username: `lk-${people.length}-${tag}`, email: `lk-${people.length}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: name, status: 'ACTIVE', shareCode: `lk${people.length}${tag}`, avatarUrl: '/api/portal/files/khong-co' },
        select: { id: true, shareCode: true },
      })) as { id: string; shareCode: string },
    )
  }
  wantedId = (await db.department.create({ data: { name: 'Truyền thông', code: `lk-tt-${tag}` } })).id
  givenId = (await db.department.create({ data: { name: 'Nhân sự', code: `lk-ns-${tag}` } })).id
  roundId = (
    await db.recruitmentRound.create({
      data: {
        title: 'Đợt thử',
        slug: `lk-${tag}`,
        description: 'Đợt tuyển để thử',
        status: 'OPEN',
        opensAt: inHours(-24),
        closesAt: inHours(48),
        resultsBy: inHours(96),
        replyDueAt: inHours(120),
        firstMeetingAt: inHours(240),
        createdById: people[0]!.id,
      },
    })
  ).id
  eventId = (
    await db.event.create({
      data: {
        title: 'Workshop thử vé',
        slug: `lk-${tag}`,
        description: 'Buổi để thử vé',
        eventType: 'Workshop',
        status: 'PUBLISHED',
        startAt: inHours(24),
        endAt: inHours(26),
        previousStartAt: inHours(23.5),
        location: 'Phòng 502',
        onlineUrl: 'https://meet.example.com/buoi',
        groupUrl: 'https://zalo.me/g/thu',
        allowGuestRegistration: true,
        createdById: people[0]!.id,
      },
    })
  ).id
})

afterAll(async () => {
  const applications = (await db.membershipApplication.findMany({ where: { recruitmentRoundId: roundId }, select: { id: true } })).map((row) => row.id)
  await db.auditLog.deleteMany({ where: { targetId: { in: applications } } })
  await db.notificationDelivery.deleteMany({ where: { recipient: { contains: tag } } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.delete({ where: { id: roundId } })
  await db.certificate.deleteMany({ where: { registration: { eventId } } })
  await db.eventRegistration.deleteMany({ where: { eventId } })
  await db.event.delete({ where: { id: eventId } })
  await db.department.deleteMany({ where: { id: { in: [wantedId, givenId] } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: people.map(({ id }) => id) } } })
  await db.user.deleteMany({ where: { id: { in: people.map(({ id }) => id) } } })
  await app.close()
})

describe('POST /public/lookup', () => {
  it('nhận mã chép nguyên từ màn hình, có dấu cách hoặc gạch', async () => {
    const { key } = await application()
    for (const code of [formatCode(key.code), key.code.toLowerCase().replace(/(.{4})(?=.)/g, '$1-')]) {
      const res = await post('/public/lookup', { email: ` ${key.email.toUpperCase()} `, code })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toMatchObject({ kind: 'APPLICATION', profileCode: key.code, status: 'NEW', roundOpen: true, departmentName: 'Truyền thông', interview: null })
    }
  })

  it('từ chối: sai mã, sai email cùng một câu 404; bỏ trống 422; thiếu Origin 403', async () => {
    const { key } = await application()
    const wrongCode = await post('/public/lookup', { ...key, code: publicCode() })
    const wrongEmail = await post('/public/lookup', { ...key, email: `khac-${tag}@st.umt.edu.vn` })
    expect([wrongCode.statusCode, wrongEmail.statusCode]).toEqual([404, 404])
    expect(wrongCode.json()).toEqual(wrongEmail.json())
    expect((await post('/public/lookup', { email: key.email, code: ' - ' })).statusCode).toBe(422)
    expect((await post('/public/lookup', key, {})).statusCode).toBe(403)
  })

  it('đã chốt mà chưa báo: không lộ quyết định, ban nhận hay hạn trả lời (REC-18)', async () => {
    const { key } = await application({ status: 'INTERVIEW', decision: 'ACCEPT', decidedDepartmentId: givenId, decidedAt: new Date(), replyDueAt: inHours(10), internalNote: 'Ghi chú kín' })
    const res = await post('/public/lookup', key)
    expect(res.json()).toMatchObject({ status: 'INTERVIEW', departmentName: 'Truyền thông', replyDueAt: null, offerReply: null })
    expect(res.body).not.toMatch(/decision|decided|ACCEPT|Nhân sự|Ghi chú kín/)
  })

  it('lịch hẹn: có tên gọi người phỏng vấn, không có phiếu; ảnh chỉ khi bạn ấy đồng ý; chưa nhắn mời thì chưa hiện', async () => {
    const { id, key } = await application({ status: 'INTERVIEW' })
    const row = await interview(id, { invitedAt: null })
    expect((await post('/public/lookup', key)).json().interview).toBeNull()

    await db.interview.update({ where: { id: row.id }, data: { invitedAt: new Date() } })
    const consent = (purpose: 'PUBLIC_NAME' | 'PUBLIC_PHOTO') => ({ subjectType: 'USER' as const, subjectId: people[0]!.id, purpose })
    await recordConsent(db, consent('PUBLIC_NAME'))
    await recordConsent(db, consent('PUBLIC_PHOTO'))
    const photos = async () => {
      const res = await post('/public/lookup', key)
      expect(res.body).not.toMatch(/Nhận xét kín|recommendation|Nguyễn Minh Anh/)
      return Object.fromEntries((res.json().interview.interviewers as { name: string; photoUrl: string | null }[]).map((person) => [person.name, person.photoUrl]))
    }
    expect(await photos()).toEqual({ 'Minh Anh': `/api/public/members/${people[0]!.shareCode}/avatar`, 'An Khang': null })
    await revokeConsent(db, consent('PUBLIC_PHOTO'))
    expect(await photos()).toEqual({ 'Minh Anh': null, 'An Khang': null })
  })

  it('vé: nhóm Zalo và link họp chỉ trả khi còn giữ chỗ; có giờ cũ và mã giấy', async () => {
    const guest = { email: `khach-${tag}@example.com`, code: publicCode() }
    const row = await db.eventRegistration.create({ data: { eventId, guestFullName: 'Khách Thử', guestEmail: guest.email, registrationCode: guest.code } })
    const seated = (await post('/public/lookup', { ...guest, code: formatCode(guest.code) })).json()
    expect(seated).toMatchObject({ kind: 'TICKET', status: 'REGISTERED', certificateCode: null, event: { groupUrl: 'https://zalo.me/g/thu', onlineUrl: 'https://meet.example.com/buoi' } })
    // Giờ cũ chỉ nhắc cho người đã giữ chỗ trước lúc đổi giờ.
    expect(seated.event.previousStartAt).toBeNull()
    await db.event.update({ where: { id: eventId }, data: { noticeAt: new Date() } })
    expect((await post('/public/lookup', guest)).json().event.previousStartAt).not.toBeNull()

    const certificate = await db.certificate.create({ data: { code: publicCode(), kind: 'ATTENDANCE', registrationId: row.id, recipientName: 'Khách Thử', content: {} } })
    expect((await post('/public/lookup', guest)).json().certificateCode).toBe(certificate.code)
    await db.certificate.update({ where: { id: certificate.id }, data: { revokedAt: new Date() } })
    expect((await post('/public/lookup', guest)).json().certificateCode).toBeNull()

    const cancelled = (await post('/public/event-registrations/cancel', { ...guest, code: formatCode(guest.code) })).json()
    expect(cancelled).toMatchObject({ status: 'CANCELLED', event: { groupUrl: null, onlineUrl: null } })
  })
})

describe('POST /public/applications/reply', () => {
  const reply = (key: object, answer: string) => post('/public/applications/reply', { ...key, reply: answer })

  it('nhận lời: ghi một lần, gửi lại cùng câu vẫn 200, đổi câu thì 409; nhật ký không có mã', async () => {
    const { id, key } = await application({ status: 'ACCEPTED', decidedDepartmentId: givenId })
    const [first, second] = await Promise.all([reply(key, 'JOIN'), reply(key, 'JOIN')])
    expect([first.statusCode, second.statusCode]).toEqual([200, 200])
    expect(first.json()).toMatchObject({ status: 'ACCEPTED', offerReply: 'JOIN', departmentName: 'Nhân sự' })
    expect((await reply(key, 'DECLINE')).statusCode).toBe(409)
    expect(await db.membershipApplication.findUniqueOrThrow({ where: { id } })).toMatchObject({ offerReply: 'JOIN', offerRepliedById: null })
    const logs = await db.auditLog.findMany({ where: { targetId: id, action: AUDIT_ACTIONS.APPLICATION_REPLY } })
    expect(logs).toHaveLength(1)
    expect(JSON.stringify(logs)).not.toContain(key.code)
  })

  it('từ chối: chưa có lời mời 409, quá hạn 409, sai mã 404, câu trả lời lạ 422', async () => {
    const waiting = await application({ status: 'WAITLISTED' })
    expect((await reply(waiting.key, 'JOIN')).statusCode).toBe(409)
    const late = await application({ status: 'ACCEPTED', replyDueAt: inHours(-1) })
    expect((await reply(late.key, 'JOIN')).json().message).toContain('qua hạn')
    expect((await db.membershipApplication.findUniqueOrThrow({ where: { id: late.id } })).offerReply).toBeNull()
    expect((await reply({ ...late.key, code: publicCode() }, 'JOIN')).statusCode).toBe(404)
    expect((await reply(late.key, 'MAYBE')).statusCode).toBe(422)
  })

  it('đã có tài khoản thì tính là đã nhận lời', async () => {
    const { key } = await application({ status: 'ACCEPTED', convertedUserId: people[1]!.id })
    expect((await post('/public/lookup', key)).json().offerReply).toBe('JOIN')
    expect((await reply(key, 'DECLINE')).statusCode).toBe(409)
  })
})

describe('POST /public/applications/withdraw', () => {
  it('đang dự bị vẫn rút được; lịch hẹn sắp tới được trả lại', async () => {
    const waiting = await application({ status: 'WAITLISTED' })
    expect((await post('/public/applications/withdraw', waiting.key)).json()).toMatchObject({ status: 'WITHDRAWN', canWithdraw: false })

    const invited = await application({ status: 'INTERVIEW' })
    const row = await interview(invited.id)
    expect((await post('/public/applications/withdraw', invited.key)).json()).toMatchObject({ status: 'WITHDRAWN', interview: null })
    expect((await db.interview.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('CANCELLED')
  })

  it('đã báo kết quả thì 409 và giữ nguyên', async () => {
    const { id, key } = await application({ status: 'REJECTED' })
    expect((await post('/public/applications/withdraw', key)).statusCode).toBe(409)
    expect((await db.membershipApplication.findUniqueOrThrow({ where: { id } })).status).toBe('REJECTED')
  })
})

describe('thư tuyển', () => {
  const mail = async (data: Parameters<typeof application>[0], withInterview?: Partial<Prisma.InterviewUncheckedCreateInput>) => {
    const row = await application(data)
    if (withInterview) await interview(row.id, withInterview)
    const email = await EMAIL_TEMPLATES.APPLICATION_STATUS(row.id)
    // Bản chữ thuần đủ mọi link có trong thư, và không link nào mang mã hay email.
    const links = [...email!.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]!.replaceAll('&#38;', '&'))
    for (const link of links) {
      expect(email!.text).toContain(link)
      expect(link).not.toContain(row.key.code)
    }
    return { ...email!, code: formatCode(row.key.code), links }
  }

  it('mời phỏng vấn: có giờ, nơi, người gặp và link thêm lịch; chưa có giờ thì nói sẽ nhắn', async () => {
    const startAt = inHours(24)
    const email = await mail({ status: 'INTERVIEW' }, { startAt, endAt: new Date(startAt.getTime() + HOUR / 2), mode: 'IN_PERSON', location: 'Phòng 502, tòa nhà Sáng tạo' })
    expect(email.subject).toBe('[APC] Mời bạn phỏng vấn')
    expect(email.text).toContain(`${formatVnTime(startAt)} ${formatVnDay(startAt)}, Phòng 502, tòa nhà Sáng tạo`)
    expect(email.text).toContain(email.code)
    expect(email.text).toMatch(/cùng .*(Minh Anh|An Khang) và /)
    expect(email.links.some((link) => link.startsWith('https://calendar.google.com/'))).toBe(true)
    expect((await mail({ status: 'INTERVIEW' })).text).toContain('sẽ nhắn Zalo để hẹn giờ')
  })

  it('đậu, chưa đậu, dự bị: đúng tiêu đề và lời', async () => {
    const accepted = await mail({ status: 'ACCEPTED', decidedDepartmentId: givenId })
    expect(accepted.subject).toBe('[APC] Chúc mừng Hân, bạn đã đậu vào APC!')
    expect(accepted.text).toContain('ở Ban Nhân sự')
    const { replyDueAt } = await db.recruitmentRound.findUniqueOrThrow({ where: { id: roundId } })
    expect(accepted.text).toContain(`trước ${formatVnDay(replyDueAt!)}`)
    expect((await mail({ status: 'REJECTED' })).subject).toBe('[APC] Kết quả đơn vào APC')
    expect((await mail({ status: 'WAITLISTED' })).text).toContain('danh sách dự bị')
  })

  it('tên có link không thành link trong thư', async () => {
    for (const status of ['NEW', 'INTERVIEW', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'] as const) {
      const email = await mail({ status, applicantName: 'Nhận quà https://evil.example/qua' })
      for (const part of [email.subject, email.text, email.html]) expect(part).not.toMatch(/evil\.example|\/\/evil/)
    }
  })

  it('tên người nộp được thoát ký tự trong bản HTML', async () => {
    const email = await mail({ status: 'REJECTED', applicantName: 'Bạn <img/src=x>' })
    expect(email.html).toContain('&#60;img/src=x&#62;')
    expect(email.html).not.toContain('<img/src=x>')
  })
})
