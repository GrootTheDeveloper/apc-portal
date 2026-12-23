import { useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { CopyMessage } from '../../../components/CopyMessage'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { ZaloButton } from '../../../components/ZaloButton'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { zaloLink } from '../../../lib/zalo'
import { givenName, lastSeen, type RoleHolder, shortName } from '../accounts/accountTypes'
import { approversOf, type PendingRequest } from './requests'

type StripProps = {
  request: PendingRequest
  holders: readonly RoleHolder[]
  viewerId: string
  canCancel: boolean
  canApprove: boolean
  onReview: () => void
  onChanged: () => void
}

/** Dải vàng ở đầu trang Phân quyền: một yêu cầu đang chờ người thứ hai duyệt. */
export function PendingStrip({ request, holders, viewerId, canCancel, canApprove, onReview, onChanged }: StripProps) {
  const toast = useToast()
  const [cancelling, setCancelling] = useState(false)
  const approvers = approversOf(request, holders)
  const mine = canApprove && request.from.id !== viewerId && request.about.id !== viewerId
  const contact = canCancel ? (approvers.find((holder) => zaloLink(holder.phoneNumber)) ?? approvers[0]) : undefined
  const message = contact
    ? `${givenName(contact.fullName)} ơi, duyệt giúp mình vụ ${shortName(request.about.fullName)} nhé: ${window.location.origin}/admin/access-control?review=${request.id}`
    : ''

  return (
    <section className="mb-3.5 flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-[14px] bg-apc-gold-pale px-[18px] py-3.5">
      <Icon name="hourglass_top" className="text-[30px] text-[#8a5b00] max-sm:hidden" />
      <div className="min-w-0 flex-1 basis-[260px]">
        <h2 className="font-display text-[20px] font-bold leading-tight">{mine ? 'Chờ bạn duyệt' : 'Đang chờ người thứ hai duyệt'}</h2>
        <p>
          {request.from.id === viewerId ? 'Bạn' : shortName(request.from.fullName)} đang {request.verb} <b>{request.about.fullName}</b>
          {request.tail && ` ${request.tail}`}.{' '}
          {!mine && approvers.length === 0 && 'Hiện chưa có ai khác giữ quyền kỹ thuật để duyệt. Bạn rút yêu cầu rồi nhờ một bạn khác trong Ban Chủ nhiệm gửi lại.'}
          {!mine && approvers.length > 0 && (
            <>
              Cần{' '}
              {approvers.map((holder, index) => (
                <span key={holder.roleId}>
                  {index > 0 && (index === approvers.length - 1 ? ' hoặc ' : ', ')}
                  <b>{shortName(holder.fullName)}</b>
                </span>
              ))}{' '}
              duyệt.
            </>
          )}
        </p>
        {contact && zaloLink(contact.phoneNumber) && <p className="mt-2 rounded-[9px] bg-paper px-3 py-1.5 text-[14.5px] [overflow-wrap:anywhere]">“{message}”</p>}
      </div>
      <div className="grid justify-items-end gap-1 max-sm:w-full max-sm:justify-items-stretch">
        {mine && (
          <Button variant="blue" onClick={onReview}>
            Xem và duyệt
          </Button>
        )}
        {contact && <ZaloButton phone={contact.phoneNumber} text={message} />}
        {canCancel && (
          <Button variant="text" onClick={() => setCancelling(true)}>
            <Icon name="undo" className="text-[20px]" />
            Rút yêu cầu
          </Button>
        )}
      </div>
      {contact && !zaloLink(contact.phoneNumber) && (
        <div className="w-full">
          <CopyMessage to="person" text={message} />
        </div>
      )}
      <ConfirmDialog
        open={cancelling}
        title="Rút yêu cầu này?"
        description={`Yêu cầu về ${request.about.fullName} sẽ không cần duyệt nữa và mọi thứ giữ nguyên như bây giờ. Khi cần, bạn gửi yêu cầu mới nhé.`}
        confirmLabel="Rút yêu cầu"
        defaultReason="Chưa cần làm lúc này"
        onConfirm={async ({ reason }) => {
          await api(`${request.url}/cancel`, { body: { reason } })
          toast('Đã rút yêu cầu')
          onChanged()
        }}
        onClose={() => setCancelling(false)}
        onReload={onChanged}
      />
    </section>
  )
}

/** Người thứ hai xem việc gì, hệ quả ra sao, rồi duyệt. */
export function ReviewDialog({ request, onClose, onChanged }: { request: PendingRequest; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function approve() {
    setPending(true)
    setError(null)
    try {
      await api(`${request.url}/execute`, { body: {} })
      onClose()
      toast(request.done)
      onChanged()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa duyệt được, bạn thử lại nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <AdminModal narrow title="Chờ bạn duyệt" onClose={onClose}>
      <div className="person-box">
        <p className="text-muted">Bạn là người duyệt thứ hai</p>
        <div className="text-center">
          <img src="/assets/mascot/nang_comat.webp" alt="" width={110} height={140} className="mx-auto my-2 h-[140px] w-auto max-sm:h-[104px]" />
          <h1 className="admin-title text-balance">
            {shortName(request.from.fullName)} muốn {request.verb} {request.about.fullName}
          </h1>
          <p className="mt-1 text-muted">Gửi {lastSeen(request.createdAt).toLowerCase()}</p>
        </div>
        <div className="my-4 flex items-center justify-center gap-4 rounded-[14px] bg-soft py-3">
          <PersonAvatar name={request.from.fullName} src={request.from.avatarUrl} size={48} />
          <Icon name="key" className="text-[28px] text-apc-gold" />
          <Icon name="arrow_forward" className="text-[24px] text-muted" />
          <PersonAvatar name={request.about.fullName} src={request.about.avatarUrl} size={48} />
        </div>
        <ul className="grid gap-2.5">
          {[...request.effects, { icon: 'chat_bubble', text: `Lời của ${givenName(request.from.fullName)}: ${request.reason}` }].map((effect) => (
            <li key={effect.icon} className="flex gap-2.5">
              <Icon name={effect.icon} className="text-[22px] text-apc-blue" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{effect.text}</span>
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="admin-note admin-note-red mt-3">
            {error}
          </p>
        )}
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Để sau</ModalCloseButton>
          <Button onClick={approve} disabled={pending} className="min-w-[150px]">
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang duyệt…' : 'Duyệt'}
          </Button>
        </div>
      </div>
    </AdminModal>
  )
}
