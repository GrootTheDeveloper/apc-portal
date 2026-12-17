import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { notFound } from '../../lib/errors.js'
import { type AuthUser, departmentScope } from '../auth/rbac.js'
import { type ConsentKey, PRIVACY_POLICY_VERSION, PUBLIC_PURPOSES, recordConsent, revokeConsent } from '../consent/service.js'

export const setConsentSchema = z.strictObject({
  purpose: z.enum(PUBLIC_PURPOSES),
  /** Bỏ trống là đồng ý chung; có thì chỉ áp dụng cho dự án này (MEM-12). */
  projectId: z.string().min(1).max(64).optional(),
  granted: z.boolean(),
})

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
  return { policyVersion: PRIVACY_POLICY_VERSION, targets: await consentTargets(userId) }
}

/** Bật/tắt đồng ý của chính mình. Chỉ bật riêng cho dự án đang tham gia; thu hồi thì luôn được, kể cả khi đã rời dự án. */
export async function setMyConsent(userId: string, rawInput: unknown) {
  const { purpose, projectId, granted } = setConsentSchema.parse(rawInput)
  const target = { targetType: projectId ? 'PROJECT' : null, targetId: projectId ?? null }
  const key: ConsentKey = {
    subjectType: 'USER',
    subjectId: userId,
    purpose,
    ...(projectId ? { targetType: 'PROJECT', targetId: projectId } : {}),
  }

  await db.$transaction(async (tx) => {
    // Khóa dòng user để bấm hai lần không tạo hai dòng, và không đan xen với thao tác ẩn danh hồ sơ.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
    if (!granted) {
      await revokeConsent(tx, key)
      return
    }
    if (projectId) {
      const membership = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } })
      if (!membership) throw notFound('Không tìm thấy dự án.')
    }
    const existing = await tx.consentRecord.findFirst({
      where: { subjectType: 'USER', subjectId: userId, purpose, ...target, revokedAt: null },
      select: { id: true },
    })
    if (!existing) await recordConsent(tx, key)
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
