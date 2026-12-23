import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { hasActiveConsent } from '../consent/service.js'
import { ensureShareCode } from '../faces/people.js'
import { notify } from '../notices/notify.js'
import { personalLink } from '../portal/service.js'
import { lockUser } from '../privacy/consents.service.js'
import { loadWorks, type Works, yearOf } from './works.js'

const MAX_ACHIEVEMENTS = 30
const MAX_PINS = 3
const NOT_FOUND = 'Tụi mình không tìm thấy thành tích này. Bạn tải lại trang rồi thử lại nhé.'

const inputSchema = z.strictObject({
  title: z.string().trim().min(1, 'Bạn điền tên giải giúp tụi mình nhé.').max(150, 'Tên giải tối đa 150 ký tự, bạn viết gọn lại nhé.'),
  organizer: z.string().trim().min(1, 'Bạn điền nơi tổ chức giúp tụi mình nhé.').max(150, 'Nơi tổ chức tối đa 150 ký tự, bạn viết gọn lại nhé.'),
  year: z
    .number()
    .int()
    .min(2000, 'Năm nhận từ 2000 tới năm nay, bạn xem lại nhé.')
    .refine((year) => year <= yearOf(new Date()), 'Năm nhận từ 2000 tới năm nay, bạn xem lại nhé.'),
  proofUrl: personalLink.transform((value) => value ?? null),
})
const keys = (max: number, message: string) => z.array(z.string().min(1).max(100)).max(max, message).transform((list) => [...new Set(list)])
const showcaseSchema = z.strictObject({ pins: keys(MAX_PINS, `Bạn ghim tối đa ${MAX_PINS} mục nhé.`), hidden: keys(500, 'Danh sách này dài quá. Bạn tải lại trang rồi thử lại nhé.') })
const updatedAt = z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang xem bản nào. Bạn tải lại trang rồi thử lại nhé.' })
const approveSchema = z.strictObject({ updatedAt })
const returnSchema = z.strictObject({ updatedAt, note: z.string().trim().min(1, 'Bạn ghi vài chữ để bạn ấy biết cần sửa gì nhé.').max(500, 'Lời nhắn tối đa 500 ký tự, bạn viết gọn lại nhé.') })
const listQuery = pageQuery.extend({ status: z.enum(['PENDING', 'APPROVED', 'RETURNED']).default('PENDING') })

/** Mọi mục của một bạn, kể cả giải đang chờ. */
const toItems = ({ awards, projects, organized }: Works) => {
  const club = { id: null, source: 'CLUB' as const, status: 'APPROVED' as const, proofUrl: null, reviewNote: null }
  return [
    ...awards.map(({ key, id, title, organizer, year, fromClub, status, proofUrl, reviewNote }) => ({
      key, kind: 'AWARD' as const, id, title, detail: organizer, year, source: fromClub ? ('CLUB' as const) : ('SELF' as const), status, proofUrl, reviewNote,
    })),
    ...projects.map(({ key, title, part, summary, at }) => ({ ...club, key, kind: 'PROJECT' as const, title, detail: part || summary, year: yearOf(at) })),
    ...organized.map(({ key, title, label, startAt }) => ({ ...club, key, kind: 'EVENT' as const, title, detail: label, year: yearOf(startAt) })),
  ]
}

export async function getShowcase(userId: string) {
  const consented = (purpose: 'PUBLIC_NAME' | 'PUBLIC_PROFILE') => hasActiveConsent({ subjectType: 'USER', subjectId: userId, purpose })
  const [works, user, onWeb, hasProfile] = await Promise.all([
    loadWorks(userId),
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { showcasePins: true, showcaseHidden: true } }),
    consented('PUBLIC_NAME'),
    consented('PUBLIC_PROFILE'),
  ])
  const items = toItems(works)
  const hidden = user.showcaseHidden.filter((key) => items.some((item) => item.key === key))
  return {
    items,
    pins: user.showcasePins.filter((key) => !hidden.includes(key) && items.some((item) => item.key === key && item.status === 'APPROVED')),
    hidden,
    publicProfile: onWeb && hasProfile,
    shareCode: onWeb ? await ensureShareCode(userId) : null,
  }
}

export async function saveShowcase(userId: string, rawInput: unknown) {
  const { pins, hidden: sent } = showcaseSchema.parse(rawInput)
  const items = new Map(toItems(await loadWorks(userId)).map((item) => [item.key, item]))
  const wrong = pins.findIndex((key) => items.get(key)?.status !== 'APPROVED')
  if (wrong >= 0) throw new z.ZodError([{ code: 'custom', path: ['pins', wrong], input: pins[wrong], message: 'Mục này chưa ghim được. Bạn tải lại trang rồi thử lại nhé.' }])
  const hidden = sent.filter((key) => items.has(key))

  await db.$transaction(async (tx) => {
    await lockUser(tx, userId)
    const saved = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { showcaseHidden: true } })
    // Mục từng ẩn mà giờ tạm rời web thì vẫn nhớ là đang ẩn, để lúc trở lại không tự hiện ra.
    const away = saved.showcaseHidden.filter((key) => !items.has(key))
    await tx.user.update({ where: { id: userId }, data: { showcasePins: pins.filter((key) => !hidden.includes(key)), showcaseHidden: [...hidden, ...away] } })
  })
  return getShowcase(userId)
}

const ownSelect = { id: true, title: true, organizer: true, year: true, proofUrl: true, status: true, reviewNote: true, createdAt: true, updatedAt: true } satisfies Prisma.AchievementSelect

export async function addAchievement(userId: string, rawInput: unknown) {
  const input = inputSchema.parse(rawInput)
  return db.$transaction(async (tx) => {
    // Khóa rồi mới đếm, để gửi nhiều lần cùng lúc không vượt giới hạn.
    await lockUser(tx, userId)
    if ((await tx.achievement.count({ where: { userId, status: { not: 'ARCHIVED' } } })) >= MAX_ACHIEVEMENTS) {
      throw conflict(`Bạn đã thêm đủ ${MAX_ACHIEVEMENTS} thành tích. Bạn xóa bớt một mục rồi thêm lại nhé.`)
    }
    return tx.achievement.create({ data: { ...input, userId }, select: ownSelect })
  })
}

/** Sửa gì cũng phải xác nhận lại từ đầu. */
export async function updateAchievement(userId: string, id: string, rawInput: unknown) {
  const input = inputSchema.parse(rawInput)
  const [row] = await db.achievement.updateManyAndReturn({
    where: { id, userId, status: { not: 'ARCHIVED' } },
    data: { ...input, status: 'PENDING', reviewNote: null, reviewedById: null, reviewedAt: null },
    select: ownSelect,
  })
  if (!row) throw notFound(NOT_FOUND)
  return row
}

export async function archiveAchievement(userId: string, id: string) {
  const { count } = await db.achievement.updateMany({ where: { id, userId, status: { not: 'ARCHIVED' } }, data: { status: 'ARCHIVED' } })
  if (count === 0) throw notFound(NOT_FOUND)
  return { ok: true }
}

const reviewSelect = {
  ...ownSelect,
  reviewedAt: true,
  reviewedBy: { select: { fullName: true } },
  user: { select: { id: true, fullName: true, cohort: true, avatarUrl: true } },
} satisfies Prisma.AchievementSelect
const toReviewItem = ({ reviewedBy, user, ...row }: Prisma.AchievementGetPayload<{ select: typeof reviewSelect }>) => ({ ...row, reviewer: reviewedBy, person: user })

/** Đang chờ thì ai gửi trước đứng trước; đã xem thì mới xem đứng trước. */
export async function listAchievements(rawQuery: unknown) {
  const query = listQuery.parse(rawQuery)
  const where = { status: query.status }
  const [rows, groups] = await Promise.all([
    db.achievement.findMany({ where, orderBy: [query.status === 'PENDING' ? { createdAt: 'asc' } : { reviewedAt: 'desc' }, { id: 'asc' }], select: reviewSelect, ...pageArgs(query) }),
    db.achievement.groupBy({ by: ['status'], _count: true }),
  ])
  const count = (status: string) => groups.find((group) => group.status === status)?._count ?? 0
  return { ...toPage(rows.map(toReviewItem), count(query.status), query), counts: { pending: count('PENDING'), approved: count('APPROVED'), returned: count('RETURNED') } }
}

/** Xác nhận từ PENDING; trả lại từ PENDING, hoặc từ APPROVED khi đã xác nhận nhầm. Đúng bản đang xem. Bạn ấy vừa sửa thì 409 để đọc lại trước khi xác nhận. */
async function review(request: FastifyRequest, id: string, seen: string, result: { status: 'APPROVED' } | { status: 'RETURNED'; reviewNote: string }) {
  const reviewer = currentUser(request)
  const row = await db.achievement.findUnique({ where: { id }, select: { userId: true } })
  if (!row) throw notFound(NOT_FOUND)
  if (row.userId === reviewer.id) throw forbidden('Giải này là của bạn nên cần một bạn khác trong Ban Chủ nhiệm xác nhận.')
  const approved = result.status === 'APPROVED'
  return db.$transaction(async (tx) => {
    const [done] = await tx.achievement.updateManyAndReturn({
      where: { id, status: { in: approved ? ['PENDING'] : ['PENDING', 'APPROVED'] }, updatedAt: new Date(seen) },
      data: { ...result, reviewedById: reviewer.id, reviewedAt: new Date() },
      select: { id: true },
    })
    if (!done) throw conflict('Thành tích này vừa được sửa hoặc đã có người xem rồi. Bạn tải lại trang nhé.')
    await notify(tx, { type: approved ? 'ACHIEVEMENT_APPROVED' : 'ACHIEVEMENT_RETURNED', refId: id, userIds: [row.userId], actorId: reviewer.id })
    await audit(
      request,
      { action: approved ? AUDIT_ACTIONS.ACHIEVEMENT_APPROVE : AUDIT_ACTIONS.ACHIEVEMENT_RETURN, targetType: 'ACHIEVEMENT', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { userId: row.userId } },
      tx,
    )
    return toReviewItem(await tx.achievement.findUniqueOrThrow({ where: { id }, select: reviewSelect }))
  })
}

export async function approveAchievement(request: FastifyRequest, id: string) {
  const { updatedAt: seen } = approveSchema.parse(request.body)
  return review(request, id, seen, { status: 'APPROVED' })
}

export async function returnAchievement(request: FastifyRequest, id: string) {
  const { updatedAt: seen, note } = returnSchema.parse(request.body)
  return review(request, id, seen, { status: 'RETURNED', reviewNote: note })
}
