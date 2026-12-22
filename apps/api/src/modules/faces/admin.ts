import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { startOfVnDay, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { PUBLIC_PURPOSES, recordConsent } from '../consent/service.js'
import { notify } from '../notices/notify.js'
import { nextFaceOrder } from '../privacy/consents.service.js'
import { compareRank, FACES_TARGET, faceRank, lockedTitle, titleSelect } from './people.js'

const idSchema = z.string().min(1).max(64)
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Bạn viết gọn trong ${max} ký tự giúp tụi mình nhé.`)
    .transform((value) => value || null)
    .nullable()

const labelSchema = z.strictObject({ label: optionalText(60) })
const inviteSchema = z.union([
  z.strictObject({ all: z.literal(true) }),
  z.strictObject({ userIds: z.array(idSchema).min(1).max(100) }),
])
const orderSchema = z.strictObject({
  group: z.enum(['members', 'alumni']),
  ids: z
    .array(idSchema)
    .min(1)
    .max(300)
    .refine((ids) => new Set(ids).size === ids.length, 'Có bạn bị trùng trong danh sách. Bạn tải lại trang rồi thử lại nhé.'),
})
const addSchema = z.strictObject({ contactIds: z.array(idSchema).min(1, 'Bạn chọn ít nhất một người nhé.').max(100) })
const alumnusSchema = z.strictObject({
  updatedAt: z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' }),
  currentJob: optionalText(120).optional(),
  link: optionalText(300)
    .transform((value) => (!value || /^https?:\/\//i.test(value) ? value : `https://${value}`))
    .refine((value) => !value || (URL.canParse(value) && new URL(value).hostname.includes('.')), 'Link chưa đúng, bạn thử lại dạng linkedin.com/in/ten nhé.')
    .optional(),
  photoFileId: idSchema.nullable().optional(),
  /** Bạn ấy đã trả lời đồng ý qua Zalo: hỏi ngày nào, ai hỏi. */
  zaloConsent: z
    .strictObject({
      askedOn: z.iso.date('Bạn chọn ngày hỏi giúp tụi mình nhé.').refine((day) => day <= vnDay(new Date()), 'Ngày hỏi cần là hôm nay hoặc trước đó, bạn chọn lại nhé.'),
      askedById: idSchema,
    })
    .optional(),
})

const inClub = { memberStatus: { in: ['ACTIVE', 'PAUSED'] }, status: { not: 'INACTIVE' } } satisfies Prisma.UserWhereInput
const alumniWhere = { groups: { has: 'ALUMNI' }, mergedIntoId: null } satisfies Prisma.ContactWhereInput
const cardSelect = { order: true, link: true, photoFileId: true, invitedAt: true, answeredAt: true } satisfies Prisma.FaceCardSelect

const log = (request: FastifyRequest, tx: Prisma.TransactionClient, action: AuditActionName, targetType: string, targetId: string | null, metadata: Record<string, unknown>) =>
  audit(request, { action, targetType, targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)

const statusOf = (shown: boolean, card: { answeredAt: Date | null } | null | undefined) => (shown ? 'SHOWN' : card?.answeredAt ? 'DECLINED' : 'WAITING')

/** Mọi người trong CLB và cựu thành viên đã được đưa vào danh sách, kèm tình trạng đồng ý và số Zalo. Chỉ Ban Chủ nhiệm. */
export async function listAdminFaces(now = new Date()) {
  const [users, departments, contacts] = await Promise.all([
    db.user.findMany({
      where: inClub,
      select: {
        ...titleSelect(now),
        id: true,
        fullName: true,
        avatarUrl: true,
        cohort: true,
        tagline: true,
        phoneNumber: true,
        shareCode: true,
        faceCard: { select: { order: true, label: true, answeredAt: true } },
      },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    }),
    db.department.findMany({ where: { status: 'ACTIVE' }, select: { id: true, code: true, name: true }, orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
    db.contact.findMany({
      where: alumniWhere,
      select: {
        id: true,
        fullName: true,
        phoneNumber: true,
        email: true,
        pastRole: true,
        currentJob: true,
        cohort: true,
        major: true,
        doNotContactAt: true,
        updatedAt: true,
        faceCard: { select: cardSelect },
        user: { select: { id: true, fullName: true, avatarUrl: true, cohort: true, major: true, phoneNumber: true, status: true, shareCode: true, faceCard: { select: cardSelect } } },
      },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    }),
  ])
  const consents = await db.consentRecord.findMany({
    where: {
      purpose: 'PUBLIC_NAME',
      revokedAt: null,
      OR: [
        { subjectType: 'USER', targetType: null, targetId: null, subjectId: { in: [...users.map((user) => user.id), ...contacts.flatMap((contact) => contact.user?.id ?? [])] } },
        { subjectType: 'CONTACT', ...FACES_TARGET, subjectId: { in: contacts.map((contact) => contact.id) } },
      ],
    },
    select: { subjectId: true, askedAt: true, askedBy: { select: { fullName: true } } },
  })
  const consentOf = new Map(consents.map((row) => [row.subjectId, row]))
  const active = new Set(departments.map((department) => department.id))

  const alumni = contacts.map(({ user, faceCard: ownCard, doNotContactAt, ...contact }) => {
    const card = user ? user.faceCard : ownCard
    const consent = consentOf.get(user?.id ?? contact.id)
    return {
      order: card?.order ?? Number.MAX_SAFE_INTEGER,
      listed: !!card || !!consent,
      canAsk: !doNotContactAt,
      item: {
        ...contact,
        fullName: user?.fullName ?? contact.fullName,
        cohort: user?.cohort ?? contact.cohort,
        major: user?.major ?? contact.major,
        // Đã xin đừng liên hệ thì không trả số và email, để không nút nhắn nào hiện được.
        doNotContact: !!doNotContactAt,
        phoneNumber: doNotContactAt ? null : user ? user.phoneNumber : contact.phoneNumber,
        email: doNotContactAt || user ? null : contact.email,
        /** Có tài khoản thì tự trả lời và tự đổi ảnh, không ai làm thay. */
        userId: user?.id ?? null,
        shareCode: consent ? (user?.shareCode ?? null) : null,
        avatarUrl: user ? user.avatarUrl : card?.photoFileId ? `/api/portal/files/${card.photoFileId}` : null,
        link: card?.link ?? null,
        status: statusOf(!!consent, card),
        asked: consent?.askedAt ? { at: consent.askedAt, by: consent.askedBy?.fullName ?? null } : null,
      },
    }
  })

  return {
    departments,
    members: users
      .map((user) => ({ user, rank: faceRank(user) }))
      .sort((a, b) => compareRank(a.rank, b.rank))
      .map(({ user: { faceCard, roles, departmentId, department, ...user } }) => {
        const locked = lockedTitle({ roles })
        const shown = consentOf.has(user.id)
        return {
          ...user,
          shareCode: shown ? user.shareCode : null,
          /** 'board', id của ban, hoặc 'none' khi chưa vào ban nào */
          group: roles.some((grant) => grant.role === 'BOARD') ? 'board' : departmentId && active.has(departmentId) ? departmentId : 'none',
          department: department?.name ?? null,
          lockedTitle: locked,
          label: locked ? null : (faceCard?.label ?? null),
          status: statusOf(shown, faceCard),
        }
      }),
    alumni: alumni
      .filter((row) => row.listed)
      .sort((a, b) => a.order - b.order)
      .map((row) => row.item),
    candidates: alumni.filter((row) => !row.listed && row.canAsk).map(({ item: { id, fullName, pastRole } }) => ({ id, fullName, pastRole })),
  }
}

/** Mời lên trang Gương mặt qua chuông của từng người. Ai đã trả lời thì không hỏi lại. */
export async function inviteMembers(request: FastifyRequest) {
  const input = inviteSchema.parse(request.body)
  const picked = 'userIds' in input ? [...new Set(input.userIds)] : null
  const users = await db.user.findMany({
    where: picked ? { id: { in: picked }, memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } } : inClub,
    select: { id: true, faceCard: { select: { answeredAt: true } } },
  })
  if (picked && users.length !== picked.length) throw notFound('Tụi mình không tìm thấy bạn này.')
  const shown = await db.consentRecord.findMany({
    where: { subjectType: 'USER', purpose: 'PUBLIC_NAME', targetType: null, targetId: null, revokedAt: null, subjectId: { in: users.map((user) => user.id) } },
    select: { subjectId: true },
  })
  const answered = new Set(shown.map((row) => row.subjectId))
  const waiting = users.filter((user) => !user.faceCard?.answeredAt && !answered.has(user.id)).map((user) => user.id)
  if (picked && waiting.length === 0) throw conflict('Bạn ấy đã trả lời rồi, tụi mình không hỏi lại nữa nhé.')

  await db.$transaction(async (tx) => {
    const order = await nextFaceOrder(tx)
    await tx.faceCard.createMany({ data: waiting.map((userId, index) => ({ userId, order: order + index })), skipDuplicates: true })
    await tx.faceCard.updateMany({ where: { userId: { in: waiting }, answeredAt: null }, data: { invitedAt: new Date() } })
    for (const userId of waiting) await notify(tx, { type: 'FEATURE_INVITE', refId: userId, userIds: [userId] })
    if (waiting.length > 0) await log(request, tx, AUDIT_ACTIONS.FACE_INVITE, 'USER', waiting.length === 1 ? waiting[0]! : null, { count: waiting.length })
  })
  return { invited: waiting.length }
}

/** Đổi vai hiện trên thẻ. Vai lấy từ phân quyền thì phải đổi ở Phân quyền. */
export async function updateMemberLabel(request: FastifyRequest, userId: string) {
  const { label } = labelSchema.parse(request.body)
  const user = await db.user.findFirst({ where: { id: userId, ...inClub }, select: titleSelect(new Date()) })
  if (!user) throw notFound('Tụi mình không tìm thấy bạn này.')
  if (lockedTitle(user)) throw conflict('Vai này lấy từ phân quyền, bạn đổi ở mục Phân quyền giúp tụi mình nhé.')
  await db.$transaction(async (tx) => {
    const { count } = await tx.faceCard.updateMany({ where: { userId }, data: { label } })
    if (count === 0) await tx.faceCard.create({ data: { userId, label, order: await nextFaceOrder(tx) } })
    await log(request, tx, AUDIT_ACTIONS.FACE_UPDATE, 'USER', userId, { fields: ['label'] })
  })
  return { label }
}

/** Người sở hữu thẻ của một cựu thành viên: tài khoản nếu có, không thì dòng liên hệ. */
const ownerOf = (contact: { id: string; userId: string | null }) => (contact.userId ? { userId: contact.userId } : { contactId: contact.id })

/** Xếp thứ tự một nhóm: vị trí trong danh sách gửi lên là thứ tự mới. */
export async function reorderFaces(request: FastifyRequest) {
  const { group, ids } = orderSchema.parse(request.body)
  const owners =
    group === 'members'
      ? (await db.user.findMany({ where: { id: { in: ids }, ...inClub }, select: { id: true } })).map(({ id }) => ({ id, userId: id }))
      : await db.contact.findMany({ where: { id: { in: ids }, ...alumniWhere }, select: { id: true, userId: true } })
  if (owners.length !== ids.length) throw notFound('Danh sách vừa thay đổi, bạn tải lại trang giúp tụi mình nhé.')
  await db.$transaction(async (tx) => {
    const cards = owners.map((owner) => ({ ...ownerOf(owner), order: ids.indexOf(owner.id) }))
    await tx.faceCard.createMany({ data: cards, skipDuplicates: true })
    for (const { order, ...owner } of cards) await tx.faceCard.updateMany({ where: owner, data: { order } })
    await log(request, tx, AUDIT_ACTIONS.FACE_REORDER, 'FACE_CARD', null, { group, count: ids.length })
  })
  return { ok: true }
}

/** Đưa cựu thành viên vào danh sách để hỏi. Chưa đồng ý thì chưa hiện trên web. */
export async function addAlumni(request: FastifyRequest) {
  const contactIds = [...new Set(addSchema.parse(request.body).contactIds)]
  const contacts = await db.contact.findMany({ where: { id: { in: contactIds }, ...alumniWhere, doNotContactAt: null }, select: { id: true, userId: true } })
  if (contacts.length !== contactIds.length) throw notFound('Tụi mình không tìm thấy cựu thành viên này.')
  return db.$transaction(async (tx) => {
    const order = await nextFaceOrder(tx)
    const invitedAt = new Date()
    const { count } = await tx.faceCard.createMany({ data: contacts.map((contact, index) => ({ ...ownerOf(contact), order: order + index, invitedAt })), skipDuplicates: true })
    for (const { userId } of contacts) if (userId) await notify(tx, { type: 'FEATURE_INVITE', refId: userId, userIds: [userId] })
    await log(request, tx, AUDIT_ACTIONS.FACE_ADD, 'FACE_CARD', null, { count })
    return { added: count }
  })
}

async function loadAlumnus(id: string) {
  const contact = await db.contact.findFirst({ where: { id, ...alumniWhere }, select: { id: true, userId: true } })
  if (!contact) throw notFound('Tụi mình không tìm thấy cựu thành viên này.')
  return contact
}

/** Sửa thẻ cựu thành viên và ghi câu trả lời đồng ý khi bạn ấy không có tài khoản để tự bấm (MEM-12). */
export async function updateAlumnus(request: FastifyRequest, id: string) {
  const { updatedAt, currentJob, link, photoFileId, zaloConsent } = alumnusSchema.parse(request.body)
  const contact = await loadAlumnus(id)
  if (contact.userId && (zaloConsent || photoFileId !== undefined)) {
    throw conflict('Bạn ấy còn tài khoản nên tự trả lời và tự đổi ảnh trên Portal, tụi mình không làm thay được.')
  }
  if (photoFileId) await assertPhoto(photoFileId, currentUser(request).id, id)
  if (zaloConsent && !(await db.user.count({ where: { id: zaloConsent.askedById, ...inClub } }))) {
    throw new z.ZodError([{ code: 'custom', path: ['zaloConsent', 'askedById'], message: 'Bạn chọn lại người đã hỏi giúp tụi mình nhé.', input: undefined }])
  }

  await db.$transaction(async (tx) => {
    // Luôn đổi updatedAt của dòng liên hệ, để hai người sửa cùng lúc thì người sau biết.
    const { count } = await tx.contact.updateMany({
      where: { id, updatedAt: new Date(updatedAt) },
      data: { updatedAt: new Date(), ...(currentJob === undefined ? {} : { currentJob }) },
    })
    if (count === 0) throw conflict('Có người vừa sửa thông tin của bạn ấy. Bạn tải lại rồi sửa tiếp giúp tụi mình nhé.')
    const owner = ownerOf(contact)
    const data = {
      ...(link === undefined ? {} : { link }),
      ...(photoFileId === undefined ? {} : { photoFileId }),
      ...(zaloConsent ? { answeredAt: new Date() } : {}),
    }
    const card = await tx.faceCard.updateMany({ where: owner, data })
    if (card.count === 0) await tx.faceCard.create({ data: { ...owner, ...data, order: await nextFaceOrder(tx) } })

    const fields = Object.entries({ currentJob, link, photoFileId }).flatMap(([field, value]) => (value === undefined ? [] : [field]))
    if (fields.length > 0) await log(request, tx, AUDIT_ACTIONS.FACE_UPDATE, 'CONTACT', id, { fields })
    if (!zaloConsent) return
    // Ghi lại lần nữa thì dòng cũ hết hiệu lực, chỉ còn câu trả lời mới nhất.
    await revokeAll(tx, id)
    const { askedById, askedOn } = zaloConsent
    for (const purpose of PUBLIC_PURPOSES) {
      await recordConsent(tx, { subjectType: 'CONTACT', subjectId: id, purpose, ...FACES_TARGET }, { askedById, askedAt: startOfVnDay(askedOn), evidence: 'Hỏi qua Zalo' })
    }
    await log(request, tx, AUDIT_ACTIONS.CONSENT_RECORD, 'CONTACT', id, { purposes: PUBLIC_PURPOSES, askedById, askedOn })
  })
  return { ok: true }
}

const revokeAll = (tx: Prisma.TransactionClient, contactId: string) =>
  tx.consentRecord.updateMany({
    where: { subjectType: 'CONTACT', subjectId: contactId, ...FACES_TARGET, purpose: { in: [...PUBLIC_PURPOSES] }, revokedAt: null },
    data: { revokedAt: new Date() },
  })

/** Ảnh do chính người đang sửa tải lên, đã quét xong; hoặc là ảnh thẻ đang dùng. */
async function assertPhoto(fileId: string, uploadedById: string, contactId: string) {
  const file = await db.storedFile.findFirst({
    where: { id: fileId, purpose: 'AVATAR', OR: [{ uploadedById }, { faceCards: { some: { contactId } } }] },
    select: { scanStatus: true },
  })
  if (file?.scanStatus === 'CLEAN') return
  const message =
    file?.scanStatus === 'PENDING'
      ? 'Ảnh đang được kiểm tra an toàn, bạn chờ một phút rồi lưu lại nhé.'
      : 'Tụi mình không dùng được ảnh này, bạn tải ảnh khác lên giúp nhé.'
  throw new z.ZodError([{ code: 'custom', path: ['photoFileId'], message, input: undefined }])
}

/** Bạn ấy không muốn hiện, hoặc đổi ý: gỡ khỏi web ngay và ghi là đã trả lời. */
export async function withdrawAlumnus(request: FastifyRequest, id: string) {
  const contact = await loadAlumnus(id)
  if (contact.userId) throw conflict('Bạn ấy còn tài khoản nên tự đổi ở mục Quyền riêng tư, tụi mình không làm thay được.')
  await db.$transaction(async (tx) => {
    const { count } = await tx.faceCard.updateMany({ where: { contactId: id }, data: { answeredAt: new Date() } })
    if (count === 0) throw notFound('Bạn ấy chưa có trong danh sách. Bạn tải lại trang rồi thử lại nhé.')
    const { count: revoked } = await revokeAll(tx, id)
    await log(request, tx, AUDIT_ACTIONS.CONSENT_WITHDRAW, 'CONTACT', id, { revoked })
  })
  return { ok: true }
}
