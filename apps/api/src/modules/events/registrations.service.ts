import type { FastifyRequest } from 'fastify'
import { Prisma } from '../../db/generated/client.js'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { notFound } from '../../lib/errors.js'
import { formatVnDateTime } from '../../lib/vnTime.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { idsWith } from '../../lib/searchText.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, hasRole } from '../auth/rbac.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { CONTEST_TYPE } from './certificates.js'

// ─── E6: DANH SÁCH ĐĂNG KÝ (FLOW-16 bước 1-2, EVT-06, PAGE-MGT-EVT-05) ──────────────────────
// Tách khỏi service.ts (E2-E5) theo quy ước "nghiệp vụ phụ tách file theo tên".
// Tìm kiếm theo tên/email gửi qua body POST — không đặt email trên URL vì URL bị ghi log (OPS-11),
// cùng cách làm của danh sách hồ sơ ứng tuyển (R5).

/** Số dòng tối đa của một file xuất danh sách đăng ký (như MAX_EXPORT_APPLICATIONS của R5). */
export const MAX_EXPORT_REGISTRATIONS = 5000

export const registrationsSearchSchema = pageQuery.extend({
  // Trạng thái ĐĂNG KÝ (REGISTERED/CANCELLED), khác trạng thái điểm danh — EVT-13 tách hai nhóm này
  status: z.enum(['REGISTERED', 'CANCELLED']).optional(),
  /** loại người: thành viên, khách học UMT, khách trường khác, khách còn lại */
  who: z.enum(['MEMBER', 'UMT', 'OTHER_SCHOOL', 'GUEST']).optional(),
  attendanceStatus: z.enum(['NOT_MARKED', 'PRESENT', 'EXCUSED', 'ABSENT']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
})

export type RegistrationsSearchInput = z.infer<typeof registrationsSearchSchema>

export type AttendeeKind = NonNullable<RegistrationsSearchInput['who']>

/** Đăng ký cũ chưa hỏi học ở đâu nhưng có MSSV thì là sinh viên UMT. */
export function attendeeKind(row: { userId: string | null; guestKind: string | null; guestStudentId: string | null }): AttendeeKind {
  if (row.userId) return 'MEMBER'
  if (row.guestKind === 'UMT' || (row.guestKind === null && row.guestStudentId)) return 'UMT'
  return row.guestKind === 'OTHER_SCHOOL' ? 'OTHER_SCHOOL' : 'GUEST'
}

/** Cùng cách chia với `attendeeKind`, viết cho database. */
const KIND_WHERE: Record<AttendeeKind, Prisma.EventRegistrationWhereInput> = {
  MEMBER: { userId: { not: null } },
  UMT: { userId: null, OR: [{ guestKind: 'UMT' }, { guestKind: null, guestStudentId: { not: null } }] },
  OTHER_SCHOOL: { userId: null, guestKind: 'OTHER_SCHOOL' },
  GUEST: { userId: null, OR: [{ guestKind: 'WORKING' }, { guestKind: null, guestStudentId: null }] },
}

/** Bộ lọc dùng chung cho danh sách và tệp xuất: cùng bộ lọc trên màn hình phải cho cùng dữ liệu. */
async function registrationsWhere(eventId: string, query: RegistrationsSearchInput): Promise<Prisma.EventRegistrationWhereInput> {
  const where: Prisma.EventRegistrationWhereInput = { eventId, AND: query.who ? [KIND_WHERE[query.who]] : [] }
  if (query.status) where.status = query.status
  if (query.attendanceStatus) where.attendanceStatus = query.attendanceStatus
  if (query.search) {
    // Thành viên lấy tên, email, MSSV từ User, khách từ cột guest*: tìm cả hai nơi (BR-09).
    const { sql } = Prisma
    const text = sql`concat_ws(' ', u."fullName", u.email, u."studentId", t."guestFullName", t."guestEmail", t."guestStudentId")`
    where.id = { in: await idsWith(sql`event_registrations t LEFT JOIN users u ON u.id = t."userId"`, text, query.search) }
  }
  return where
}

/** Một dòng danh sách: tên/email/MSSV đã gỡ khỏi relation (thành viên từ User, khách từ cột guest*). */
const registrationListSelect = {
  id: true,
  status: true,
  attendanceStatus: true,
  registeredAt: true,
  cancelledAt: true,
  checkedInAt: true,
  userId: true,
  user: {
    select: {
      fullName: true,
      email: true,
      studentId: true,
      className: true,
      avatarUrl: true,
      phoneNumber: true,
      showZalo: true,
      departmentId: true,
    },
  },
  guestFullName: true,
  guestEmail: true,
  guestStudentId: true,
  guestKind: true,
  guestClass: true,
  guestSchool: true,
  guestPhone: true,
} satisfies Prisma.EventRegistrationSelect

type RegistrationListRow = Prisma.EventRegistrationGetPayload<{ select: typeof registrationListSelect }>

function toRegistrationItem(row: RegistrationListRow) {
  const { user } = row
  return {
    id: row.id,
    status: row.status,
    attendanceStatus: row.attendanceStatus,
    registeredAt: row.registeredAt,
    cancelledAt: row.cancelledAt,
    attendeeType: user ? ('MEMBER' as const) : ('GUEST' as const),
    kind: attendeeKind(row),
    fullName: user ? user.fullName : row.guestFullName,
    email: user ? user.email : row.guestEmail,
    studentId: user ? user.studentId : row.guestStudentId,
    className: user ? user.className : row.guestClass,
    school: row.guestSchool,
    avatarUrl: user?.avatarUrl ?? null,
  }
}

/** Số của thành viên chỉ trả khi người xem quản lý ban của bạn ấy, hoặc bạn ấy đã bật cho hiện trong danh bạ. */
export function phoneFor(viewer: AuthUser, { user, guestPhone }: { user: { showZalo: boolean; departmentId: string | null; phoneNumber: string | null } | null; guestPhone: string | null }) {
  if (!user) return guestPhone
  return user.showZalo || canAccessDepartment(viewer, user.departmentId) ? user.phoneNumber : null
}

/**
 * Danh sách đăng ký của một sự kiện cho trang quản trị (E6, FLOW-16 bước 1), ai mới giữ chỗ nằm trên. Phạm vi ban đã chặn ở
 * route. Không trả registrationCode: mã chỉ người đăng ký dùng để tra cứu.
 */
export async function listEventRegistrations(eventId: string, rawInput: unknown, viewer: AuthUser) {
  const query = registrationsSearchSchema.parse(rawInput ?? {})

  const event = await db.event.findUnique({ where: { id: eventId }, select: { id: true } })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')

  const where = await registrationsWhere(eventId, query)
  const registered = { eventId, status: 'REGISTERED' as const }
  const countKind = (kind: AttendeeKind) => db.eventRegistration.count({ where: { ...registered, ...KIND_WHERE[kind] } })
  const [items, total, attendance, MEMBER, UMT, OTHER_SCHOOL, GUEST, cancelledCount] = await db.$transaction([
    db.eventRegistration.findMany({
      where,
      orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
      select: registrationListSelect,
      ...pageArgs(query),
    }),
    db.eventRegistration.count({ where }),
    // Tiến độ điểm danh và số trên các viên lọc tính cho cả buổi, không theo trang hay từ khóa đang xem.
    db.eventRegistration.groupBy({
      by: ['attendanceStatus'],
      where: registered,
      orderBy: { attendanceStatus: 'asc' },
      _count: { _all: true },
    }),
    countKind('MEMBER'),
    countKind('UMT'),
    countKind('OTHER_SCHOOL'),
    countKind('GUEST'),
    db.eventRegistration.count({ where: { eventId, status: 'CANCELLED' } }),
  ])
  const attendanceCounts = { NOT_MARKED: 0, PRESENT: 0, EXCUSED: 0, ABSENT: 0 }
  for (const row of attendance) attendanceCounts[row.attendanceStatus] = (row._count as { _all: number })._all
  return {
    ...toPage(items.map((row) => ({ ...toRegistrationItem(row), phone: phoneFor(viewer, row) })), total, query),
    attendanceCounts,
    kindCounts: { MEMBER, UMT, OTHER_SCHOOL, GUEST },
    cancelledCount,
  }
}

/** Email của những người trong danh sách đang lọc, để dán vào ô Bcc. Là lấy dữ liệu ra ngoài nên ghi nhật ký như xuất tệp. */
export async function listRegistrationEmails(request: FastifyRequest, eventId: string, rawInput: unknown) {
  const where = await registrationsWhere(eventId, registrationsSearchSchema.parse(rawInput ?? {}))
  return db.$transaction(async (tx) => {
    const rows = await tx.eventRegistration.findMany({
      where,
      orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
      take: MAX_EXPORT_REGISTRATIONS,
      select: { user: { select: { email: true } }, guestEmail: true },
    })
    const emails = [...new Set(rows.flatMap((row) => row.user?.email ?? row.guestEmail ?? []))]
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.EVENT_EXPORT,
        targetType: 'EVENT',
        targetId: eventId,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { kind: 'emails', count: emails.length },
      },
      tx,
    )
    return { emails }
  })
}

/** Cột thêm trong tệp xuất của cuộc thi. */
const contestExportSelect = {
  user: { select: { ...registrationListSelect.user.select, cohort: true, faculty: true } },
  guestCohort: true,
  guestFaculty: true,
  judgeAccount: true,
  notForPrize: true,
} satisfies Prisma.EventRegistrationSelect

/** Nhãn loại người trong tệp xuất. */
const KIND_LABELS: Record<AttendeeKind, string> = {
  MEMBER: 'Thành viên',
  UMT: 'Khách UMT',
  OTHER_SCHOOL: 'Khách trường khác',
  GUEST: 'Khách',
}

/** Nhãn tiếng Việt của trạng thái điểm danh cho cột CSV (EVT-13). */
export const ATTENDANCE_LABELS: Record<string, string> = {
  NOT_MARKED: 'Chưa điểm danh',
  PRESENT: 'Có mặt',
  EXCUSED: 'Vắng có phép',
  ABSENT: 'Vắng mặt',
}

const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  REGISTERED: 'Đã giữ chỗ',
  CANCELLED: 'Đã hủy',
}

/**
 * Xuất danh sách đăng ký ra CSV (E6, EVT-06, REC-11 cùng cách làm): dựng rows theo bộ lọc đang bật
 * trên màn hình rồi gọi `createExport(...)` của D6 — BOM UTF-8 để Excel mở đúng tiếng Việt, chống
 * chèn công thức, và audit `event.export` ghi sẵn bên trong createExport. File chỉ người tạo tải được
 * (downloaderId = người gọi, kiểm lại ở route tải D6; DATA-09, RP-17).
 */
export async function exportEventRegistrations(
  request: FastifyRequest,
  eventId: string,
  rawInput: unknown,
  user: AuthUser,
  context: ExportsContext,
) {
  const query = registrationsSearchSchema.parse(rawInput ?? {})
  // Route đã chặn bằng requireRole; dòng này để gọi trực tiếp service cũng phải có người đăng nhập.
  if (!hasRole(user, 'DEPARTMENT_MANAGER') && !hasRole(user, 'BOARD')) {
    throw notFound()
  }

  const event = await db.event.findUnique({ where: { id: eventId }, select: { id: true, slug: true, title: true, eventType: true } })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')

  const registrations = await db.eventRegistration.findMany({
    where: await registrationsWhere(eventId, query),
    orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
    take: MAX_EXPORT_REGISTRATIONS,
    select: { ...registrationListSelect, ...contestExportSelect },
  })
  const isContest = event.eventType === CONTEST_TYPE

  const rows: Record<string, unknown>[] = registrations.map((row) => {
    const item = toRegistrationItem(row)
    return {
      'Họ và tên': item.fullName ?? '',
      'Email': item.email ?? '',
      'MSSV': item.studentId ?? '',
      'Lớp': item.className ?? '',
      'Trường': item.kind === 'MEMBER' || item.kind === 'UMT' ? 'UMT' : (item.school ?? ''),
      'Loại': KIND_LABELS[item.kind],
      ...(isContest && {
        'Khóa': (row.user ? row.user.cohort : row.guestCohort) ?? '',
        'Khoa': (row.user ? row.user.faculty : row.guestFaculty) ?? '',
        'Số Zalo': phoneFor(user, row) ?? '',
        'Tài khoản UMTOJ': row.judgeAccount ?? '',
        'Xét giải': row.notForPrize ? 'Không' : 'Có',
      }),
      'Trạng thái giữ chỗ': REGISTRATION_STATUS_LABELS[row.status] ?? row.status,
      'Điểm danh': ATTENDANCE_LABELS[row.attendanceStatus] ?? row.attendanceStatus,
      'Giờ vào': row.checkedInAt ? formatVnDateTime(row.checkedInAt) : '',
      'Giữ chỗ lúc': formatVnDateTime(row.registeredAt),
      'Hủy lúc': row.cancelledAt ? formatVnDateTime(row.cancelledAt) : '',
    }
  })

  return createExport(
    request,
    {
      kind: 'event',
      filename: `apc-dang-ky-${event.slug}.csv`,
      rows,
    },
    context,
  )
}
