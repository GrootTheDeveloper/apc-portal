import { useState } from 'react'

import { useApi } from '../hooks/useApi'
import { useUnsaved } from '../hooks/useUnsaved'
import { fillTemplate } from '../lib/email'
import { copyText, zaloLink } from '../lib/zalo'
import { ModalCloseButton, ModalTitle } from './AdminModal'
import { Button } from './Button'
import { Icon } from './Icon'
import { PersonAvatar } from './PersonAvatar'
import { ZaloButton } from './ZaloButton'

export type NewPassword = {
  id: string
  fullName: string
  /** chỉ Ban Chủ nhiệm cấp được mật khẩu, và luôn thấy email */
  email?: string | undefined
  phoneNumber?: string | null | undefined
  department?: string | null
  avatarUrl?: string | null
  temporaryPassword: string
}

type Props = {
  /** tên modal, vd "Đã thêm 5 bạn" */
  title: string
  people: readonly NewPassword[]
}

/** Dùng khi chưa tải được lời nhắn đã lưu, để mật khẩu vừa cấp vẫn gửi đi được. */
const DEFAULT_MESSAGE =
  'Chào {Tên}, mật khẩu tạm của bạn là {Mật khẩu}.\nBạn vào {Trang đăng nhập}, đăng nhập bằng email {Email đăng nhập} rồi đặt mật khẩu riêng trong 72 giờ nhé.'

/**
 * Bước hoàn tất trong AdminModal: mật khẩu tạm của từng bạn, nhắn riêng từng người. Mật khẩu chỉ hiện ở đây nên đóng khi
 * còn người chưa được nhắn thì hỏi lại; không có nút chép cả danh sách.
 */
export function TemporaryPasswords({ title, people }: Props) {
  // Lời nhắn lấy từ mục Mẫu lời nhắn, mật khẩu được điền ngay trên máy này chứ không gửi lên API.
  const templates = useApi<{ items: { key: string; body: string }[] }>('/admin/message-templates')
  const template = templates.data?.items.find((item) => item.key === 'TEMPORARY_PASSWORD')?.body ?? DEFAULT_MESSAGE
  const [sent, setSent] = useState<readonly string[]>([])
  const left = people.length - sent.length
  const one = people.length === 1
  useUnsaved(left > 0, undefined, {
    title: one ? 'Bạn chưa nhắn mật khẩu tạm' : `Còn ${left} bạn chưa được nhắn`,
    text: 'Mật khẩu tạm chỉ hiện ở đây. Nếu bạn đóng bây giờ, bạn cần cấp lại mật khẩu cho người chưa được nhắn.',
    leave: 'Đóng luôn',
    stay: 'Nhắn tiếp',
  })
  const markSent = (id: string) => setSent((current) => (current.includes(id) ? current : [...current, id]))

  return (
    <>
      <ModalTitle note={one ? (left > 0 ? 'Chưa nhắn Zalo' : 'Đã nhắn') : `Đã nhắn cho ${sent.length} trên ${people.length} bạn`}>{title}</ModalTitle>
      <div className="grid gap-3 pb-3">
        <ul className="grid gap-[7px]">
          {people.map((person) => {
            const text = fillTemplate(template, {
              'Tên': person.fullName.trim().split(/\s+/).at(-1),
              'Trang đăng nhập': `${window.location.origin}/login`,
              'Email đăng nhập': person.email,
              'Mật khẩu': person.temporaryPassword,
            }).text
            return (
              <li key={person.id} className="flex flex-wrap items-center gap-2.5 rounded-[10px] bg-soft py-[7px] pl-[11px] pr-2">
                <PersonAvatar name={person.fullName} src={person.avatarUrl} size={38} />
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="font-extrabold [overflow-wrap:anywhere]">{person.fullName}</p>
                  <p className="text-[14px] text-muted">{person.department ?? 'Chưa có ban'}</p>
                </div>
                <code className="select-all rounded-[7px] bg-paper px-2 py-[5px] text-center font-code text-[15px] font-bold max-sm:order-last max-sm:basis-full">{person.temporaryPassword}</code>
                {sent.includes(person.id) ? (
                  <span role="status" className="inline-flex min-h-11 items-center gap-1.5 px-1.5 font-extrabold text-apc-blue-deep">
                    <Icon name="check_circle" className="text-[21px]" />
                    Đã nhắn
                  </span>
                ) : zaloLink(person.phoneNumber) ? (
                  <ZaloButton phone={person.phoneNumber} text={text} onSent={() => markSent(person.id)} />
                ) : (
                  // Chưa có số Zalo: chép tin rồi tự gửi qua chỗ khác.
                  <Button variant="blue" onClick={async () => (await copyText(text)) && markSent(person.id)}>
                    <Icon name="content_copy" className="text-[20px]" />
                    Chép tin
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
        <p className="admin-note admin-note-gold !mb-0 flex items-start gap-2.5">
          <Icon name="lock" className="text-[20px]" />
          {one
            ? 'Mật khẩu này có hiệu lực trong 72 giờ và chỉ hiện ở đây. Bạn nhắn riêng cho bạn ấy, tránh dán vào nhóm nhé.'
            : 'Mật khẩu tạm có hiệu lực trong 72 giờ và chỉ hiện ở đây. Bạn nhắn riêng cho từng bạn, tránh dán vào nhóm nhé.'}
        </p>
      </div>
      <div className="admin-actions">
        <ModalCloseButton className="!bg-ink !text-paper !shadow-none hover:!bg-ink/90">Đã xong</ModalCloseButton>
      </div>
    </>
  )
}
