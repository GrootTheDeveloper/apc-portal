import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { EventStatus, Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { buildUniqueSlug, slugify } from '../../lib/ids.js'
import { formatVnd } from '../../lib/money.js'
import { formatVnDateTime } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { canAccessDepartment, currentUser } from '../auth/rbac.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { isEditableStatus, lockEditableEvent } from './prep.service.js'
import { httpUrl, needsNoSeat, optionalText } from './service.js'

// Tổng kết một buổi: ai tới, mọi người thấy sao, dặn lại người làm sau. Góp ý ẩn danh, không trả gì dò ra được người viết.

const MAX_COMMENTS = 200
const PRESENT = { status: 'REGISTERED', attendanceStatus: 'PRESENT' } as const satisfies Prisma.EventRegistrationWhereInput

type Held = { status: EventStatus; startAt: Date; postponedAt: Date | null; cancelledAt: Date | null }

/** Buổi đã diễn ra thì mới có gì để tổng kết: bản nháp, đang hoãn, chưa tới giờ thì chưa; đã hủy thì không. */
function heldState({ status, startAt, postponedAt, cancelledAt }: Held) {
  if (status === 'CANCELLED' || (status === 'ARCHIVED' && cancelledAt)) return 'CANCELLED'
  return status === 'DRAFT' || postponedAt || startAt > new Date() ? 'UPCOMING' : 'HELD'
}

/** Số bạn có mặt, bao nhiêu là thành viên, bao nhiêu chưa từng có mặt ở buổi nào trước đó. Nhận ra người cũ theo tài khoản, email hoặc MSSV. */
async function countPresent(eventId: string, startAt: Date) {
  const rows = await db.eventRegistration.findMany({
    where: { eventId, ...PRESENT },
    select: { userId: true, guestEmail: true, guestStudentId: true, user: { select: { email: true, studentId: true } } },
  })
  if (rows.length === 0) return { present: 0, presentMembers: 0, firstTimers: 0 }
  // Khóa kèm tiền tố để email và MSSV không lẫn nhau.
  const keysOf = (userId: string | null, email: string | null | undefined, studentId: string | null | undefined) =>
    [userId && `u:${userId}`, email && `e:${email.toLowerCase()}`, studentId && `s:${studentId}`].filter((key): key is string => !!key)
  const people = rows.map((row) => ({ userId: row.userId, email: row.user?.email ?? row.guestEmail, studentId: row.user?.studentId ?? row.guestStudentId }))
  const emails = people.flatMap((person) => person.email ?? [])
  const studentIds = people.flatMap((person) => person.studentId ?? [])
  const earlier = await db.eventRegistration.findMany({
    where: {
      ...PRESENT,
      eventId: { not: eventId },
      event: { startAt: { lt: startAt } },
      OR: [
        { userId: { in: people.flatMap((person) => person.userId ?? []) } },
        { guestEmail: { in: emails, mode: 'insensitive' } },
        { guestStudentId: { in: studentIds } },
        // Lần trước đi bằng tài khoản, lần này giữ chỗ như khách.
        { user: { OR: [{ email: { in: emails, mode: 'insensitive' } }, { studentId: { in: studentIds } }] } },
      ],
    },
    select: { userId: true, guestEmail: true, guestStudentId: true, user: { select: { email: true, studentId: true } } },
  })
  const seen = new Set(earlier.flatMap((row) => keysOf(row.userId, row.user?.email ?? row.guestEmail, row.user?.studentId ?? row.guestStudentId)))
  return {
    present: people.length,
    presentMembers: people.filter((person) => person.userId).length,
    firstTimers: people.filter((person) => !keysOf(person.userId, person.email, person.studentId).some((key) => seen.has(key))).length,
  }
}

const findRecap = (client: Prisma.TransactionClient, eventId: string) =>
  client.post.findFirst({
    where: { eventId, status: { not: 'ARCHIVED' } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, status: true, scope: true, slug: true, departmentId: true },
  })

export async function getEventSummary(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const event = await db.event.findUnique({
    where: { id },
    select: {
      title: true,
      status: true,
      audience: true,
      capacity: true,
      startAt: true,
      endAt: true,
      postponedAt: true,
      cancelledAt: true,
      location: true,
      onlineUrl: true,
      clubRole: true,
      surveyEnabled: true,
      attendanceFinalizedAt: true,
      handoverNote: true,
      albumUrl: true,
      dossierUrl: true,
      department: { select: { name: true } },
      organizers: { orderBy: [{ isLead: 'desc' }, { label: 'asc' }, { userId: 'asc' }], select: { label: true, user: { select: { fullName: true } } } },
    },
  })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')

  const certificates = { registration: { eventId: id }, revokedAt: null } satisfies Prisma.CertificateWhereInput
  const [registered, counts, ratings, comments, memberCertificates, guestCertificates, recap] = await Promise.all([
    needsNoSeat(event) ? 0 : db.eventRegistration.count({ where: { eventId: id, status: 'REGISTERED' } }),
    countPresent(id, event.startAt),
    db.surveyResponse.groupBy({ by: ['rating'], where: { eventId: id }, _count: { _all: true } }),
    // Mã của câu trả lời là ngẫu nhiên, nên xếp theo mã thì không lộ thứ tự gửi.
    db.surveyResponse.findMany({ where: { eventId: id, comment: { not: null } }, orderBy: { id: 'asc' }, take: MAX_COMMENTS, select: { comment: true } }),
    db.certificate.count({ where: { ...certificates, userId: { not: null } } }),
    db.certificate.count({ where: { ...certificates, userId: null } }),
    findRecap(db, id),
  ])

  const { onlineUrl, department, organizers, status, capacity: _capacity, postponedAt: _postponedAt, cancelledAt: _cancelledAt, ...rest } = event
  return {
    ...rest,
    state: heldState(event),
    isOnline: onlineUrl !== null,
    departmentName: department?.name ?? null,
    organizers: organizers.map((row) => ({ fullName: row.user.fullName, label: row.label })),
    editable: isEditableStatus(status),
    registered,
    ...counts,
    /** số câu trả lời của từng mức, từ 5 xuống 1 */
    ratings: [5, 4, 3, 2, 1].map((rating) => ratings.find((row) => row.rating === rating)?._count._all ?? 0),
    comments: comments.flatMap((row) => row.comment ?? []),
    certificates: { members: memberCertificates, guests: guestCertificates },
    /** `slug` chỉ có khi bài đang ở trang tin công khai */
    recap: recap && {
      id: recap.id,
      published: recap.status === 'PUBLISHED',
      slug: recap.status === 'PUBLISHED' && recap.scope === 'PUBLIC' ? recap.slug : null,
      canOpen: canAccessDepartment(user, recap.departmentId),
    },
  }
}

const wrapUpSchema = z.object({
  handoverNote: optionalText(2000),
  /** các bản lời dặn trang đang mở đã biết: bản đang lưu không nằm trong đó tức là người khác vừa viết */
  knownNotes: z.array(z.string().trim().max(2000)).max(20).optional(),
  albumUrl: httpUrl('Link ảnh cần bắt đầu bằng http:// hoặc https://.'),
  dossierUrl: httpUrl('Link hồ sơ cần bắt đầu bằng http:// hoặc https://.'),
  clubRole: z.enum(['HOST', 'CO_HOST', 'SUPPORT']).optional(),
  /** dự trù chi, nguyên đồng; null là chưa có */
  budget: z.number().int('Số tiền là số nguyên đồng bạn nhé.').min(0).max(1_000_000_000, 'Dự trù tối đa 1 tỷ đồng, bạn xem lại giúp nhé.').nullish(),
  /** số dự trù trang đang mở nhìn thấy, bắt buộc khi đổi `budget`: khác số đang lưu tức là người khác vừa sửa */
  knownBudget: z.number().nullish(),
})

/** Lời dặn, link ảnh, link hồ sơ, vai trò của CLB, dự trù: sửa được cả khi buổi đã xong. */
export async function saveWrapUp(request: FastifyRequest, id: string, rawBody: unknown) {
  const { clubRole, budget, knownBudget, handoverNote, knownNotes, albumUrl, dossierUrl } = wrapUpSchema.parse(rawBody)
  return db.$transaction(async (tx) => {
    const { updatedAt, handoverNote: current, budget: oldBudget } = await lockEditableEvent(tx, id)
    if (handoverNote !== undefined && knownNotes && !knownNotes.includes(current ?? '')) throw conflict('Có người vừa sửa lời dặn này. Bạn tải lại trang để đọc trước khi viết tiếp nhé.')
    // Gửi lại đúng số đã lưu (rớt mạng rồi bấm lần nữa) thì không có gì đổi.
    if (budget !== undefined && budget !== oldBudget) {
      if (knownBudget !== oldBudget) throw conflict('Có người vừa sửa dự trù này. Bạn tải lại trang để xem số mới trước khi sửa nhé.')
      const shown = (value: number | null) => ({ amount: value === null ? null : formatVnd(value) })
      await audit(
        request,
        { action: AUDIT_ACTIONS.EVENT_BUDGET, targetType: 'EVENT', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { before: shown(oldBudget), after: shown(budget) } },
        tx,
      )
    }
    return tx.event.update({
      where: { id },
      data: {
        ...(handoverNote !== undefined && { handoverNote }),
        ...(albumUrl !== undefined && { albumUrl }),
        ...(dossierUrl !== undefined && { dossierUrl }),
        ...(clubRole && { clubRole }),
        ...(budget !== undefined && { budget }),
        // Form sửa buổi không có các ô này, nên giữ dấu phiên bản để người đang mở form vẫn lưu được.
        updatedAt,
      },
      select: { handoverNote: true, albumUrl: true, dossierUrl: true, clubRole: true },
    })
  })
}

/** Mở bài tổng kết của buổi: có rồi thì trả bài đang có, chưa có thì tạo bản nháp soạn sẵn. Bài thuộc ban của buổi. */
export async function openRecap(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const event = await lockEditableEvent(tx, id)
    if (heldState(event) !== 'HELD') throw conflict('Buổi này chưa diễn ra nên chưa có gì để tổng kết.')
    const existing = await findRecap(tx, id)
    if (existing) {
      if (!canAccessDepartment(user, existing.departmentId)) throw conflict('Tin tổng kết của buổi này đang do người khác viết rồi.')
      return { id: existing.id }
    }
    const present = await tx.eventRegistration.count({ where: { eventId: id, ...PRESENT } })
    const title = `Tổng kết ${event.title}`
    const opening = present > 0 ? `${event.title} đã khép lại với ${present} bạn tham dự.` : `${event.title} đã khép lại.`
    return tx.post.create({
      data: {
        title,
        slug: await buildUniqueSlug(slugify(title), (slug) => tx.post.count({ where: { slug } }).then(Boolean)),
        summary: opening,
        content: `${opening} Cảm ơn mọi người đã tới.`,
        category: 'Chia sẻ',
        eventId: id,
        authorId: user.id,
        departmentId: event.departmentId,
      },
      select: { id: true },
    })
  })
}

const schoolOf = (row: { guestKind: string | null; guestSchool: string | null }) =>
  row.guestKind === 'UMT' ? 'UMT' : row.guestKind === 'WORKING' ? 'Đang đi làm' : (row.guestSchool ?? '')

/** Danh sách người có mặt để nộp trường: đúng năm cột, không kèm email hay số điện thoại. */
export async function exportPresent(request: FastifyRequest, id: string, context: ExportsContext) {
  const event = await db.event.findUnique({ where: { id }, select: { slug: true } })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const rows = await db.eventRegistration.findMany({
    where: { eventId: id, ...PRESENT },
    orderBy: [{ checkedInAt: { sort: 'asc', nulls: 'last' } }, { registeredAt: 'asc' }, { id: 'asc' }],
    take: 5000,
    select: {
      checkedInAt: true,
      guestFullName: true,
      guestStudentId: true,
      guestClass: true,
      guestKind: true,
      guestSchool: true,
      user: { select: { fullName: true, studentId: true, className: true } },
    },
  })
  if (rows.length === 0) throw conflict('Chưa có ai được ghi có mặt nên chưa có danh sách để tải.')
  return createExport(
    request,
    {
      kind: 'event',
      filename: `apc-co-mat-${event.slug}.csv`,
      rows: rows.map(({ user, ...row }) => ({
        'Họ và tên': user?.fullName ?? row.guestFullName ?? '',
        MSSV: user?.studentId ?? row.guestStudentId ?? '',
        Lớp: user?.className ?? row.guestClass ?? '',
        Trường: user ? 'UMT' : schoolOf(row),
        'Giờ vào': row.checkedInAt ? formatVnDateTime(row.checkedInAt) : '',
      })),
    },
    context,
  )
}
