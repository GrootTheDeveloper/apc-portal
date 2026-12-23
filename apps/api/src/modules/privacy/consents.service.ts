import { z } from 'zod'

import { db } from '../../db/client.js'
import type { ConsentPurpose, Prisma } from '../../db/generated/client.js'
import { notFound } from '../../lib/errors.js'
import { type AuthUser, departmentScope } from '../auth/rbac.js'
import { type ConsentKey, PRIVACY_POLICY_VERSION, PUBLIC_PURPOSES, recordConsent, revokeConsent } from '../consent/service.js'
import { newShareCode } from '../faces/people.js'

/** Bỏ trống là đồng ý chung; có thì chỉ áp dụng cho dự án này (MEM-12). */
const projectId = z.string().min(1).max(64).optional()
export const setConsentSchema = z.union([
  z.strictObject({ purpose: z.enum(PUBLIC_PURPOSES), projectId, granted: z.boolean() }),
  /** Dùng ảnh ở buổi trên fanpage; luôn là đồng ý chung. */
  z.strictObject({ purpose: z.literal('EVENT_MEDIA'), granted: z.boolean() }),
  /** Đổi cả cụm một lần: ẩn hết, chỉ tên và ảnh, hoặc cả hồ sơ. */
  z.strictObject({ level: z.enum(['OFF', 'NAME_PHOTO', 'FULL']), projectId }),
])

export type WebLevel = 'OFF' | 'NAME_PHOTO' | 'FULL'
const LEVEL_PURPOSES: Record<WebLevel, readonly ConsentPurpose[]> = { OFF: [], NAME_PHOTO: ['PUBLIC_NAME', 'PUBLIC_PHOTO'], FULL: PUBLIC_PURPOSES }

/** Đồng ý chung đang có hiệu lực, tức là những gì khách đang thấy ở trang Gương mặt. */
export async function webConsents(userId: string) {
  const rows = await db.consentRecord.findMany({
    where: { subjectType: 'USER', subjectId: userId, purpose: { in: [...PUBLIC_PURPOSES] }, targetType: null, targetId: null, revokedAt: null },
    select: { purpose: true },
  })
  const has = (purpose: ConsentPurpose) => rows.some((row) => row.purpose === purpose)
  return { name: has('PUBLIC_NAME'), photo: has('PUBLIC_PHOTO'), profile: has('PUBLIC_PROFILE') }
}

/**
 * Trạng thái đồng ý công khai: khối đồng ý chung trước, rồi từng dự án đang tham gia hoặc còn dòng đồng ý riêng.
 * `active` là đồng ý của chính khối đó; `effective` tính cả đồng ý chung (giống `hasActiveConsent`).
 */
async function consentTargets(userId: string, projectFilter: Prisma.ProjectWhereInput = {}) {
  const rows = await db.consentRecord.findMany({
    where: { subjectType: 'USER', subjectId: userId, purpose: { in: [...PUBLIC_PURPOSES] }, revokedAt: null },
    orderBy: { grantedAt: 'desc' },
  })
  const projects = await db.project.findMany({
    where: {
      ...projectFilter,
      OR: [
        { members: { some: { userId } } },
        { id: { in: rows.flatMap((row) => (row.targetType === 'PROJECT' && row.targetId ? [row.targetId] : [])) } },
      ],
    },
    select: { id: true, title: true },
    orderBy: { title: 'asc' },
  })

  const find = (purpose: string, targetType: string | null, targetId: string | null) =>
    rows.find((row) => row.purpose === purpose && row.targetType === targetType && row.targetId === targetId)

  return [null, ...projects].map((project) => ({
    project,
    consents: PUBLIC_PURPOSES.map((purpose) => {
      const own = project ? find(purpose, 'PROJECT', project.id) : find(purpose, null, null)
      return {
        purpose,
        active: own !== undefined,
        effective: own !== undefined || find(purpose, null, null) !== undefined,
        grantedAt: own?.grantedAt ?? null,
        policyVersion: own?.policyVersion ?? null,
      }
    }),
  }))
}

/** Đồng ý công khai của chính người đang đăng nhập (PAGE-MEM-12). */
export async function getMyConsents(userId: string) {
  const [targets, media] = await Promise.all([
    consentTargets(userId),
    db.consentRecord.findFirst({ where: { subjectType: 'USER', subjectId: userId, purpose: 'EVENT_MEDIA', targetType: null, revokedAt: null }, select: { id: true } }),
  ])
  return { policyVersion: PRIVACY_POLICY_VERSION, targets, eventMedia: media !== null }
}

/** Ghi đồng ý nếu chưa có dòng còn hiệu lực cho đúng đối tượng đó. */
async function grant(tx: Prisma.TransactionClient, key: ConsentKey) {
  const existing = await tx.consentRecord.findFirst({
    where: { subjectType: key.subjectType, subjectId: key.subjectId, purpose: key.purpose, targetType: key.targetType ?? null, targetId: key.targetId ?? null, revokedAt: null },
    select: { id: true },
  })
  if (!existing) await recordConsent(tx, key)
  // Hiện tên là có trang riêng, nên có luôn mã chia sẻ cho trang đó.
  if (key.purpose === 'PUBLIC_NAME' && !key.targetType) await tx.user.updateMany({ where: { id: key.subjectId, shareCode: null }, data: { shareCode: newShareCode() } })
}

/** Đặt mức hiện trên web. Tắt đồng ý chung thì tắt luôn đồng ý riêng từng dự án, để không còn hiện ở trang nào. */
export async function applyWebLevel(tx: Prisma.TransactionClient, userId: string, level: WebLevel, project?: string) {
  const target = project ? { targetType: 'PROJECT', targetId: project } : {}
  const wanted = LEVEL_PURPOSES[level]
  for (const purpose of PUBLIC_PURPOSES) {
    const key: ConsentKey = { subjectType: 'USER', subjectId: userId, purpose, ...target }
    if (wanted.includes(purpose)) await grant(tx, key)
    else await revokeConsent(tx, key)
  }
  if (project) return
  if (level === 'OFF') {
    await tx.consentRecord.updateMany({ where: { subjectType: 'USER', subjectId: userId, purpose: { in: [...PUBLIC_PURPOSES] }, revokedAt: null }, data: { revokedAt: new Date() } })
  }
  // Tự bật hay tắt cũng là đã trả lời lời mời lên trang Gương mặt.
  const answeredAt = new Date()
  const { count } = await tx.faceCard.updateMany({ where: { userId }, data: { answeredAt } })
  if (count === 0) await tx.faceCard.create({ data: { userId, answeredAt, order: await nextFaceOrder(tx) } })
}

/** Thẻ mới đứng sau cùng. */
export async function nextFaceOrder(tx: Prisma.TransactionClient) {
  const last = await tx.faceCard.aggregate({ _max: { order: true } })
  return (last._max.order ?? -1) + 1
}

/** Khóa dòng user để bấm hai lần không tạo hai dòng, và không đan xen với thao tác ẩn danh hồ sơ. */
export const lockUser = (tx: Prisma.TransactionClient, userId: string) => tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`

/** Bật/tắt đồng ý của chính mình. Chỉ bật riêng cho dự án đang tham gia; thu hồi thì luôn được, kể cả khi đã rời dự án. */
export async function setMyConsent(userId: string, rawInput: unknown) {
  const input = setConsentSchema.parse(rawInput)
  const project = 'projectId' in input ? input.projectId : undefined
  const granted = 'level' in input ? input.level !== 'OFF' : input.granted

  await db.$transaction(async (tx) => {
    await lockUser(tx, userId)
    if (granted && project) {
      const membership = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId: project, userId } } })
      if (!membership) throw notFound('Tụi mình không tìm thấy bạn trong dự án này.')
    }
    if ('level' in input) return applyWebLevel(tx, userId, input.level, project)
    const key: ConsentKey = { subjectType: 'USER', subjectId: userId, purpose: input.purpose, ...(project ? { targetType: 'PROJECT', targetId: project } : {}) }
    await (granted ? grant(tx, key) : revokeConsent(tx, key))
  })
  return getMyConsents(userId)
}

/**
 * Người quản lý nội dung xem trạng thái hiệu lực, chỉ đọc (docs/02 §8.7). Route đã chặn thành viên ngoài ban (404);
 * ở đây chỉ trả dự án thuộc phạm vi người xem quản lý, không lộ dự án của ban khác.
 */
export async function getMemberConsents(viewer: AuthUser, userId: string) {
  const targets = await consentTargets(userId, departmentScope(viewer))
  return {
    targets: targets.map(({ project, consents }) => ({
      project,
      consents: consents.map(({ purpose, effective }) => ({ purpose, effective })),
    })),
  }
}
