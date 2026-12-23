import { shortDate } from '../../layouts/siteData'
import { formatTime } from '../../lib/format'
import { capitalize, formatDay } from '../../lib/when'
import { roundPhase } from './roundPhase'
import type { RecruitmentRound } from './types'

/** Bốn mốc từ nộp đơn tới buổi đầu. Mốc nào chưa có ngày hoặc đã qua thì nói chung, không hiện ngày cũ. */
export function roundSteps(round: RecruitmentRound | null, now = new Date()) {
  const ahead = (value: string | null | undefined) => (value && new Date(value) > now ? value : null)
  const phase = round && roundPhase(round, now)
  const [resultsBy, firstMeetingAt] = [ahead(round?.resultsBy), ahead(round?.firstMeetingAt)]
  const where = { ONLINE: 'online', IN_PERSON: 'gặp trực tiếp', any: 'gặp trực tiếp hoặc online' }[round?.interviewMode ?? 'any']
  return [
    {
      title: 'Nộp đơn',
      open: phase === 'open',
      text: phase === 'open' ? `Nhận đơn tới ${shortDate(round!.closesAt)}, điền khoảng 3 phút` : phase === 'upcoming' ? `Mở nhận đơn lúc ${formatTime(round!.opensAt)} ${formatDay(round!.opensAt)}, điền khoảng 3 phút` : 'Điền khoảng 3 phút khi đợt mới mở',
      circle: 'bg-apc-red text-paper',
    },
    { title: 'Phỏng vấn', open: false, text: `Hẹn riêng từng bạn, 15 tới 30 phút, ${where}`, circle: 'bg-apc-gold text-ink' },
    { title: 'Báo kết quả', open: false, text: resultsBy ? `Chậm nhất ${shortDate(resultsBy)}, tụi mình nhắn bạn qua Zalo` : 'Tụi mình nhắn bạn qua Zalo', circle: 'bg-apc-blue text-paper' },
    { title: 'Buổi đầu tiên', open: false, text: firstMeetingAt ? `${capitalize(formatDay(firstMeetingAt))}, ${formatTime(firstMeetingAt)}` : 'Tụi mình báo ngày giờ khi có kết quả', circle: 'bg-ink text-paper' },
  ]
}
