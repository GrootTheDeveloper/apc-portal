import type { ButtonVariant } from '../../../../components/buttonClass'
import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { ZaloButton } from '../../../../components/ZaloButton'
import { api, ApiError } from '../../../../lib/api'
import { zaloLink } from '../../../../lib/zalo'
import type { InterviewItem } from '../../../recruitment/types'

type InviteButtonProps = {
  roundId: string
  interview: Pick<InterviewItem, 'id' | 'startAt' | 'message'>
  applicant: Pick<InterviewItem['application'], 'applicantEmail' | 'phoneNumber'>
  variant?: ButtonVariant
  onSent: () => void
  /** chưa ghi lại được là đã nhắn, vd giờ hẹn vừa có người đổi */
  onFail: (message: string) => void
}

/** Nhắn giờ hẹn cho một bạn qua Zalo, không có số Zalo thì gửi email, rồi ghi lại là đã nhắn. */
export function InviteButton({ roundId, interview, applicant, variant = 'blue', onSent, onFail }: InviteButtonProps) {
  if (!interview.message) return null

  const sent = () =>
    void api(`/admin/recruitment/${roundId}/interviews/${interview.id}/invited`, { body: { startAt: interview.startAt } }).then(onSent, (error: unknown) =>
      onFail(error instanceof ApiError ? error.message : 'Tụi mình chưa ghi lại được là bạn đã nhắn. Bạn bấm lại giúp nhé.'),
    )

  if (zaloLink(applicant.phoneNumber)) return <ZaloButton phone={applicant.phoneNumber} text={interview.message} variant={variant} onSent={sent} />
  return (
    <a href={`mailto:${applicant.applicantEmail}?subject=${encodeURIComponent('[APC] Mời bạn phỏng vấn')}&body=${encodeURIComponent(interview.message)}`} className={buttonClass(variant)} onClick={sent}>
      <Icon name="mail" className="text-[20px]" />
      Gửi email
    </a>
  )
}
