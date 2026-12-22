import { useRef } from 'react'

import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { zaloLink } from '../../../../lib/zalo'
import { type ContactRow, greetingText, inviteText, type OpenRound } from './contactText'

type Reachable = Pick<ContactRow, 'id' | 'fullName' | 'phoneNumber' | 'email' | 'keepsContact' | 'partnerKind'>

/** Có số thì Nhắn Zalo, không có thì Gửi email. Người đã xin đừng liên hệ thì API không trả số lẫn email nên không có nút nào. */
export function ReachButton({ person }: { person: Reachable }) {
  const { phoneNumber, email } = person
  if (zaloLink(phoneNumber)) return <ZaloButton phone={phoneNumber} text={greetingText(person)} />
  if (!email) return null
  return (
    <a href={`mailto:${email}`} className={buttonClass('blue')}>
      <Icon name="mail" className="text-[20px]" />
      Gửi email
    </a>
  )
}

/** Mời nộp đơn: chép tin, mở Zalo (hoặc soạn email) rồi ghi là Đã mời. Chưa có đợt nào nhận đơn thì nút xám. */
export function InviteButton({ person, round, onInvited }: { person: Reachable; round: OpenRound; onInvited: () => void }) {
  const toast = useToast()
  const { id, fullName, phoneNumber, email } = person
  const label = 'Mời nộp đơn'
  const sending = useRef(false)

  async function markInvited() {
    // Bấm hai lần liền thì chỉ ghi một lần.
    if (sending.current) return
    sending.current = true
    try {
      await api(`/admin/contacts/${encodeURIComponent(id)}/invite`, { method: 'POST' })
      toast(`Đã ghi là đã mời ${fullName}`)
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa ghi được là đã mời. Bạn bấm lại giúp nhé.')
    }
    sending.current = false
    onInvited()
  }

  if (!round) {
    return (
      <button type="button" disabled className={buttonClass('blue')}>
        <Icon name="send" className="text-[20px]" />
        {label}
      </button>
    )
  }
  const text = inviteText(fullName, round)
  if (zaloLink(phoneNumber)) return <ZaloButton phone={phoneNumber} text={text} label={label} icon="send" onSent={() => void markInvited()} />
  if (!email) return null
  return (
    <a href={`mailto:${email}?${new URLSearchParams({ subject: 'APC mời bạn nộp đơn', body: text }).toString().replaceAll('+', '%20')}`} className={buttonClass('blue')} onClick={() => void markInvited()}>
      <Icon name="send" className="text-[20px]" />
      {label}
    </a>
  )
}
