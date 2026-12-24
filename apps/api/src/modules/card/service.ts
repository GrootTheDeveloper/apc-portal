import type { FastifyRequest } from 'fastify'
import QRCode from 'qrcode'

import { db } from '../../db/client.js'
import { AuditCategory, AuditResult } from '../../db/generated/client.js'
import { genOf } from '../../lib/clubYear.js'
import { AUDIT_ACTIONS, audit } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { ensureShareCode, isAdvisor, isBoard, memberTitle, newShareCode, titleSelect } from '../faces/people.js'
import { webConsents } from '../privacy/consents.service.js'

/**
 * Thẻ của chính mình, cũng là bản xem trước của trang Gương mặt. Không có MSSV vì ảnh thẻ được đăng lên mạng. Trang đang ẩn
 * thì chưa có mã chia sẻ và mã QR, vì ai quét cũng không mở được gì.
 */
async function cardPayload(userId: string, webUrl: string, now = new Date()) {
  const [user, web] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        ...titleSelect(now),
        department: { select: { name: true, code: true } },
        fullName: true,
        cohort: true,
        tagline: true,
        avatarUrl: true,
        avatarCutout: true,
        major: true,
        joinedAt: true,
        faceCard: { select: { label: true, invitedAt: true, answeredAt: true } },
      },
    }),
    webConsents(userId),
  ])
  const shareCode = web.name ? await ensureShareCode(userId) : null
  const shareUrl = shareCode && `${webUrl}/m/${shareCode}`
  return {
    fullName: user.fullName,
    title: memberTitle(user),
    cohort: user.cohort,
    tagline: user.tagline,
    avatarUrl: user.avatarUrl,
    avatarCutout: user.avatarCutout,
    major: user.major,
    gen: genOf(user.joinedAt),
    /** Chọn màu thẻ: `board`, `advisor`, mã ban, hoặc null khi chưa vào ban. */
    team: isBoard(user) ? 'board' : isAdvisor(user) ? 'advisor' : (user.department?.code ?? null),
    /** Trưởng ban, Ban Chủ nhiệm, Ban Cố vấn: thẻ có nền riêng. */
    lead: user.roles.length > 0 || isAdvisor(user),
    /** Khách đang thấy gì của mình; `name` tắt là cả trang ẩn. */
    web,
    /** Ban Chủ nhiệm mời lên trang Gương mặt mà mình chưa trả lời. */
    invited: !!user.faceCard?.invitedAt && !user.faceCard.answeredAt && !web.name,
    shareCode,
    shareUrl,
    qrSvg: shareUrl && (await QRCode.toString(shareUrl, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#081F3D' } })),
  }
}

export async function getMyCard(request: FastifyRequest, webUrl: string) {
  return cardPayload(currentUser(request).id, webUrl)
}

/** Đổi mã mới; mã cũ hết hiệu lực ngay (link/QR đã in không còn mở được hồ sơ). */
export async function rotateMyCard(request: FastifyRequest, webUrl: string) {
  const { id } = currentUser(request)
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { shareCode: newShareCode() } })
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
  return cardPayload(id, webUrl)
}
