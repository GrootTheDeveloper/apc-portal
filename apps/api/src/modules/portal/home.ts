import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict } from '../../lib/errors.js'
import { endOfVnDay } from '../../lib/vnTime.js'
import { type AuthUser, canAccessDepartment, hasRole } from '../auth/rbac.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { seatSelect, toSeat } from '../events/seats.js'
import { memberVisibleWhere, needsNoSeat } from '../events/service.js'
import { surveyOpenWhere } from '../events/survey.service.js'
import { myHandover } from '../handover/service.js'
import { applyWebLevel } from '../privacy/consents.service.js'
import { clubGroupUrl } from '../website/settings.js'

// Các thẻ quanh Bảng tin, gộp một lượt gọi để trang chủ của thành viên mở nhanh.

const DAY = 24 * 60 * 60 * 1000
/** Thẻ hỏi cảm nhận và thẻ giấy xác nhận chỉ hiện trong một tuần. */
const RECENT = 7 * DAY
const NEW_MEMBER = 30 * DAY

const personSelect = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect
const toPerson = (row: { id: string; fullName: string; avatarUrl: string | null }) => ({ id: row.id, name: row.fullName, avatarUrl: row.avatarUrl })

const briefEvent = { id: true, title: true, startAt: true, endAt: true, location: true } satisfies Prisma.EventSelect

/** Sự kiện mình phụ trách đang chờ chốt điểm danh, từ 12 giờ trước tới hết hôm nay. Chưa ghi ai phụ trách thì tính quản lý ban và người tạo. */
async function findHosting(user: AuthUser, now: Date) {
  const managed = user.roles.flatMap((grant) => (grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId ? [grant.departmentId] : []))
  const row = await db.event.findFirst({
    where: {
      status: { in: ['PUBLISHED', 'ENDED'] },
      attendanceFinalizedAt: null,
      postponedAt: null,
      startAt: { gte: new Date(now.getTime() - DAY / 2), lte: endOfVnDay(now) },
      OR: [
        { organizers: { some: { userId: user.id, isLead: true } } },
        { organizers: { none: { isLead: true } }, OR: [{ createdById: user.id }, { departmentId: { in: managed } }] },
      ],
    },
    select: { ...briefEvent, departmentId: true, audience: true, capacity: true, _count: { select: { registrations: { where: { status: 'REGISTERED' } } } } },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
  })
  if (!row) return null
  const { _count, departmentId, audience, capacity, ...event } = row
  // Sự kiện khỏi giữ chỗ: dòng có sẵn là lời báo bận hay lượt điểm danh, không phải số bạn đã giữ chỗ.
  return { ...event, registeredCount: needsNoSeat({ audience, capacity }) ? null : _count.registrations, canManage: canManageEvent(user, departmentId) }
}

const canManageEvent = (user: AuthUser, departmentId: string | null) =>
  hasRole(user, 'BOARD') || (departmentId !== null && canAccessDepartment(user, departmentId))

/** Việc tự đánh dấu thì chưa xong là khi dữ liệu của sự kiện chưa có (cùng cách tính với phần Chuẩn bị). */
const OPEN_AUTO_TASKS: Prisma.DepartmentTaskWhereInput[] = [
  { auto: 'SHOW_CODE', event: { checkInOpenedAt: null, attendanceFinalizedAt: null } },
  { auto: 'FINALIZE', event: { attendanceFinalizedAt: null } },
  { auto: 'RECAP_POST', event: { posts: { none: { status: 'PUBLISHED' } } } },
  { auto: 'SUBMIT_REPORT', event: { papers: { none: { kind: 'REPORT', status: { not: 'RETURNED' } } } } },
]

/** Việc đụng tới ảnh: chụp, quay, viết tin tổng kết. Tính cả từ, để "phông cảnh" không bị nhận nhầm. */
const usesPhotos = ({ title, auto }: { title: string; auto: string | null }) => auto === 'RECAP_POST' || /(?<!\p{L})(ảnh|chụp|quay)(?!\p{L})/iu.test(title.normalize('NFC'))

/** Việc đang nhận. Việc đụng tới ảnh thì kèm tên bạn không muốn lên ảnh, chỉ cho người quản lý sự kiện đó. */
async function findTasks(user: AuthUser) {
  const rows = await db.departmentTask.findMany({
    where: {
      assigneeId: user.id,
      doneAt: null,
      archivedAt: null,
      AND: [
        { OR: [{ eventId: null }, { event: { status: { in: ['DRAFT', 'PUBLISHED', 'ENDED'] } } }] },
        { OR: [{ auto: null }, ...OPEN_AUTO_TASKS] },
      ],
    },
    select: { id: true, title: true, dueAt: true, auto: true, event: { select: { id: true, title: true, departmentId: true } }, department: { select: { name: true } } },
    orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
    take: 5,
  })
  const photoEventId = (row: (typeof rows)[number]) => (row.event && usesPhotos(row) && canManageEvent(user, row.event.departmentId) ? row.event.id : null)
  const noPhoto = await findNoPhoto(rows.flatMap((row) => photoEventId(row) ?? []))
  return rows.map((row) => {
    const { event, department, auto, ...task } = row
    const eventId = photoEventId(row)
    return {
      ...task,
      /** việc tự đánh dấu khi làm xong, không có ô để bấm */
      auto: auto !== null,
      context: event?.title ?? (department && `Ban ${department.name.replace(/^Ban\s+/i, '')}`),
      noPhoto: noPhoto.filter((person) => person.eventId === eventId).map((person) => person.name),
    }
  })
}

/** Lượt giữ chỗ của người sẽ tới: báo bận thì không tính, trừ khi rốt cuộc vẫn có mặt. */
const COMING = { status: 'REGISTERED', NOT: { busyReason: { not: null }, attendanceStatus: { not: 'PRESENT' } } } satisfies Prisma.EventRegistrationWhereInput

/** Người sẽ tới đã dặn không lên ảnh, và thành viên chưa đồng ý (chưa trả lời cũng là không). */
export async function findNoPhoto(eventIds: string[]) {
  if (eventIds.length === 0) return []
  const rows = await db.eventRegistration.findMany({
    where: { eventId: { in: eventIds }, ...COMING, OR: [{ noPhoto: true }, { userId: { not: null } }] },
    select: { eventId: true, noPhoto: true, userId: true, guestFullName: true, user: { select: { fullName: true } } },
    orderBy: { registeredAt: 'asc' },
  })
  const consents = await db.consentRecord.findMany({
    where: { subjectType: 'USER', subjectId: { in: rows.flatMap((row) => row.userId ?? []) }, purpose: 'EVENT_MEDIA', targetType: null, revokedAt: null },
    select: { subjectId: true },
  })
  const agreed = new Set(consents.map((row) => row.subjectId))
  return rows
    .filter((row) => row.noPhoto || (row.userId && !agreed.has(row.userId)))
    .map((row) => ({ eventId: row.eventId, name: row.user?.fullName ?? row.guestFullName ?? '' }))
}

const onboardingState = z.object({ steps: z.array(z.string()).catch([]), mediaAnswered: z.boolean().catch(false), webAnswered: z.boolean().catch(false) })
const readOnboarding = (value: unknown) => onboardingState.safeParse(value).data ?? null

/**
 * Thẻ cho người mới vào Portal: ảnh và Zalo tính từ hồ sơ thật, hai bước còn lại do người dùng bấm. Đủ bước hoặc tài khoản
 * quá 30 ngày thì thôi hiện. Không tính theo ngày vào CLB, vì bạn vào CLB từ lâu cũng có lần đầu mở Portal.
 */
async function findOnboarding(user: AuthUser, now: Date) {
  const row = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      onboarding: true,
      joinedAt: true,
      createdAt: true,
      avatarUrl: true,
      phoneNumber: true,
      skills: true,
      mentor: { select: { ...personSelect, status: true } },
      _count: { select: { eventRegistrations: { where: { attendanceStatus: 'PRESENT' } } } },
      department: {
        select: {
          zaloGroupUrl: true,
          roles: {
            where: { role: 'DEPARTMENT_MANAGER', status: 'ACTIVE', user: { status: 'ACTIVE' }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
            select: { user: { select: personSelect } },
            orderBy: { startsAt: 'asc' },
            take: 1,
          },
        },
      },
    },
  })
  const state = readOnboarding(row.onboarding)
  if (!state || now.getTime() - row.createdAt.getTime() > NEW_MEMBER) return null
  const groupUrl = row.department?.zaloGroupUrl ?? (await clubGroupUrl())
  const steps = [
    ...(groupUrl ? [{ key: 'group' as const, done: state.steps.includes('group') }] : []),
    { key: 'photo' as const, done: row.avatarUrl !== null },
    { key: 'profile' as const, done: Boolean(row.phoneNumber) && Array.isArray(row.skills) && row.skills.length > 0 },
    { key: 'calendar' as const, done: state.steps.includes('calendar') },
  ]
  // Bật ở trang Quyền riêng tư cũng là đã trả lời.
  const mediaAnswered = state.mediaAnswered || (await db.consentRecord.count({ where: { subjectType: 'USER', subjectId: user.id, purpose: 'EVENT_MEDIA' } })) > 0
  const webAnswered = state.webAnswered || (await db.consentRecord.count({ where: { subjectType: 'USER', subjectId: user.id, purpose: 'PUBLIC_NAME', targetType: null } })) > 0
  if (mediaAnswered && webAnswered && steps.every((step) => step.done)) return null
  const manager = row.department?.roles[0]?.user
  return {
    steps,
    groupUrl,
    /** đã đi buổi nào chưa; vào CLB trước khi có tài khoản thì coi như rồi */
    attended: row._count.eventRegistrations > 0 || (row.joinedAt !== null && now.getTime() - row.joinedAt.getTime() > NEW_MEMBER),
    mediaAnswered,
    webAnswered,
    manager: manager && manager.id !== user.id ? toPerson(manager) : null,
    mentor: row.mentor?.status === 'ACTIVE' ? toPerson(row.mentor) : null,
  }
}

export async function getHome(user: AuthUser) {
  const now = new Date()
  const recent = new Date(now.getTime() - RECENT)
  const upcomingWhere = { ...memberVisibleWhere(user), status: 'PUBLISHED', postponedAt: null } satisfies Prisma.EventWhereInput
  const [hosting, next, tasks, upcoming, newMembers, survey, certificate, onboarding, handover] = await Promise.all([
    findHosting(user, now),
    db.event.findFirst({
      where: {
        status: 'PUBLISHED',
        postponedAt: null,
        startAt: { lte: endOfVnDay(now) },
        endAt: { gt: now },
        registrations: { some: { userId: user.id, ...COMING } },
      },
      select: { ...briefEvent, eventType: true },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    }),
    findTasks(user),
    db.event.findMany({
      where: { ...upcomingWhere, startAt: { gt: now } },
      select: seatSelect(user.id),
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      take: 5, // 3 dòng cho khối bên phải, dư 2 cho sự kiện đã có thẻ riêng.
    }),
    db.user.findMany({
      where: { status: 'ACTIVE', memberStatus: 'ACTIVE', id: { not: user.id }, joinedAt: { gte: new Date(now.getTime() - NEW_MEMBER), lte: now } },
      select: { ...personSelect, joinedAt: true, department: { select: { name: true } } },
      orderBy: [{ joinedAt: 'desc' }, { id: 'asc' }],
      take: 3,
    }),
    db.eventRegistration.findFirst({
      where: { ...surveyOpenWhere(user.id, now), surveyAnswered: false, event: { ...surveyOpenWhere(user.id, now).event, endAt: { gte: recent, lte: now } } },
      select: { event: { select: { id: true, title: true } } },
      orderBy: { event: { endAt: 'desc' } },
    }),
    db.certificate.findFirst({
      where: { userId: user.id, revokedAt: null, issuedAt: { gte: recent }, registrationId: { not: null } },
      select: { id: true, registration: { select: { event: { select: { title: true } } } } },
      orderBy: { issuedAt: 'desc' },
    }),
    findOnboarding(user, now),
    myHandover(user),
  ])
  const ticket = next && next.id !== hosting?.id ? next : null
  return {
    hosting,
    next: ticket,
    tasks,
    upcoming: upcoming.filter((row) => row.id !== hosting?.id && row.id !== ticket?.id).slice(0, 3).map((row) => toSeat(row, now)),
    newMembers: newMembers.map((row) => ({ ...toPerson(row), joinedAt: row.joinedAt, departmentName: row.department?.name ?? null })),
    survey: survey?.event ?? null,
    certificate: certificate?.registration ? { id: certificate.id, title: certificate.registration.event.title } : null,
    onboarding,
    handover,
  }
}

const onboardingSchema = z.union([z.strictObject({ step: z.enum(['group', 'calendar']) }), z.strictObject({ eventMedia: z.boolean() }), z.strictObject({ showOnWeb: z.boolean() })])

/** Ghi một bước đã làm, hoặc câu trả lời về đăng ảnh, về hiện tên trên web. Không trả lời thì không có dòng đồng ý nào, tức là không đăng, không hiện. */
export async function saveOnboarding(user: AuthUser, rawInput: unknown) {
  const input = onboardingSchema.parse(rawInput)
  await db.$transaction(async (tx) => {
    // Khóa dòng để hai lần bấm liền nhau không ghi đè bước của nhau hay lưu hai dòng đồng ý.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`
    const { onboarding } = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { onboarding: true } })
    const state = readOnboarding(onboarding)
    if (!state) throw conflict('Phần bắt đầu của bạn đã khép lại rồi. Bạn tải lại trang giúp tụi mình nhé.')
    if ('step' in input) {
      if (!state.steps.includes(input.step)) state.steps.push(input.step)
    } else if ('showOnWeb' in input) {
      await applyWebLevel(tx, user.id, input.showOnWeb ? 'NAME_PHOTO' : 'OFF')
      state.webAnswered = true
    } else {
      const consent = { subjectType: 'USER', subjectId: user.id, purpose: 'EVENT_MEDIA' } as const
      await revokeConsent(tx, consent)
      if (input.eventMedia) await recordConsent(tx, consent)
      state.mediaAnswered = true
    }
    await tx.user.update({ where: { id: user.id }, data: { onboarding: state } })
  })
  return { ok: true }
}
