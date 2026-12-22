import { randomBytes } from 'node:crypto'

import type { FastifyReply, FastifyRequest } from 'fastify'
import QRCode from 'qrcode'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { AuditCategory, AuditResult } from '../../db/generated/client.js'
import type { OfficerPosition, Prisma } from '../../db/generated/client.js'
import { notFound } from '../../lib/errors.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { consentedSubjects, hasActiveConsent } from '../consent/service.js'
import type { FilesContext } from '../files/service.js'
import { sendStoredFile } from '../files/service.js'

export const byCodeSchema = z.strictObject({ code: z.string().min(1).max(64) })

/** Mã chia sẻ ngẫu nhiên, không tuần tự (10 ký tự base64url ~ 60 bit). */
const newShareCode = () => randomBytes(8).toString('base64url').slice(0, 10)

/** Thành viên còn hoạt động: chưa rời CLB, tài khoản chưa INACTIVE. */
const activeMember: Prisma.UserWhereInput = { memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } }

const avatarPath = (code: string) => `/api/public/members/${code}/avatar`

/** Sinh mã lần đầu; hai request song song thì chỉ một bên ghi, bên kia đọc lại mã đã có. */
async function ensureShareCode(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { shareCode: true } })
  if (user.shareCode) return user.shareCode
  await db.user.updateMany({ where: { id: userId, shareCode: null }, data: { shareCode: newShareCode() } })
  return (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { shareCode: true } })).shareCode!
}

async function cardPayload(userId: string, shareCode: string, webUrl: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { fullName: true, studentId: true, cohort: true, avatarUrl: true, department: { select: { name: true } } },
  })
  const shareUrl = `${webUrl}/m/${shareCode}`
  return {
    fullName: user.fullName,
    studentId: user.studentId,
    department: user.department?.name ?? null,
    cohort: user.cohort,
    avatarUrl: user.avatarUrl,
    shareUrl,
    qrSvg: await QRCode.toString(shareUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }),
  }
}

export async function getMyCard(request: FastifyRequest, webUrl: string) {
  const { id } = currentUser(request)
  return cardPayload(id, await ensureShareCode(id), webUrl)
}

/** Đổi mã mới; mã cũ hết hiệu lực ngay (link/QR đã in không còn mở được hồ sơ). */
export async function rotateMyCard(request: FastifyRequest, webUrl: string) {
  const { id } = currentUser(request)
  const shareCode = newShareCode()
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { shareCode } })
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.MEMBER_CARD_ROTATE,
        targetType: 'USER',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
      },
      tx,
    )
  })
  return cardPayload(id, shareCode, webUrl)
}

const toList = (value: Prisma.JsonValue | null) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

/** Hồ sơ công khai theo mã. Mọi trường hợp không hiển thị được đều là cùng một 404. */
export async function getPublicProfile(rawInput: unknown) {
  const { code } = byCodeSchema.parse(rawInput)
  const user = await db.user.findFirst({
    where: { shareCode: code, ...activeMember },
    select: {
      id: true,
      fullName: true,
      avatarUrl: true,
      faculty: true,
      cohort: true,
      skills: true,
      interestAreas: true,
      department: { select: { name: true } },
    },
  })
  const key = (purpose: 'PUBLIC_NAME' | 'PUBLIC_PHOTO' | 'PUBLIC_PROFILE') =>
    ({ subjectType: 'USER', subjectId: user?.id ?? '', purpose }) as const
  if (!user || !(await hasActiveConsent(key('PUBLIC_NAME')))) throw notFound('Không tìm thấy hồ sơ.')

  const [photo, profile] = await Promise.all([hasActiveConsent(key('PUBLIC_PHOTO')), hasActiveConsent(key('PUBLIC_PROFILE'))])
  return {
    fullName: user.fullName,
    department: user.department?.name ?? null,
    avatarUrl: photo && user.avatarUrl ? avatarPath(code) : null,
    faculty: profile ? user.faculty : null,
    cohort: profile ? user.cohort : null,
    skills: profile ? toList(user.skills) : [],
    interestAreas: profile ? toList(user.interestAreas) : [],
  }
}

/** Ảnh công khai theo mã; 404 khi thiếu đồng ý ảnh/tên, kiểm tra ngay lúc gọi vì đồng ý có thể bị thu hồi. */
export async function publicMemberAvatar(context: FilesContext, reply: FastifyReply, code: string) {
  const user = await db.user.findFirst({ where: { shareCode: code, ...activeMember }, select: { id: true, avatarUrl: true } })
  const key = (purpose: 'PUBLIC_NAME' | 'PUBLIC_PHOTO') => ({ subjectType: 'USER', subjectId: user?.id ?? '', purpose }) as const
  if (!user?.avatarUrl || !(await hasActiveConsent(key('PUBLIC_NAME'))) || !(await hasActiveConsent(key('PUBLIC_PHOTO')))) {
    throw notFound('Không tìm thấy ảnh.')
  }
  // avatarUrl lưu dạng `/api/portal/files/<id>`; id tệp là đoạn cuối.
  const id = user.avatarUrl.split('/').pop() ?? ''
  return sendStoredFile(context, reply, { id, purpose: 'AVATAR', visibility: 'INTERNAL', scanStatus: 'CLEAN' }, 'private, no-store')
}

const FEATURED_MAX = 5

const POSITION_LABEL: Partial<Record<OfficerPosition, string>> = {
  CHAIR: 'Chủ nhiệm',
  VICE_STANDING: 'Phó Chủ nhiệm thường trực',
  VICE_ACADEMIC: 'Phó Chủ nhiệm chuyên môn',
}
const POSITION_ORDER = Object.keys(POSITION_LABEL)

/** Tên ban có nơi lưu "Chuyên môn", có nơi lưu "Ban Chuyên môn". */
const departmentTitle = (name: string) => (/^ban /i.test(name) ? name : `Ban ${name}`)

/**
 * Gương mặt APC ở trang chủ: chỉ người còn đồng ý chung cho hiện tên. Ban Chủ nhiệm đứng đầu, rồi theo thứ tự thẻ, rồi
 * theo lúc đồng ý. Ảnh cần đồng ý ảnh; khóa, ngành và câu nói cần đồng ý hồ sơ. Không bao giờ trả MSSV.
 */
export async function listFeaturedMembers(now = new Date()) {
  const names = await db.consentRecord.findMany({
    where: { subjectType: 'USER', purpose: 'PUBLIC_NAME', targetType: null, targetId: null, revokedAt: null },
    orderBy: [{ grantedAt: 'asc' }, { id: 'asc' }],
    select: { subjectId: true },
  })
  const ids = [...new Set(names.map((row) => row.subjectId))]
  if (ids.length === 0) return { items: [] }

  const rows = await db.user.findMany({
    where: { ...activeMember, id: { in: ids }, memberStatus: { notIn: ['LEFT', 'ALUMNI'] } },
    select: {
      id: true,
      fullName: true,
      shareCode: true,
      avatarUrl: true,
      cohort: true,
      major: true,
      tagline: true,
      department: { select: { name: true } },
      faceCard: { select: { order: true, label: true } },
      roles: { where: { role: 'BOARD', ...activeRoleWhere(now) }, select: { position: true } },
    },
  })
  const consentedAt = new Map(ids.map((id, index) => [id, index]))
  const boardRank = ({ roles }: (typeof rows)[number]) => {
    if (roles.length === 0) return POSITION_ORDER.length + 1
    const rank = POSITION_ORDER.indexOf(roles[0]!.position ?? '')
    return rank < 0 ? POSITION_ORDER.length : rank
  }
  const shown = rows
    .sort(
      (a, b) =>
        boardRank(a) - boardRank(b) ||
        (a.faceCard?.order ?? Number.MAX_SAFE_INTEGER) - (b.faceCard?.order ?? Number.MAX_SAFE_INTEGER) ||
        consentedAt.get(a.id)! - consentedAt.get(b.id)!,
    )
    .slice(0, FEATURED_MAX)

  const shownIds = shown.map((row) => row.id)
  const [photos, profiles] = await Promise.all([consentedSubjects('PUBLIC_PHOTO', shownIds), consentedSubjects('PUBLIC_PROFILE', shownIds)])
  const items = await Promise.all(
    shown.map(async (row) => {
      const shareCode = row.shareCode ?? (await ensureShareCode(row.id))
      const boardTitle = row.roles[0] && (POSITION_LABEL[row.roles[0].position ?? 'DEPARTMENT_HEAD'] ?? 'Ban Chủ nhiệm')
      const profile = profiles.has(row.id)
      return {
        fullName: row.fullName,
        title: row.faceCard?.label ?? boardTitle ?? (row.department ? departmentTitle(row.department.name) : null),
        isBoard: row.roles.length > 0,
        cohort: profile ? row.cohort : null,
        major: profile ? row.major : null,
        quote: profile ? row.tagline : null,
        shareCode,
        avatarUrl: row.avatarUrl && photos.has(row.id) ? avatarPath(shareCode) : null,
      }
    }),
  )
  return { items }
}
