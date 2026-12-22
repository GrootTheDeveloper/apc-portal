import { isDeepStrictEqual } from 'node:util'

import type { FastifyRequest } from 'fastify'
import QRCode from 'qrcode'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { cleanCode, publicCode } from '../../lib/ids.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { currentSigner } from '../events/certificates.js'
import { lookupInput } from '../lookup/input.js'
import { lockUser } from '../privacy/consents.service.js'
import { buildTenure, type TenureContent } from './tenure.js'

type EventContent = { eventTitle: string; startAt: string; location: string }
/** Giấy khen của một học kỳ. */
export type PraiseContent = { year: number; term: number; reason: string }

const paperSelect = {
  id: true,
  code: true,
  kind: true,
  recipientName: true,
  roleLabel: true,
  signerName: true,
  content: true,
  issuedAt: true,
  user: { select: { studentId: true, className: true } },
  registration: { select: { guestStudentId: true, guestClass: true } },
} satisfies Prisma.CertificateSelect

/** Phần chữ của giấy, tùy loại: một buổi, các giai đoạn ở CLB, hoặc lý do được khen. */
function contentOf({ kind, content }: { kind: string; content: Prisma.JsonValue }) {
  const as = <T>(...kinds: string[]) => (kinds.includes(kind) ? (content as unknown as T) : null)
  return { event: as<EventContent>('ATTENDANCE', 'CONTEST'), tenure: as<TenureContent>('TENURE'), praise: as<PraiseContent>('PRAISE') }
}

/** Mọi thứ cần để in một tờ giấy. MSSV và lớp đọc từ hồ sơ lúc in, không chép vào giấy. */
async function toPaper(row: Prisma.CertificateGetPayload<{ select: typeof paperSelect }>, webUrl: string) {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    recipientName: row.recipientName,
    studentId: row.user?.studentId ?? row.registration?.guestStudentId ?? null,
    className: row.user?.className ?? row.registration?.guestClass ?? null,
    roleLabel: row.roleLabel,
    signerName: row.signerName,
    issuedAt: row.issuedAt,
    ...contentOf(row),
    qrSvg: await QRCode.toString(`${webUrl}/certificates/${row.code}`, {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#081F3D', light: '#FFFFFF' },
    }),
  }
}

const PAPER_NOT_FOUND = 'Tụi mình không tìm thấy giấy này, hoặc giấy đã được thu hồi.'

export async function getMyCertificate(request: FastifyRequest, id: string, webUrl: string) {
  const row = await db.certificate.findFirst({ where: { id, userId: currentUser(request).id, revokedAt: null }, select: paperSelect })
  if (!row) throw notFound(PAPER_NOT_FOUND)
  return toPaper(row, webUrl)
}

/** Khách lấy giấy bằng email và mã vé, vì mã trên giấy thì ai cầm giấy cũng đọc được. */
export async function getGuestCertificate(rawInput: unknown, webUrl: string) {
  const { email, code } = lookupInput.parse(rawInput)
  const row = await db.certificate.findFirst({
    where: { revokedAt: null, kind: { not: 'TENURE' }, registration: { registrationCode: code, guestEmail: email } },
    orderBy: { issuedAt: 'desc' },
    select: paperSelect,
  })
  if (!row) throw notFound(PAPER_NOT_FOUND)
  return toPaper(row, webUrl)
}

const tenureRequest = z.strictObject({ kind: z.literal('TENURE') })

/** Giấy thời gian và vai trò: mỗi người một tờ. Từ lần trước chưa có gì đổi thì trả lại tờ cũ, có đổi thì cấp lại với cùng mã. */
export async function issueTenure(request: FastifyRequest) {
  const { id: userId } = currentUser(request)
  tenureRequest.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockUser(tx, userId)
    const current = await tx.certificate.findFirst({
      where: { userId, kind: 'TENURE' },
      select: { id: true, recipientName: true, content: true, revokedAt: true },
    })
    if (current?.revokedAt) throw conflict('Giấy này của bạn đã được thu hồi. Bạn nhắn Ban Chủ nhiệm để tụi mình xem lại giúp nhé.')
    const content = await buildTenure(tx, userId)
    const { fullName: recipientName } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { fullName: true } })
    if (current && current.recipientName === recipientName && isDeepStrictEqual(current.content, content)) return { id: current.id }

    const data = { recipientName, content, signerName: await currentSigner(tx), issuedAt: new Date(), issuedById: userId }
    const { id } = current
      ? await tx.certificate.update({ where: { id: current.id }, data, select: { id: true } })
      : await tx.certificate.create({ data: { ...data, code: publicCode(), kind: 'TENURE', userId }, select: { id: true } })
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.CERTIFICATE_ISSUE,
        targetType: 'CERTIFICATE',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { kind: 'TENURE', reissued: current !== null },
      },
      tx,
    )
    return { id }
  })
}

const verifyInput = z.strictObject({
  code: z
    .string()
    .max(40)
    .transform(cleanCode)
    .pipe(z.string().min(1, 'Bạn nhập mã in cạnh ô QR giúp tụi mình nhé.')),
})

/** Ai cầm giấy cũng kiểm được: chỉ những gì đã in trên giấy, trừ MSSV và lớp. Đã thu hồi thì chỉ còn ngày thu hồi. */
export async function verifyCertificate(rawInput: unknown) {
  const { code } = verifyInput.parse(rawInput)
  const row = await db.certificate.findUnique({
    where: { code },
    select: { code: true, kind: true, recipientName: true, roleLabel: true, content: true, issuedAt: true, revokedAt: true },
  })
  if (!row) throw notFound('Tụi mình chưa tìm thấy giấy xác nhận.')
  if (row.revokedAt) return { valid: false as const, code, revokedAt: row.revokedAt }
  const { event, tenure, praise } = contentOf(row)
  return {
    valid: true as const,
    code,
    recipientName: row.recipientName,
    roleLabel: row.roleLabel,
    issuedAt: row.issuedAt,
    event,
    // Số buổi của từng giai đoạn chỉ có trên tờ giấy.
    tenure: tenure && { joinedAt: tenure.joinedAt, leftAt: tenure.leftAt, periods: tenure.periods.map(({ from, role }) => ({ from, role })) },
    // Lý do khen cũng chỉ có trên tờ giấy.
    praise: praise && { year: praise.year, term: praise.term },
  }
}
