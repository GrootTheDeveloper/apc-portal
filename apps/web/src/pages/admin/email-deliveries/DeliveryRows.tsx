import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import type { IncidentAccess } from '../../../components/IncidentGate'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { deliveryTime, errorReason } from '../../../lib/email'
import { zaloLink } from '../../../lib/zalo'
import { type DeliveryItem, typeLabel } from './types'

type RowProps = {
  item: DeliveryItem
  search: string
  canRetry: boolean
  access: IncidentAccess | null
  onChanged: () => void
}

function ZaloAction({ item, phone }: { item: DeliveryItem; phone: string }) {
  const detail = useApi<{ zaloText: string | null }>(`/admin/email-deliveries/${item.id}`)
  if (detail.loading) return null
  return <ZaloButton phone={phone} text={detail.data?.zaloText ?? `Chào ${item.recipientName ?? 'bạn'}, tụi mình ở CLB APC nhắn bạn đây.`} />
}

function DeliveryRow({ item, search, canRetry, access, onChanged }: RowProps) {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const failed = item.status === 'FAILED'
  const waiting = !failed && item.status !== 'SENT'
  const type = typeLabel(item.type) + (item.context ? `, ${item.context}` : '')
  // Quyền sự cố không thấy người nhận: cột đầu là loại thư.
  const name = access ? type : (item.recipientName ?? item.recipient ?? type)
  const phone = failed && zaloLink(item.phoneNumber) ? item.phoneNumber : undefined

  async function retry() {
    setPending(true)
    setError('')
    try {
      await api(`/admin/email-deliveries/${item.id}/retry`, { method: 'POST', body: {} })
      toast('Tụi mình đã xếp thư này để gửi lại.')
      onChanged()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Chưa gửi lại được, bạn thử lại nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <li className={`delivery-row ${failed ? 'delivery-failed' : ''}`}>
      <PersonAvatar name={name} size={38} />
      <div className="min-w-0">
        <Link
          className="block break-words font-extrabold hover:underline"
          to={{ pathname: `/admin/email-deliveries/${item.id}`, search }}
          state={access ? { access } : undefined}
        >
          {name}
        </Link>
        <p className="text-[14px] text-muted">{access ? (item.department?.name ?? 'Toàn câu lạc bộ') : type}</p>
      </div>
      <div className="delivery-mail">
        {item.recipient && <p className="break-all">{item.recipient}</p>}
        {failed && <p className="font-bold text-apc-red-deep">{errorReason(item.lastError)}</p>}
      </div>
      <span className={`admin-badge ${failed ? 'admin-badge-red' : waiting ? 'admin-badge-gold' : 'admin-badge-blue'}`}>
        {failed ? 'Chưa gửi được' : waiting ? 'Đang chờ' : 'Đã gửi'}
      </span>
      <div className="delivery-side">
        {failed && canRetry && (
          <Button type="button" variant="outline" disabled={pending} onClick={retry}>
            <Icon name="refresh" className="text-[20px]" />
            {pending ? 'Đang gửi…' : 'Gửi lại'}
          </Button>
        )}
        {phone && <ZaloAction item={item} phone={phone} />}
        {!(failed && (canRetry || phone)) && <span className="text-[14px] text-muted">{deliveryTime(item)}</span>}
        {error && <p role="alert" className="w-full text-right text-[14px] font-bold text-apc-red-deep">{error}</p>}
      </div>
    </li>
  )
}

export function DeliveryRows({ items, ...props }: Omit<RowProps, 'item'> & { items: DeliveryItem[] }) {
  return (
    <ul>
      {items.map((item) => (
        <DeliveryRow key={item.id} item={item} {...props} />
      ))}
    </ul>
  )
}
