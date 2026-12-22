import { applyPath, shortDate } from '../../../layouts/siteData'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import type { RecruitmentRound } from '../../recruitment/types'
import { isAccepting } from './inviteText'

export const REMINDERS_PATH = '/admin/recruitment/reminders'

/** Tin gửi các bạn đang chờ; `round` trống hoặc chưa nhận đơn thì chỉ báo là tụi mình vẫn nhớ. */
export function waitingMessage(round: RecruitmentRound | undefined, origin = window.location.origin, now = new Date()) {
  if (!round || !isAccepting(round, now)) return 'Chào bạn, tụi mình là APC đây. Cảm ơn bạn đã để lại tên chờ đợt tuyển mới. Khi mở đợt, tụi mình sẽ nhắn bạn link nộp đơn ngay nhé.'
  return `Chào bạn, đợt tuyển APC ${yearLabel(round.clubYear ?? schoolYearOf(round.opensAt))} đã mở rồi! Bạn có thể nộp đơn tới ${shortDate(round.closesAt)} tại ${origin}${applyPath(round)} nhé.`
}
