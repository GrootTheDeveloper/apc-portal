import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { activeRoleWhere } from '../accounts/privileged.js'

// Nhóm người nhận của thư tự soạn. Người nộp đơn và người giữ chỗ chỉ để lại email cho đúng việc đó, nên thư gửi họ luôn gắn với
// một đợt tuyển hoặc một buổi, và cuối thư nói rõ vì sao họ nhận được.

const id = z.string().min(1).max(64)
export const audienceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('MEMBERS'), who: z.enum(['ALL', 'MANAGERS', 'BOARD']) }),
  z.strictObject({ kind: z.literal('DEPARTMENTS'), departmentIds: z.array(id).min(1, 'Bạn chọn ít nhất một ban nhé.').max(50) }),
  z.strictObject({ kind: z.literal('APPLICANTS'), roundId: id, group: z.enum(['ALL', 'OPEN', 'ACCEPTED', 'WAITLISTED', 'REJECTED']) }),
  z.strictObject({ kind: z.literal('EVENT'), eventId: id }),
])
export type Audience = z.infer<typeof audienceSchema>

export type Person = { name: string; email: string }

/** Đang sinh hoạt và tài khoản chưa bị khóa hay ngừng; người chưa vào Portal lần nào vẫn nhận thư. */
const reachable = { memberStatus: 'ACTIVE', status: { in: ['ACTIVE', 'PENDING_ACTIVATION'] } } satisfies Prisma.UserWhereInput

function memberWhere(audience: Extract<Audience, { kind: 'MEMBERS' | 'DEPARTMENTS' }>, now: Date): Prisma.UserWhereInput {
  if (audience.kind === 'DEPARTMENTS') return { ...reachable, departmentId: { in: audience.departmentIds } }
  if (audience.who === 'ALL') return reachable
  return { ...reachable, roles: { some: { role: audience.who === 'BOARD' ? 'BOARD' : 'DEPARTMENT_MANAGER', ...activeRoleWhere(now) } } }
}

/** Kết quả đã chốt mà chưa báo thì vẫn tính là chưa có kết quả, để thư không báo trước thay người phụ trách. */
function applicantWhere({ roundId, group }: Extract<Audience, { kind: 'APPLICANTS' }>): Prisma.MembershipApplicationWhereInput {
  const base = { recruitmentRoundId: roundId, status: { not: 'WITHDRAWN' } } satisfies Prisma.MembershipApplicationWhereInput
  if (group === 'ALL') return base
  if (group === 'OPEN') return { ...base, resultNotifiedAt: null }
  return { ...base, status: group, resultNotifiedAt: { not: null } }
}

const seatWhere = (eventId: string) => ({ eventId, status: 'REGISTERED' }) satisfies Prisma.EventRegistrationWhereInput

/** Người nhận, mỗi email một lần. `email` chỉ tra đúng một địa chỉ, dùng lúc gửi. */
export async function findRecipients(audience: Audience, email?: string, now = new Date()): Promise<Person[]> {
  const people = await findPeople(audience, email, now)
  return [...new Map(people.map((person) => [person.email.toLowerCase(), person])).values()]
}

async function findPeople(audience: Audience, email: string | undefined, now: Date): Promise<Person[]> {
  if (audience.kind === 'APPLICANTS') {
    const rows = await db.membershipApplication.findMany({
      where: { ...applicantWhere(audience), ...(email ? { applicantEmail: email } : {}) },
      select: { applicantName: true, applicantEmail: true },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    })
    return rows.map((row) => ({ name: row.applicantName, email: row.applicantEmail }))
  }
  if (audience.kind === 'EVENT') {
    const rows = await db.eventRegistration.findMany({
      where: { ...seatWhere(audience.eventId), ...(email ? { OR: [{ guestEmail: email }, { user: { email } }] } : {}) },
      select: { guestFullName: true, guestEmail: true, user: { select: { fullName: true, email: true } } },
      orderBy: [{ registeredAt: 'asc' }, { id: 'asc' }],
    })
    return rows.flatMap(({ user, guestFullName, guestEmail }) => (user ? [{ name: user.fullName, email: user.email }] : guestFullName && guestEmail ? [{ name: guestFullName, email: guestEmail }] : []))
  }
  const rows = await db.user.findMany({
    where: { ...memberWhere(audience, now), ...(email ? { email } : {}) },
    select: { fullName: true, email: true },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
  })
  return rows.map((row) => ({ name: row.fullName, email: row.email }))
}

const WHO_LABEL = { ALL: 'Cả CLB', MANAGERS: 'Các trưởng ban', BOARD: 'Ban Chủ nhiệm' } as const
const GROUP_LABEL = { ALL: 'mọi đơn', OPEN: 'chưa có kết quả', ACCEPTED: 'được nhận', WAITLISTED: 'dự bị', REJECTED: 'không nhận' } as const

/** Tên nhóm để hiện ở danh sách, và câu cuối thư nói vì sao nhận được. `null` khi đợt, buổi hoặc ban không còn. */
export async function describeAudience(audience: Audience): Promise<{ label: string; reason: string } | null> {
  const member = 'Bạn nhận thư này vì là thành viên CLB APC.'
  if (audience.kind === 'MEMBERS') return { label: WHO_LABEL[audience.who], reason: member }
  if (audience.kind === 'DEPARTMENTS') {
    const rows = await db.department.findMany({ where: { id: { in: audience.departmentIds } }, select: { name: true }, orderBy: [{ order: 'asc' }, { name: 'asc' }] })
    return rows.length === 0 ? null : { label: `Ban ${rows.map(({ name }) => name.replace(/^ban /i, '')).join(', ')}`, reason: member }
  }
  if (audience.kind === 'APPLICANTS') {
    const round = await db.recruitmentRound.findUnique({ where: { id: audience.roundId }, select: { title: true } })
    return round && { label: `${round.title}, ${GROUP_LABEL[audience.group]}`, reason: `Bạn nhận thư này vì đã nộp đơn ở ${round.title} của CLB APC.` }
  }
  const event = await db.event.findUnique({ where: { id: audience.eventId }, select: { title: true } })
  return event && { label: `Người giữ chỗ ${event.title}`, reason: `Bạn nhận thư này vì đã giữ chỗ ở ${event.title} của CLB APC.` }
}

/** Những đợt tuyển và buổi có người để gửi, mới nhất trước. */
export async function audienceOptions() {
  const [departments, rounds, events] = await Promise.all([
    db.department.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true }, orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
    db.recruitmentRound.findMany({ where: { applications: { some: {} } }, select: { id: true, title: true }, orderBy: { opensAt: 'desc' }, take: 10 }),
    db.event.findMany({ where: { registrations: { some: { status: 'REGISTERED' } } }, select: { id: true, title: true, startAt: true }, orderBy: { startAt: 'desc' }, take: 30 }),
  ])
  return { departments, rounds, events }
}
