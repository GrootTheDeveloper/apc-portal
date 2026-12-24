import { z } from 'zod'

import { Prisma } from '../../db/generated/client.js'
import type { MemberStatus, MemberStatusAction, OfficerPosition, Role } from '../../db/generated/enums.js'
import { db } from '../../db/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, toPage, wholeListQuery } from '../../lib/pagination.js'
import { idsWith } from '../../lib/searchText.js'
import { startOfVnDay, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult, type AuditRequestLike } from '../audit/service.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { SEAT_LABEL } from '../accounts/roles.js'
import { fieldError } from '../auth/password-policy.js'
import { assertInScope, departmentScope, hasRole, type AuthUser } from '../auth/rbac.js'
import { countGroups } from '../contacts/service.js'
import { attendanceSummary, followUpIds } from './attendance.js'
import { memberFields } from './fields.js'
import { memberTimeline } from './timeline.js'

type Actor = AuditRequestLike & { user: AuthUser | null }

const memberFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  departmentId: z.string().trim().optional(),
  role: z.enum(['MEMBER', 'DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'PAUSED', 'LEFT', 'ALUMNI']).optional(),
  /** chỉ những bạn cần hỏi thăm */
  followUp: z.boolean().optional(),
})

const searchMembersSchema = wholeListQuery.extend({
  ...memberFilterSchema.shape,
  /** năm học để tính số buổi có mặt, 2026 là 2026-2027 */
  year: z.number().int().min(2000).max(2100).optional(),
  sort: z.enum(['newest', 'name']).default('newest'),
})

export const updateMemberSchema = z
  .strictObject({
    fullName: memberFields.fullName.optional(),
    studentId: z.preprocess((value) => (value === '' ? null : value), memberFields.studentId.nullish()),
    className: z.preprocess((value) => (value === '' ? null : value), memberFields.className.nullish()),
    cohort: memberFields.cohort,
    faculty: memberFields.faculty,
    major: memberFields.major,
    phoneNumber: memberFields.phoneNumber,
    email: memberFields.email.optional(),
    /** ngày vào CLB, dạng "2025-10-09"; bạn nhập từ danh sách cũ thì chưa có */
    joinedAt: z.iso
      .date('Bạn chọn ngày giúp tụi mình nhé.')
      .refine((day) => day >= '2000-01-01' && day <= vnDay(new Date()), 'Ngày này chưa tới hoặc xa quá, bạn xem lại giúp nhé.')
      .transform(startOfVnDay)
      .nullish(),
    /** người kèm bạn mới */
    mentorId: z.string().trim().min(1).nullish(),
    departmentId: z.string().trim().nullable().optional(),
    reason: z.string({ error: 'Bạn ghi lý do giúp nhé.' }).trim().min(3, 'Bạn ghi lý do giúp nhé, ít nhất 3 ký tự.').max(500, 'Lý do dài tối đa 500 ký tự.'),
    /** `updatedAt` của bản đang xem: khác bản trên server thì 409, không ghi đè (STATE-09). */
    updatedAt: z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' }),
  })
  .refine(({ reason: _reason, updatedAt: _updatedAt, ...fields }) => Object.values(fields).some((value) => value !== undefined), {
    message: 'Bạn chưa đổi thông tin nào.',
  })

/** Bộ lọc dùng chung cho danh sách và xuất CSV: cùng bộ lọc trên màn hình phải cho cùng những người đó. */
export async function membersWhere(user: AuthUser, rawFilter: unknown, now = new Date()): Promise<Prisma.UserWhereInput> {
  const query = memberFilterSchema.parse(rawFilter ?? {})
  const scope = departmentScope(user)
  const where: Prisma.UserWhereInput = {
    AND: [scope, query.departmentId ? { departmentId: query.departmentId } : {}, query.followUp ? { id: { in: await followUpIds(scope, now) } } : {}],
    // Người đã rời và cựu thành viên không còn trong CLB, chỉ hiện khi lọc đúng tình trạng đó.
    memberStatus: query.status ?? { in: ['ACTIVE', 'PAUSED'] },
  }

  if (query.q) where.id = { in: await idsWith(Prisma.sql`users t`, Prisma.sql`concat_ws(' ', t."fullName", t."studentId")`, query.q) }

  // Ai cũng có vai nền MEMBER nên lọc MEMBER là không lọc.
  if (query.role && query.role !== 'MEMBER') where.roles = { some: { role: query.role, ...activeRoleWhere(now) } }

  return where
}

/**
 * Danh sách thành viên (FLOW-13, MEM-06, MEM-07).
 * BOARD: xem toàn bộ thành viên.
 * DEPARTMENT_MANAGER: chỉ xem thành viên thuộc ban của mình.
 */
export async function listMembers(user: AuthUser, input: unknown, now = new Date()) {
  const query = searchMembersSchema.parse(input ?? {})
  const where = await membersWhere(user, input, now)
  const { skip, take } = pageArgs(query)

  const [total, items] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      skip,
      take,
      orderBy: [query.sort === 'name' ? { fullName: 'asc' } : { createdAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        fullName: true,
        studentId: true,
        className: true,
        avatarUrl: true,
        memberStatus: true,
        status: true,
        updatedAt: true,
        department: { select: { id: true, name: true } },
        roles: { where: { ...activeRoleWhere(now), role: { not: 'TESTER' } }, select: { role: true, departmentId: true } },
      },
    }),
  ])

  const attendance = await attendanceSummary(items.map(({ id }) => id), schoolYearRange(query.year ?? schoolYearOf(now)))
  const mapped = items.map(({ status, roles, ...item }) => ({
    ...item,
    accountStatus: status,
    roles: [{ role: 'MEMBER' as Role, departmentId: item.department?.id ?? null }, ...roles],
    /** null khi chưa có buổi nào được tính */
    attendance: attendance.get(item.id) ?? null,
  }))

  return toPage(mapped, total, query)
}

/** Số đếm trên hàng tab và viên lọc của trang danh sách, trong phạm vi ban của người xem. */
export async function countMembers(user: AuthUser, now = new Date()) {
  const [inside, followUp, around] = await Promise.all([
    db.user.count({ where: await membersWhere(user, {}, now) }),
    followUpIds(departmentScope(user), now),
    // Người quanh CLB chỉ Ban Chủ nhiệm xem được.
    hasRole(user, 'BOARD') ? countGroups() : null,
  ])
  return { inside, followUp: followUp.length, ...around }
}

const LEAVING = ['GRADUATE', 'LEAVE', 'EXPEL'] as const satisfies readonly MemberStatusAction[]
const isLeaving = (action: MemberStatusAction) => LEAVING.some((item) => item === action)

/** Tình trạng đang có và các lịch hẹn. `overdue`: đã tới ngày mà tác vụ nền chưa làm được. */
function statusView(memberStatus: MemberStatus, changes: { id: string; action: MemberStatusAction; effectiveAt: Date; returnAt: Date | null; appliedAt: Date | null }[], now: Date) {
  const applied = changes.filter((change) => change.appliedAt)
  const pausedAt = applied.find((change) => change.action === 'PAUSE')?.effectiveAt ?? null
  return {
    pause: memberStatus === 'PAUSED' ? { from: pausedAt, returnAt: applied[0]?.returnAt ?? null } : null,
    leftAt: memberStatus === 'LEFT' || memberStatus === 'ALUMNI' ? (applied.find((change) => isLeaving(change.action))?.effectiveAt ?? null) : null,
    scheduled: changes
      .filter((change) => !change.appliedAt)
      .map(({ id, action, effectiveAt, returnAt }) => ({ id, action, effectiveAt, returnAt, overdue: now.getTime() - effectiveAt.getTime() > OVERDUE_MS }))
      .reverse(),
  }
}

/** Chức danh cao nhất đang giữ; thành viên thường là null. */
function titleOf(roles: { role: Role; status: string; position: OfficerPosition | null }[]) {
  const active = roles.filter((row) => row.status === 'ACTIVE')
  const seat = active.find((row) => row.role === 'BOARD')
  if (seat) return seat.position && seat.position !== 'DEPARTMENT_HEAD' ? SEAT_LABEL[seat.position] : 'Ban Chủ nhiệm'
  return active.some((row) => row.role === 'DEPARTMENT_MANAGER') ? 'Trưởng ban' : null
}

/** Tác vụ nền chạy mỗi giờ, trễ hơn hẳn thì mới là hỏng. */
const OVERDUE_MS = 2 * 60 * 60 * 1000

/**
 * Hồ sơ một thành viên (FLOW-13, PAGE-MGT-MEM-02). Quản lý ban mở thành viên ngoài ban trả 404 (docs/02 §12); ghi chú và lý
 * do nghỉ, rời chỉ trả cho Ban Chủ nhiệm.
 */
export async function getMemberDetail(actor: Actor, id: string, now = new Date()) {
  const user = actor.user
  if (!user) throw notFound()

  const target = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      fullName: true,
      studentId: true,
      email: true,
      contactEmail: true,
      faculty: true,
      major: true,
      cohort: true,
      className: true,
      mentor: { select: { id: true, fullName: true } },
      avatarUrl: true,
      phoneNumber: true,
      showZalo: true,
      skills: true,
      interestAreas: true,
      memberStatus: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      deactivatedAt: true,
      joinedAt: true,
      shareCode: true,
      contact: { select: { doNotContactAt: true } },
      departmentId: true,
      department: { select: { id: true, name: true, code: true, status: true } },
      roles: {
        where: { status: { in: ['ACTIVE', 'PENDING'] }, role: { not: 'TESTER' } },
        select: {
          id: true,
          role: true,
          status: true,
          position: true,
          departmentId: true,
          department: { select: { id: true, name: true } },
          startsAt: true,
          expiresAt: true,
        },
        orderBy: { startsAt: 'desc' },
      },
      eventRegistrations: {
        select: {
          id: true,
          status: true,
          attendanceStatus: true,
          registeredAt: true,
          event: {
            select: {
              id: true,
              title: true,
              startAt: true,
              endAt: true,
              location: true,
              status: true,
            },
          },
        },
        orderBy: { event: { startAt: 'desc' } },
      },
      certificates: {
        where: { revokedAt: null },
        orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }],
        select: { id: true, code: true, kind: true, roleLabel: true, issuedAt: true, registration: { select: { event: { select: { title: true } } } } },
      },
      statusChanges: {
        orderBy: [{ effectiveAt: 'desc' }, { createdAt: 'desc' }],
        select: { id: true, action: true, reasonKind: true, note: true, effectiveAt: true, returnAt: true, appliedAt: true, createdAt: true, createdBy: { select: { fullName: true } } },
      },
    },
  })

  if (!target) throw notFound()

  // Kiểm tra phạm vi ban đối với DEPARTMENT_MANAGER (ngoài ban trả 404)
  assertInScope(user, target.departmentId)

  const board = hasRole(user, 'BOARD')
  const status = statusView(target.memberStatus, target.statusChanges, now)
  const gone = target.memberStatus === 'LEFT' || target.memberStatus === 'ALUMNI'
  const [timeline, name, notes] = await Promise.all([
    memberTimeline({ ...target, leftAt: status.leftAt ?? (gone ? target.deactivatedAt : null), title: titleOf(target.roles) }, now),
    db.consentRecord.findFirst({
      where: { subjectType: 'USER', subjectId: id, purpose: 'PUBLIC_NAME', targetType: null, revokedAt: null },
      orderBy: { grantedAt: 'asc' },
      select: { grantedAt: true },
    }),
    board
      ? db.memberNote.findMany({ where: { userId: id, archivedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], select: { id: true, body: true, createdAt: true, author: { select: { fullName: true } } } })
      : null,
  ])

  return {
    status,
    timeline,
    /** đang hiện ở trang Gương mặt từ ngày nào; chỉ chính chủ bật tắt */
    web: name && { since: name.grantedAt, code: target.shareCode },
    certificates: target.certificates.map(({ registration, ...row }) => ({ ...row, eventTitle: registration?.event.title ?? null })),
    ...(notes && {
      notes: notes.map(({ body, author, ...note }) => ({ ...note, text: body, author: author.fullName })),
      reasons: target.statusChanges
        .filter((change) => change.reasonKind || change.note)
        .map(({ createdBy, returnAt: _returnAt, appliedAt: _appliedAt, ...change }) => ({ ...change, author: createdBy.fullName })),
    }),
    profile: {
      id: target.id,
      fullName: target.fullName,
      studentId: target.studentId,
      // Người đã ra trường hoặc rời CLB: email này chỉ còn để đăng nhập, không hiện ở quản trị.
      email: gone ? null : target.email,
      contactEmail: target.contactEmail ?? null, // QĐ-8: email liên hệ thành viên tự cập nhật
      faculty: target.faculty,
      major: target.major,
      cohort: target.cohort,
      className: target.className,
      mentor: target.mentor,
      avatarUrl: target.avatarUrl,
      // Bạn ấy tắt chia sẻ số thì chỉ Ban Chủ nhiệm thấy.
      phoneNumber: hasRole(user, 'BOARD') || target.showZalo ? target.phoneNumber : null,
      skills: target.skills,
      interestAreas: target.interestAreas,
      accountStatus: target.status,
      createdAt: target.createdAt,
      updatedAt: target.updatedAt,
      deactivatedAt: target.deactivatedAt,
      joinedAt: target.joinedAt,
      doNotContact: !!target.contact?.doNotContactAt,
    },
    organization: {
      department: target.department,
      memberStatus: target.memberStatus,
      roles: [
        {
          id: 'base-member',
          role: 'MEMBER' as const,
          status: 'ACTIVE' as const,
          position: null,
          departmentId: target.department?.id ?? null,
          department: target.department ? { id: target.department.id, name: target.department.name } : null,
          startsAt: target.createdAt,
          expiresAt: null,
        },
        ...target.roles,
      ],
    },
    activity: {
      eventRegistrations: target.eventRegistrations,
    },
  }
}

/**
 * Cập nhật thông tin thành viên (FLOW-13, RP-08, QĐ-8). Chỉ BOARD. Tạm nghỉ, ra trường, rời CLB nằm ở `status.service.ts`.
 */
export async function updateMember(
  actor: Actor,
  id: string,
  rawInput: unknown,
  now = new Date(),
) {
  const { reason, updatedAt, ...fields } = updateMemberSchema.parse(rawInput)

  return db.$transaction(async (tx) => {
    // Khóa dòng để kiểm `updatedAt` và ghi trong cùng một bước (STATE-09).
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`
    const user = await tx.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        email: true,
        studentId: true,
        className: true,
        cohort: true,
        faculty: true,
        major: true,
        phoneNumber: true,
        joinedAt: true,
        mentorId: true,
        departmentId: true,
        memberStatus: true,
        status: true,
        updatedAt: true,
        roles: { where: { status: 'ACTIVE', role: { in: ['BOARD', 'TECH_ADMIN'] } }, select: { id: true } },
      },
    })
    if (!user) throw notFound()
    // RP-05: không tự thao tác trên tài khoản của chính mình.
    if (actor.user?.id === id) throw forbidden('Bạn không tự sửa hồ sơ của mình ở đây được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm giúp nhé.')
    if (new Date(updatedAt).getTime() !== user.updatedAt.getTime()) {
      throw conflict('Có người vừa sửa hồ sơ này. Bạn tải lại để xem bản mới nhất nhé.')
    }
    // Email đăng nhập của tài khoản đặc quyền là đường chiếm quyền: không đổi ở trang thành viên.
    if (fields.email && fields.email !== user.email && user.roles.length > 0) {
      throw forbidden('Bạn này đang giữ vai Ban Chủ nhiệm hoặc kỹ thuật nên tụi mình chưa cho đổi email ở đây.')
    }

    // 1. Kiểm tra MSSV trùng
    if (fields.studentId !== undefined && fields.studentId !== user.studentId) {
      if (fields.studentId) {
        const dupStudentId = await tx.user.findFirst({
          where: { studentId: { equals: fields.studentId, mode: 'insensitive' }, id: { not: id } },
          select: { id: true },
        })
        if (dupStudentId) throw conflict('MSSV này đã có trong CLB rồi, bạn kiểm tra lại nhé.', { field: 'studentId' })
      }
    }

    // 2. QĐ-8: Kiểm tra email tài khoản trùng
    if (fields.email && fields.email !== user.email) {
      const dupEmail = await tx.user.findFirst({
        where: { email: fields.email, id: { not: id } },
        select: { id: true },
      })
      if (dupEmail) throw conflict('Email này đã có bạn khác dùng rồi, bạn kiểm tra lại nhé.', { field: 'email' })
    }

    // 3. Đổi ban (RP-08)
    if (fields.departmentId !== undefined && fields.departmentId !== user.departmentId) {
      if (fields.departmentId !== null) {
        const dept = await tx.department.findUnique({
          where: { id: fields.departmentId },
          select: { id: true, name: true, status: true },
        })
        if (!dept) throw fieldError('departmentId', 'Tụi mình không tìm thấy ban này.')
        if (dept.status === 'ARCHIVED') {
          throw conflict('Ban này đã lưu trữ, bạn chọn ban khác giúp nhé.', { field: 'departmentId' })
        }
      }

      // RP-08: thu hồi các vai trò DEPARTMENT_MANAGER gắn với ban cũ của người đó trước khi đổi
      if (user.departmentId && user.departmentId !== fields.departmentId) {
        await tx.userRole.updateMany({
          where: {
            userId: id,
            role: 'DEPARTMENT_MANAGER',
            departmentId: user.departmentId,
            status: { in: ['PENDING', 'ACTIVE'] },
          },
          data: {
            status: 'REVOKED',
            revokedAt: now,
            revokedById: actor.user?.id ?? null,
            revokeReason: `Đổi ban: ${reason}`,
          },
        })
      }

      await audit(
        actor,
        {
          action: AUDIT_ACTIONS.MEMBER_CHANGE_DEPARTMENT,
          targetType: 'USER',
          targetId: id,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          reason,
          metadata: { oldDepartmentId: user.departmentId, newDepartmentId: fields.departmentId },
        },
        tx,
      )
    }

    // 4. Người kèm phải còn trong CLB và là người khác
    if (fields.mentorId && fields.mentorId !== user.mentorId) {
      const mentor = await tx.user.findFirst({ where: { id: fields.mentorId, memberStatus: 'ACTIVE' }, select: { id: true } })
      if (!mentor || mentor.id === id) throw fieldError('mentorId', 'Bạn chọn một bạn khác đang trong CLB làm người kèm nhé.')
    }

    // 5. Audit thông tin hồ sơ: chỉ ghi tên ô đã đổi, không chép giá trị
    const { departmentId: _departmentId, ...profile } = fields
    const changedFields = (Object.keys(profile) as (keyof typeof profile)[]).filter((key) => profile[key] !== undefined && profile[key]?.valueOf() !== user[key]?.valueOf())
    if (changedFields.length > 0) {
      await audit(
        actor,
        {
          action: AUDIT_ACTIONS.MEMBER_UPDATE_MANAGED,
          targetType: 'USER',
          targetId: id,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          reason,
          metadata: { changedFields },
        },
        tx,
      )
    }

    // Cập nhật thông tin vào user
    const updated = await tx.user.update({
      where: { id },
      // Ô không gửi là undefined, Prisma bỏ qua.
      data: fields as Prisma.UserUncheckedUpdateInput,
      select: {
        id: true,
        fullName: true,
        studentId: true,
        email: true,
        memberStatus: true,
        status: true,
        departmentId: true,
        updatedAt: true,
      },
    })

    return updated
  })
}
