import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { notFound } from '../../lib/errors.js'
import { pageQuery } from '../../lib/pagination.js'
import { type AuthUser, currentUser, hasRole } from '../auth/rbac.js'
import { consentedSubjects } from '../consent/service.js'
import { portalAccessWhere } from '../documents/service.js'
import { CONTEST_TYPE } from './certificates.js'
import { checkInBlocked } from './checkIn.service.js'
import { contestResultOf } from './contest.js'
import { MEETING_OPENS_BEFORE, openMeetingUrl, seatSelect, toSeat } from './seats.js'
import {
  listEventsInMonth,
  listEventsUpcomingFirst,
  memberVisibleWhere,
  needsNoSeat,
  pageOfGroups,
  PORTAL_EVENT_NOT_FOUND_MESSAGE,
} from './service.js'

// Lịch và trang sự kiện của thành viên (E5, PAGE-MEM-04, PAGE-MEM-05).

/** `month` cho lưới tháng, `when` cho hai tab; không truyền gì thì sắp diễn ra trước, đã qua sau. */
const listQuery = pageQuery.extend({
  type: z.string().trim().min(1).max(50).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng này chưa đúng, bạn chọn lại tháng giúp tụi mình nhé.').optional(),
  when: z.enum(['upcoming', 'past']).optional(),
})

/** Như `memberVisibleWhere`, thêm sự kiện đã diễn ra rồi lưu trữ: lịch sử của thành viên không được mất buổi nào. */
function memberReadableWhere(user: AuthUser): Prisma.EventWhereInput {
  const { status = {}, ...scope } = memberVisibleWhere(user)
  return { AND: [scope, { OR: [{ status }, { status: 'ARCHIVED', cancelReason: null }] }] }
}

/**
 * Kết quả điểm danh của người xem. Đã chốt mà chưa ai ghi thì là vắng; NONE là không giữ chỗ và cũng không tới. Buổi khỏi
 * giữ chỗ không ghi vắng ai: dòng chưa điểm danh ở đó chỉ là lời báo bận.
 */
type MyAttendance = 'PRESENT' | 'EXCUSED' | 'ABSENT' | 'NOT_MARKED' | 'NONE'
function myAttendance(mine: { status: string; attendanceStatus: Exclude<MyAttendance, 'NONE'> } | undefined, free: boolean, finalized: boolean): MyAttendance {
  if (mine?.status !== 'REGISTERED') return 'NONE'
  if (mine.attendanceStatus !== 'NOT_MARKED') return mine.attendanceStatus
  if (free) return 'NONE'
  return finalized ? 'ABSENT' : 'NOT_MARKED'
}

const listSelect = (userId: string) =>
  ({
    ...seatSelect(userId),
    slug: true,
    coverImageUrl: true,
    eventType: true,
    onlineUrl: true,
    attendanceFinalizedAt: true,
    department: { select: { name: true } },
    yearProgram: { select: { year: true } },
    registrations: { where: { userId }, select: { status: true, attendanceStatus: true } },
  }) satisfies Prisma.EventSelect

function toListItem(row: Prisma.EventGetPayload<{ select: ReturnType<typeof listSelect> }>) {
  const mine = row.registrations[0]
  const free = needsNoSeat(row)
  return {
    ...toSeat(row),
    slug: row.slug,
    coverImageUrl: row.coverImageUrl,
    eventType: row.eventType,
    status: row.status,
    audience: row.audience,
    isOnline: row.onlineUrl !== null,
    departmentName: row.department?.name ?? null,
    registeredCount: free ? 0 : row._count.registrations,
    /** năm học để xếp nhóm: theo kế hoạch năm nếu có, không thì theo ngày diễn ra */
    year: row.yearProgram?.year ?? schoolYearOf(row.startAt),
    myAttendance: myAttendance(mine, free, row.attendanceFinalizedAt !== null),
  }
}

export async function listPortalEvents(request: FastifyRequest, rawQuery: unknown) {
  const user = currentUser(request)
  const query = listQuery.parse(rawQuery)
  const visible = memberVisibleWhere(user)
  const select = listSelect(user.id)
  const now = new Date()
  const type = query.type ? { eventType: query.type } : {}

  const load = () => {
    if (query.month) return listEventsInMonth(query, query.month, visible, select)
    if (query.when === 'upcoming') {
      return pageOfGroups(query, [{ where: { AND: [visible, type, { status: 'PUBLISHED', postponedAt: null, endAt: { gte: now } }] }, direction: 'asc' }], select)
    }
    if (query.when === 'past') {
      const over: Prisma.EventWhereInput = { OR: [{ status: { in: ['ENDED', 'ARCHIVED'] } }, { status: 'PUBLISHED', postponedAt: null, endAt: { lt: now } }] }
      return pageOfGroups(query, [{ where: { AND: [memberReadableWhere(user), type, over] }, direction: 'desc' }], select)
    }
    return listEventsUpcomingFirst(query, visible, select)
  }
  const result = await load()
  return { ...result, items: result.items.map(toListItem) }
}

const detailSelect = (userId: string) =>
  ({
    ...seatSelect(userId),
    slug: true,
    description: true,
    summary: true,
    agenda: true,
    speaker: true,
    speakerNote: true,
    arriveAt: true,
    bringNote: true,
    publicNote: true,
    albumUrl: true,
    coverImageUrl: true,
    eventType: true,
    onlineUrl: true,
    contactPoint: true,
    cancelReason: true,
    postponeReason: true,
    previousStartAt: true,
    noticeAt: true,
    surveyEnabled: true,
    checkInCode: true,
    resultsPublishedAt: true,
    qualifierStartAt: true,
    qualifierEndAt: true,
    attendanceFinalizedAt: true,
    departmentId: true,
    department: { select: { name: true } },
    organizers: {
      where: { isLead: true, user: { status: 'ACTIVE' } },
      select: { user: { select: { fullName: true, department: { select: { name: true } } } } },
      take: 1,
    },
    registrations: {
      where: { userId },
      select: {
        id: true,
        judgeAccount: true,
        status: true,
        registrationCode: true,
        registeredAt: true,
        cancelledAt: true,
        attendanceStatus: true,
        checkedInAt: true,
        surveyAnswered: true,
        certificates: { where: { revokedAt: null }, select: { id: true }, orderBy: { issuedAt: 'desc' }, take: 1 },
      },
    },
  }) satisfies Prisma.EventSelect

export async function getPortalEvent(request: FastifyRequest, eventId: string) {
  const user = currentUser(request)
  const now = new Date()
  const row = await db.event.findFirst({ where: { AND: [{ id: eventId }, memberReadableWhere(user)] }, select: detailSelect(user.id) })
  if (!row) throw notFound(PORTAL_EVENT_NOT_FOUND_MESSAGE)

  const { registrations, organizers, department, _count, ...event } = row
  const mine = registrations[0]
  const registered = mine?.status === 'REGISTERED'
  const free = needsNoSeat(event)
  const attendance = myAttendance(mine, free, event.attendanceFinalizedAt !== null)
  const over = event.status === 'ENDED' || event.status === 'ARCHIVED' || (event.status === 'PUBLISHED' && !event.postponedAt && event.endAt <= now)
  const host = organizers[0]?.user

  const isContest = event.eventType === CONTEST_TYPE
  const [presentCount, people, documents, contestResult] = await Promise.all([
    over ? db.eventRegistration.count({ where: { eventId, status: 'REGISTERED', attendanceStatus: 'PRESENT' } }) : null,
    event.status === 'CANCELLED' ? null : findPeople(event, user.id, over ? 'present' : free ? 'audience' : 'seats'),
    findDocuments(user, eventId),
    isContest && registered ? contestResultOf(event, mine.id) : null,
  ])
  const running = event.status === 'PUBLISHED' && !event.postponedAt && event.startAt <= now && now < event.endAt

  return {
    ...toSeat(row, now),
    slug: event.slug,
    description: event.description,
    summary: event.summary,
    agenda: event.agenda,
    speaker: event.speaker,
    speakerNote: event.speakerNote,
    arriveAt: event.arriveAt,
    bringNote: event.bringNote,
    publicNote: event.publicNote,
    coverImageUrl: event.coverImageUrl,
    eventType: event.eventType,
    status: event.status,
    audience: event.audience,
    departmentName: department?.name ?? null,
    /** người phụ trách để hỏi; chưa ghi ai thì có đầu mối viết tay */
    host: host ? { name: host.fullName, departmentName: host.department?.name ?? null } : null,
    contactPoint: event.contactPoint,
    capacity: event.capacity,
    registrationOpensAt: event.registrationOpensAt,
    registrationClosesAt: event.registrationClosesAt,
    needsSeat: !free,
    /** buổi khỏi giữ chỗ thì 0: dòng ở đó là lời báo bận hoặc lượt điểm danh */
    registeredCount: free ? 0 : _count.registrations,
    cancelReason: event.cancelReason,
    postponeReason: event.postponeReason,
    // Người giữ chỗ sau khi đổi giờ chỉ biết giờ mới, nhắc giờ cũ chỉ thêm rối.
    previousStartAt: !over && (free || (registered && event.noticeAt && mine.registeredAt < event.noticeAt)) ? event.previousStartAt : null,
    isOnline: event.onlineUrl !== null,
    onlineUrl: openMeetingUrl(event, registered || free, now),
    onlineOpensAt: event.onlineUrl ? new Date(event.startAt.getTime() - MEETING_OPENS_BEFORE) : null,
    myRegistration: mine
      ? {
          status: mine.status,
          registrationCode: registered ? mine.registrationCode : null,
          registeredAt: mine.registeredAt,
          cancelledAt: mine.cancelledAt,
          checkedInAt: attendance === 'PRESENT' ? mine.checkedInAt : null,
        }
      : null,
    myAttendance: attendance,
    /** nhập mã được lúc này: đang diễn ra, hoặc mã đã mở và còn hạn */
    canCheckIn: attendance !== 'PRESENT' && checkInBlocked(event, now) === null && (running || event.checkInCode !== null),
    presentCount,
    audienceCount: people?.audienceCount ?? null,
    attendees: people?.shown ?? [],
    documents,
    albumUrl: over ? event.albumUrl : null,
    askSurvey: over && event.status !== 'ARCHIVED' && event.surveyEnabled && event.audience === 'PUBLIC' && attendance === 'PRESENT' && !mine?.surveyAnswered,
    certificateId: mine?.certificates[0]?.id ?? null,
    /** cuộc thi: vòng sơ loại, tài khoản thi của mình và kết quả sau khi báo */
    contest: isContest ? { qualifierStartAt: event.qualifierStartAt, qualifierEndAt: event.qualifierEndAt, judgeAccount: registered ? mine.judgeAccount : null, result: contestResult } : null,
  }
}

const SHOWN = 5

/**
 * Tối đa 5 người cùng tham gia (khác mình) đang đồng ý công khai tên; ảnh chỉ trả khi có thêm đồng ý ảnh. Sự kiện khỏi giữ
 * chỗ thì lấy trong những người được mời, kèm tổng số. Trước buổi thì bỏ người đã báo bận.
 */
async function findPeople(event: { id: string; audience: string; departmentId: string | null }, viewerId: string, from: 'seats' | 'present' | 'audience') {
  const person = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect
  // Chỉ xét 60 người đầu, đủ để tìm 5 người đồng ý trong một CLB vài chục người
  const take = 60
  let users: Prisma.UserGetPayload<{ select: typeof person }>[]
  let audienceCount: number | null = null
  if (from === 'audience') {
    const invited: Prisma.UserWhereInput = { status: 'ACTIVE', memberStatus: 'ACTIVE', ...(event.audience === 'DEPARTMENT' ? { departmentId: event.departmentId } : {}) }
    ;[users, audienceCount] = await Promise.all([
      db.user.findMany({ where: { ...invited, id: { not: viewerId }, eventRegistrations: { none: { eventId: event.id, busyReason: { not: null } } } }, orderBy: { id: 'asc' }, take, select: person }),
      db.user.count({ where: invited }),
    ])
  } else {
    const rows = await db.eventRegistration.findMany({
      where: {
        eventId: event.id,
        status: 'REGISTERED',
        ...(from === 'present' ? { attendanceStatus: 'PRESENT' } : { busyReason: null }),
        userId: { not: viewerId },
        user: { memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } },
      },
      orderBy: [{ registeredAt: 'asc' }, { id: 'asc' }],
      take,
      select: { user: { select: person } },
    })
    users = rows.flatMap((row) => row.user ?? [])
  }
  const ids = users.map((user) => user.id)
  const [named, pictured] = await Promise.all([consentedSubjects('PUBLIC_NAME', ids), consentedSubjects('PUBLIC_PHOTO', ids)])
  return {
    audienceCount,
    shown: users
      .filter((user) => named.has(user.id))
      .slice(0, SHOWN)
      .map((user) => ({ ...user, avatarUrl: pictured.has(user.id) ? user.avatarUrl : null })),
  }
}

/** Tài liệu gắn với sự kiện mà người xem mở được, theo đúng quyền của kho tài liệu. */
async function findDocuments(user: AuthUser, eventId: string) {
  if (hasRole(user, 'TECH_ADMIN')) return []
  // Cựu thành viên không vào thư viện tài liệu.
  if (await db.user.count({ where: { id: user.id, memberStatus: 'ALUMNI' } })) return []
  const clean = { storedFile: { scanStatus: 'CLEAN' } } satisfies Prisma.DocumentVersionWhereInput
  const rows = await db.document.findMany({
    where: { AND: [portalAccessWhere(user), { eventId }, { OR: [{ linkUrl: { not: null } }, { versions: { some: clean } }] }] },
    select: {
      id: true,
      title: true,
      linkUrl: true,
      createdBy: { select: { fullName: true } },
      versions: { where: clean, orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, storedFile: { select: { mimeType: true } } } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 20,
  })
  return rows.map(({ createdBy, versions, ...document }) => ({
    ...document,
    versionId: versions[0]?.id ?? null,
    mimeType: versions[0]?.storedFile.mimeType ?? null,
    sharedBy: createdBy.fullName,
  }))
}
