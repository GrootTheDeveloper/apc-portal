import { randomInt } from 'node:crypto'

import type { FastifyRequest } from 'fastify'
import QRCode from 'qrcode'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { formatVnDateTime } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'

// Mã điểm danh 6 số chiếu tại buổi (EVT-16). Mã KHÔNG được vào URL, log hay audit (OPS-11).

const HOUR_MS = 60 * 60 * 1000

/** Mã mở trước giờ bắt đầu 60 phút và tự hết sau giờ kết thúc 12 giờ. */
export const checkInWindow = ({ startAt, endAt }: { startAt: Date; endAt: Date }) => ({
  opensAt: new Date(startAt.getTime() - HOUR_MS),
  closesAt: new Date(endAt.getTime() + 12 * HOUR_MS),
})

/** Các cột cần để biết mã của buổi còn dùng được không. */
export const checkInSelect = {
  status: true,
  startAt: true,
  endAt: true,
  postponedAt: true,
  attendanceFinalizedAt: true,
} satisfies Prisma.EventSelect

/** Vì sao chưa điểm danh bằng mã được; null là được. */
export function checkInBlocked(event: Prisma.EventGetPayload<{ select: typeof checkInSelect }>, now = new Date()): string | null {
  const { opensAt, closesAt } = checkInWindow(event)
  if (event.status !== 'PUBLISHED' && event.status !== 'ENDED') return 'Buổi này chưa công bố, đã hủy hoặc đã lưu trữ nên không điểm danh bằng mã được.'
  if (event.attendanceFinalizedAt) return 'Buổi này đã chốt điểm danh nên mã không còn dùng được.'
  if (event.postponedAt) return 'Buổi này đang hoãn nên chưa mở điểm danh.'
  if (now < opensAt) return `Mã điểm danh mở từ ${formatVnDateTime(opensAt)}. Bạn quay lại lúc đó nhé.`
  if (now > closesAt) return 'Buổi này đã xong khá lâu nên mã không còn dùng được.'
  return null
}

const newCode = () => String(randomInt(1_000_000)).padStart(6, '0')

/** Sinh mã nếu buổi chưa có; mở lại vẫn mã cũ. Trả null khi buổi vừa được chốt. */
async function ensureCode(request: FastifyRequest, eventId: string) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const { count } = await db.event.updateMany({
        where: { id: eventId, checkInCode: null, attendanceFinalizedAt: null },
        data: { checkInCode: newCode(), checkInOpenedAt: new Date() },
      })
      if (count === 1) {
        await audit(request, {
          action: AUDIT_ACTIONS.EVENT_CHECKIN,
          targetType: 'EVENT',
          targetId: eventId,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          metadata: { opened: true },
        })
      }
      const event = await db.event.findUnique({ where: { id: eventId }, select: { checkInCode: true, attendanceFinalizedAt: true } })
      return event?.attendanceFinalizedAt ? null : (event?.checkInCode ?? null)
    } catch (error) {
      // Trùng mã của buổi khác thì thử số khác.
      if ((error as { code?: string }).code !== 'P2002') throw error
    }
  }
  throw new Error('Không sinh được mã điểm danh sau nhiều lần thử.')
}

/** Mở mã để chiếu. Mã đứng sau dấu # trong link nên không tới máy chủ, không vào log. */
export async function openCheckIn(request: FastifyRequest, eventId: string, webUrl: string) {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { title: true, ...checkInSelect } })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const blocked = checkInBlocked(event)
  if (blocked) throw conflict(blocked)
  const code = await ensureCode(request, eventId)
  if (!code) throw conflict('Buổi này vừa được chốt điểm danh nên mã không còn dùng được.')
  return {
    title: event.title,
    code,
    address: `${new URL(webUrl).host}/vao`,
    qrSvg: await QRCode.toString(`${webUrl}/check-in#${code}`, {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#081F3D', light: '#FFFFFF' },
    }),
    ...(await getCheckInScreen(eventId)),
  }
}

/** Số liệu màn chiếu, đọc lại vài giây một lần. Cả phòng nhìn thấy, nên khách chỉ hiện tên gọi. */
export async function getCheckInScreen(eventId: string) {
  const present = { eventId, status: 'REGISTERED', attendanceStatus: 'PRESENT' } satisfies Prisma.EventRegistrationWhereInput
  const [event, count, latest] = await Promise.all([
    db.event.findUnique({ where: { id: eventId }, select: { checkInCode: true, ...checkInSelect } }),
    db.eventRegistration.count({ where: present }),
    db.eventRegistration.findFirst({
      where: { ...present, checkedInAt: { not: null } },
      orderBy: [{ checkedInAt: 'desc' }, { id: 'desc' }],
      select: { user: { select: { fullName: true, avatarUrl: true } }, guestFullName: true },
    }),
  ])
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  return {
    open: event.checkInCode !== null && checkInBlocked(event) === null,
    present: count,
    latest: latest && {
      name: latest.user?.fullName ?? latest.guestFullName?.trim().split(/\s+/).at(-1) ?? 'Khách',
      avatarUrl: latest.user?.avatarUrl ?? null,
    },
  }
}
