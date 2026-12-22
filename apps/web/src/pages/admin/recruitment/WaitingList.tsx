import { useState } from 'react'

import { ModalCloseButton, ModalTitle } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { CopyMessage } from '../../../components/CopyMessage'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import type { RecruitmentReminder, RecruitmentRound } from '../../recruitment/types'
import { isAccepting } from './inviteText'
import { REMINDERS_PATH, waitingMessage } from './waitingText'

const FIRST_ROWS = 5

/** Nội dung hộp nhắn các bạn đã ghi tên chờ. Chỉ ghi Đã nhắn khi đợt đang nhận đơn, vì nhắn xong là tên sẽ được xóa. */
export function WaitingList({ round }: { round?: RecruitmentRound }) {
  const { data, loading, error, reload } = useApi<{ items: RecruitmentReminder[] }>(REMINDERS_PATH)
  const [open, setOpen] = useState(false)
  const [own, setOwn] = useState<string | null>(null)
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set())
  const [problem, setProblem] = useState('')
  const accepting = !!round && isAccepting(round)
  const message = waitingMessage(round)
  // Chưa mở đợt thì chỉ còn các bạn chưa được nhắn, khớp với con số ở màn ngoài.
  const items = (data?.items ?? []).filter((item) => accepting || !item.contactedAt)
  const isSent = (item: RecruitmentReminder) => sent.has(item.id) || item.contactedAt !== null

  async function mark(id: string) {
    setProblem('')
    setSent((current) => new Set(current).add(id))
    try {
      await api(`${REMINDERS_PATH}/${id}/contacted`, { body: {} })
    } catch (caught) {
      setSent((current) => new Set([...current].filter((item) => item !== id)))
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa ghi lại được là bạn đã nhắn. Bạn thử lại giúp nhé.')
      if (caught instanceof ApiError && caught.status === 404) reload()
    }
  }

  return (
    <div>
      {items.length > 0 && <ModalTitle>{`Nhắn ${items.length} bạn đang chờ`}</ModalTitle>}
      <div className="px-2 pb-4">
        <AsyncState loading={loading} error={error} empty={items.length === 0} emptyText="Chưa có bạn nào đang chờ" emptyNote="Khi có bạn để lại tên ở trang Gia nhập, bạn ấy sẽ hiện ở đây." onRetry={reload}>
          <p className="mb-3">
            {accepting
              ? 'Khi bạn bấm Nhắn Zalo cho từng bạn, web sẽ chép sẵn tin nhắn rồi mở khung chat. Khi bạn nhắn cho ai, dòng của bạn ấy sẽ tự ghi Đã nhắn.'
              : 'Hiện chưa có đợt nào đang nhận đơn, nên các bạn vẫn ở lại danh sách này sau khi bạn nhắn. Lúc mở đợt, bạn nhớ nhắn lại kèm link nhé.'}
          </p>
          <CopyMessage text={message} label="Tin nhắn mẫu" onEdit={setOwn} />
          <div className="mb-2 mt-3.5 flex justify-between gap-3 font-extrabold">
            <h2>Danh sách chờ</h2>
            {accepting && (
              <p role="status" className="text-muted">
                Đã nhắn {items.filter(isSent).length} trên {items.length}
              </p>
            )}
          </div>
          {problem && (
            <p role="alert" className="admin-note admin-note-red">
              {problem}
            </p>
          )}
          <ul className="grid gap-1.5">
            {(open ? items : items.slice(0, FIRST_ROWS)).map((item) => (
              <li key={item.id} className="flex min-h-[58px] items-center gap-2.5 rounded-[10px] bg-soft px-2.5 py-1.5">
                <PersonAvatar name={item.fullName} size={38} />
                <p className="min-w-0 flex-1 leading-snug">
                  <b className="block [overflow-wrap:anywhere]">{item.fullName}</b>
                  <span className="text-[14.5px] text-muted">{item.source === 'Trang Gia nhập' ? 'Tới từ trang Gia nhập' : item.source}</span>
                </p>
                {accepting && isSent(item) ? (
                  <span className="flex items-center gap-1.5 px-1.5 font-extrabold text-apc-blue-deep">
                    <Icon name="check_circle" className="text-[21px]" />
                    Đã nhắn
                  </span>
                ) : (
                  <ZaloButton phone={item.phoneNumber} text={own ?? message} {...(accepting ? { onSent: () => void mark(item.id) } : {})} />
                )}
              </li>
            ))}
          </ul>
          {!open && items.length > FIRST_ROWS && (
            <button type="button" className="mx-auto mt-2 flex min-h-11 items-center gap-2 px-3 font-extrabold text-apc-blue hover:underline" onClick={() => setOpen(true)}>
              <Icon name="expand_more" className="text-[20px]" />
              Xem {items.length - FIRST_ROWS} bạn nữa
            </button>
          )}
        </AsyncState>
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </div>
  )
}
