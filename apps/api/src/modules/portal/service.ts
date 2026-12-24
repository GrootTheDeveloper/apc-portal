import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { AppError, conflict, notFound } from '../../lib/errors.js'
import { type PageQuery, pageArgs, toPage } from '../../lib/pagination.js'
import { isZaloPhone, plainPhone, ZALO_RULE } from '../../lib/phone.js'
import { PRIVILEGED } from '../accounts/privileged.js'
import { hasActiveConsent } from '../consent/service.js'
import { openMeetingUrl } from '../events/seats.js'
import { ensureShareCode } from '../faces/people.js'
import { memberProjects } from './directory.js'

/** Ô chữ tùy chọn: xóa trắng là bỏ hẳn (null). */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Bạn viết gọn trong ${max} ký tự giúp tụi mình nhé.`)
    .transform((value) => value || null)
    .nullable()
    .optional()

/** Link cá nhân: gõ thiếu https:// thì tự thêm; chỉ nhận địa chỉ web thật, không nhận javascript:, mailto:. */
const MAX_LINKS = 5
const webLink = z
  .string()
  .trim()
  .max(300, 'Link này dài quá 300 ký tự, bạn dùng link ngắn hơn nhé.')
  .transform((value) => (!value || /^https?:\/\//i.test(value) ? value : `https://${value}`))
  .refine((value) => {
    if (!value) return true
    const url = URL.canParse(value) ? new URL(value) : null
    return !!url && url.hostname.includes('.') && !url.username && !url.password
  }, 'Link chưa đúng, bạn thử lại dạng github.com/ten-cua-ban nhé.')
export const personalLink = webLink
  .transform((value) => value || null)
  .nullable()
  .optional()

/** Số Zalo lưu gọn 10 chữ số: "0900 000 112" và "+84 900 000 112" đều thành "0900000112". */
const zaloPhone = z
  .string()
  .max(30, ZALO_RULE)
  .transform(plainPhone)
  .refine((value) => value === '' || isZaloPhone(value), ZALO_RULE)
  .transform((value) => value || null)
  .nullable()
  .optional()

// Schema Zod strict: chỉ nhận các trường ở MEM-03 và updatedAt (đối chiếu xung đột).
// Bất kỳ trường nào khác (fullName, studentId, cohort, email, departmentId, role...) đều bị từ chối 422 (FLOW-12, T3).
export const updateProfileSchema = z
  .object({
    avatarFileId: z.string().cuid('Tụi mình không dùng được ảnh này, bạn tải ảnh khác lên giúp nhé.').nullable().optional(),
    /** false: ảnh tách nền nhưng muốn bo tròn ở trang của mình; chỉ xét khi đổi ảnh */
    avatarCutout: z.boolean().optional(),
    coverFileId: z.string().cuid('Tụi mình không dùng được ảnh này, bạn tải ảnh khác lên giúp nhé.').nullable().optional(),
    contactEmail: z
      .string()
      .trim()
      .max(254, 'Email này dài quá 254 ký tự.')
      .email('Email chưa đúng, ví dụ ten@gmail.com.')
      .nullable()
      .optional()
      .or(z.literal('')),
    skills: z
      .array(z.string().trim().min(1, 'Bạn điền tên kỹ năng giúp tụi mình nhé.').max(50, 'Mỗi kỹ năng tối đa 50 ký tự.'))
      .max(20, 'Bạn chọn tối đa 20 kỹ năng giúp tụi mình nhé.')
      // "Figma" và "figma" là một.
      .transform((items) => [...new Map(items.map((item) => [item.toLowerCase(), item])).values()])
      .optional(),
    interestAreas: z
      .array(z.string().trim().min(1, 'Bạn điền tên lĩnh vực giúp tụi mình nhé.').max(50, 'Mỗi lĩnh vực tối đa 50 ký tự.'))
      .max(20, 'Bạn chọn tối đa 20 lĩnh vực giúp tụi mình nhé.')
      .optional(),
    tagline: optionalText(100),
    bio: optionalText(1000),
    links: z
      .array(webLink)
      .max(MAX_LINKS, `Bạn thêm tối đa ${MAX_LINKS} link giúp tụi mình nhé.`)
      .transform((items) => [...new Set(items.filter(Boolean))])
      .optional(),
    faculty: optionalText(120),
    major: optionalText(120),
    className: optionalText(30),
    phoneNumber: zaloPhone,
    showZalo: z.boolean().optional(),
    updatedAt: z.string().datetime({ message: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' }),
  })
  .strict()

const EDITABLE_FIELDS = Object.keys(updateProfileSchema.shape).filter((field) => field !== 'updatedAt')

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>

export async function getProfile(userId: string) {
  // Đồng ý từ trước khi có mã chia sẻ thì sinh mã ở đây; làm trước khi đọc hồ sơ vì lệnh ghi này đổi updatedAt.
  const onWeb = await hasActiveConsent({ subjectType: 'USER', subjectId: userId, purpose: 'PUBLIC_NAME' })
  const shareCode = onWeb ? await ensureShareCode(userId) : null
  const [user, roles, projects] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      include: {
        department: {
          select: { id: true, name: true, code: true },
        },
      },
    }),
    getRoles({ id: userId }),
    memberProjects(userId, true),
  ])
  if (!user) throw notFound()

  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    contactEmail: user.contactEmail,
    avatarUrl: user.avatarUrl,
    avatarCutout: user.avatarCutout,
    coverUrl: user.coverUrl,
    studentId: user.studentId,
    faculty: user.faculty,
    major: user.major,
    cohort: user.cohort,
    className: user.className,
    phoneNumber: user.phoneNumber,
    showZalo: user.showZalo,
    tagline: user.tagline,
    bio: user.bio,
    linkUrl: user.linkUrl,
    links: user.links,
    skills: Array.isArray(user.skills) ? (user.skills as string[]) : [],
    interestAreas: Array.isArray(user.interestAreas) ? (user.interestAreas as string[]) : [],
    departmentId: user.departmentId,
    department: user.department,
    memberStatus: user.memberStatus,
    roles,
    projects,
    /** Trang công khai của mình: đang hiện hay không, và mã trên link /people/:code. */
    web: { visible: onWeb, shareCode },
    updatedAt: user.updatedAt.toISOString(),
    editableFields: EDITABLE_FIELDS,
  }
}

export async function updateProfile(userId: string, input: UpdateProfileInput) {
  const current = await db.user.findUnique({
    where: { id: userId },
    select: { phoneNumber: true, showZalo: true, avatarUrl: true },
  })
  if (!current) throw notFound()

  const zalo = { phoneNumber: current.phoneNumber, showZalo: current.showZalo, ...(input.phoneNumber !== undefined && { phoneNumber: input.phoneNumber }), ...(input.showZalo !== undefined && { showZalo: input.showZalo }) }
  if ((input.phoneNumber !== undefined || input.showZalo !== undefined) && zalo.showZalo && !isZaloPhone(plainPhone(zalo.phoneNumber ?? ''))) {
    // Số nhập từ trước có thể sai dạng: bật chia sẻ thì phải sửa lại, không thì cả CLB vẫn không nhắn được.
    const message = zalo.phoneNumber ? ZALO_RULE : 'Bạn thêm số Zalo trước, hoặc tắt chia sẻ số nhé.'
    throw new z.ZodError([{ code: 'custom', path: ['phoneNumber'], message, input: null }])
  }

  const { avatarFileId, avatarCutout, coverFileId, updatedAt, contactEmail, ...fields } = input
  const updateData = {
    ...fields, // khóa undefined thì Prisma giữ nguyên cột đó
    ...(contactEmail === undefined ? {} : { contactEmail: contactEmail || null }),
    ...(fields.links && { linkUrl: null }),
    updatedAt: new Date(), // luôn có cột để ghi: updateMany với data rỗng trả count 0, tưởng nhầm là xung đột
  } as Prisma.UserUpdateManyMutationInput

  // Ảnh đại diện và ảnh bìa dùng chung cơ chế: tệp phải do chính mình tải, đúng mục đích và đã quét xong.
  for (const [fileId, purpose, field] of [
    [avatarFileId, 'AVATAR', 'avatarUrl'],
    [coverFileId, 'COVER', 'coverUrl'],
  ] as const) {
    if (fileId === undefined) continue
    if (fileId === null) {
      updateData[field] = null
      if (purpose === 'AVATAR') updateData.avatarCutout = false
      continue
    }
    const file = await db.storedFile.findUnique({ where: { id: fileId } })
    if (!file || file.uploadedById !== userId || file.purpose !== purpose) {
      throw new AppError(422, 'validation', 'Tụi mình không dùng được ảnh này, bạn tải ảnh khác lên giúp nhé.')
    }
    if (file.scanStatus === 'REJECTED') {
      throw new AppError(422, 'validation', 'Ảnh này không qua được bước kiểm tra an toàn, bạn chọn ảnh khác giúp nhé.')
    }
    // Không nơi nào gán ảnh sau khi quét xong, nên báo để bạn ấy lưu lại thay vì lưu mà mất ảnh.
    if (file.scanStatus === 'PENDING') {
      const message = 'Tụi mình chưa kiểm tra xong ảnh này. Bạn đợi một phút rồi bấm Lưu lại, hoặc bỏ ảnh để lưu phần khác trước nhé.'
      throw new z.ZodError([{ code: 'custom', path: [purpose === 'AVATAR' ? 'avatarFileId' : 'coverFileId'], message, input: fileId }])
    }
    updateData[field] = `/api/portal/files/${file.id}`
    if (purpose === 'AVATAR') updateData.avatarCutout = file.transparent && avatarCutout !== false
  }


  // STATE-09: Kiểm tra xung đột phiên bản nguyên tử bằng updateMany
  const { count } = await db.user.updateMany({ where: { id: userId, updatedAt: new Date(updatedAt) }, data: updateData })
  if (count === 0) throw conflict('Hồ sơ của bạn vừa được cập nhật ở nơi khác. Bạn tải bản mới nhất rồi lưu lại nhé.')

  return getProfile(userId)
}

export async function getRoles(user: { id: string }) {
  const [userData, storedRoles] = await Promise.all([
    db.user.findUnique({
      where: { id: user.id },
      select: {
        createdAt: true,
        departmentId: true,
        department: { select: { id: true, name: true, code: true } },
      },
    }),
    db.userRole.findMany({
      where: {
        userId: user.id,
        role: { notIn: ['MEMBER', 'TESTER'] },
      },
      include: {
        department: { select: { id: true, name: true, code: true } },
      },
      orderBy: { startsAt: 'desc' },
    }),
  ])

  if (!userData) throw notFound()

  const now = new Date()

  // Vai trò nền MEMBER luôn có cho mọi tài khoản
  const baseMemberRole = {
    id: `base-member-${user.id}`,
    role: 'MEMBER' as const,
    departmentId: userData.departmentId,
    department: userData.department,
    status: 'ACTIVE' as const,
    startsAt: userData.createdAt.toISOString(),
    expiresAt: null,
    isBaseRole: true,
  }

  // Không trả lý do, người cấp (docs/plan/T-thanh-vien.md T3).
  // Đánh giá hiệu lực thời gian thực: quá hạn expiresAt thì là EXPIRED, trừ vai quản trị chưa có người nhận (RP-03).
  const roleItems = storedRoles.map((r) => {
    const isExpired = r.expiresAt !== null && r.expiresAt <= now && !(r.status === 'ACTIVE' && PRIVILEGED.includes(r.role))
    const effectiveStatus = isExpired ? ('EXPIRED' as const) : r.status

    return {
      id: r.id,
      role: r.role,
      departmentId: r.departmentId,
      department: r.department,
      status: effectiveStatus,
      startsAt: r.startsAt.toISOString(),
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      isBaseRole: false,
    }
  })

  return [baseMemberRole, ...roleItems]
}

export async function getActivity(userId: string, query: PageQuery = { page: 1, pageSize: 20 }) {
  // Buổi hủy rồi lấy lại đang là bản nháp: với thành viên coi như chưa có.
  const where: Prisma.EventRegistrationWhereInput = { userId, event: { status: { not: 'DRAFT' } } }
  const [registrations, total] = await Promise.all([
    db.eventRegistration.findMany({
      where,
      include: {
        user: { select: { departmentId: true } },
        event: {
          select: {
            id: true,
            title: true,
            slug: true,
            audience: true,
            departmentId: true,
            startAt: true,
            endAt: true,
            location: true,
            onlineUrl: true,
            status: true,
            postponedAt: true,
          },
        },
      },
      orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
      ...pageArgs(query),
    }),
    db.eventRegistration.count({ where }),
  ])

  // Buổi đã thu về nội bộ một ban khác thì chỉ còn tên và ngày.
  const inScope = (r: (typeof registrations)[number]) => r.event.audience !== 'DEPARTMENT' || (r.event.departmentId !== null && r.event.departmentId === r.user?.departmentId)
  const items = registrations.map((r) => ({
    id: r.id,
    registrationCode: r.registrationCode,
    status: r.status,
    attendanceStatus: r.attendanceStatus,
    registeredAt: r.registeredAt.toISOString(),
    cancelledAt: r.cancelledAt ? r.cancelledAt.toISOString() : null,
    event: {
      id: r.event.id,
      title: r.event.title,
      slug: r.event.slug,
      startAt: r.event.startAt.toISOString(),
      endAt: r.event.endAt.toISOString(),
      location: inScope(r) ? r.event.location : null,
      isOnline: r.event.onlineUrl !== null,
      onlineUrl: openMeetingUrl(r.event, r.status === 'REGISTERED' && inScope(r)),
    },
  }))

  return toPage(items, total, query)
}
