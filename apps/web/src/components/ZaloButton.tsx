import { useState } from 'react'

import { copyText, zaloLink } from '../lib/zalo'
import { AdminModal } from './AdminModal'
import { buttonClass, type ButtonVariant } from './buttonClass'
import { CopyMessage } from './CopyMessage'
import { Icon } from './Icon'

type ZaloButtonProps = {
  phone: string | null | undefined
  /** tin chép sẵn, người gửi chỉ việc dán vào khung chat */
  text: string
  /** gọi ngay sau cú bấm, vd ghi lại đã nhắn bạn này */
  onSent?: () => void
  /** nút vuông chỉ có icon, dùng trong danh sách người: tên để trình đọc màn hình biết nhắn ai */
  compactName?: string
  /** chữ và icon khi nút nói rõ việc hơn, vd "Mời nộp đơn" */
  label?: string
  icon?: string
  /** mặc định xanh; viền trắng khi đã nhắn rồi hoặc cạnh đó có việc cần làm hơn */
  variant?: ButtonVariant
}

/**
 * Nhắn một người: chép tin rồi mở khung chat Zalo của người đó ở tab mới. Web không tự gửi. Chưa có số Zalo đúng dạng thì
 * không hiện nút. Là link thật nên trình duyệt không chặn cửa sổ mới.
 */
export function ZaloButton({ phone, text, onSent, compactName, label = 'Nhắn Zalo', icon = 'chat', variant = 'blue' }: ZaloButtonProps) {
  const [failed, setFailed] = useState(false)
  const link = zaloLink(phone)
  if (!link) return null
  return (
    <>
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        className={compactName ? 'grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft text-apc-blue hover:bg-apc-blue-pale' : buttonClass(variant)}
        title={compactName && `${label} cho ${compactName}`}
        onClick={() => {
          void copyText(text).then((copied) => setFailed(!copied))
          onSent?.()
        }}
      >
        <Icon name={icon} className="text-[20px]" />
        <span className={compactName ? 'sr-only' : undefined}>{label}{compactName && ` cho ${compactName}`}</span>
        <span className="sr-only"> (mở tab mới, tin đã được chép sẵn)</span>
      </a>
      {failed && (
        <AdminModal narrow title="Bạn chép tin này giúp tụi mình nhé" onClose={() => setFailed(false)}>
          <CopyMessage text={text} to="person" />
        </AdminModal>
      )}
    </>
  )
}
