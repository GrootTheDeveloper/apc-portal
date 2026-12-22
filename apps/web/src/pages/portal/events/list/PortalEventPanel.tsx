import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { api, ApiError } from '../../../../lib/api'
import { eventPhoto } from '../../../../lib/eventVisual'
import { formatDate, formatTime } from '../../../../lib/format'
import { uploadedImage } from '../../../../lib/image'
import {
  memberCancellationOpen,
  memberRegistrationState,
  type MemberCancellationResult,
  type MemberRegistrationResult,
  type PortalEventDetail,
} from '../types'

const CHIP = 'whitespace-nowrap rounded-md px-2 text-[13px] font-bold'
const ACTION = 'inline-flex min-h-11 w-full items-center justify-center rounded-lg px-4 font-bold disabled:opacity-50'

/** Khung phải của lịch (khớp Lich.dc.html): sự kiện đang chọn, nút đăng ký và "Bạn bè cũng đi". Key theo id để trạng thái tạm không dính sang sự kiện khác. */
export function PortalEventPanel({ eventId }: { eventId: string | null }) {
  if (!eventId) {
    return (
      <section className="portal-card p-5">
        <p className="text-[#4F6178]">Chưa có sự kiện nào trong tháng này.</p>
      </section>
    )
  }
  return <Panel key={eventId} eventId={eventId} />
}

function Panel({ eventId }: { eventId: string }) {
  const query = useApi<PortalEventDetail>(`/portal/events/${eventId}`)
  // Kết quả đăng ký/hủy cập nhật thẳng từ phản hồi API như trang chi tiết; tải lại (dữ liệu mới) thì bỏ, vì server đã tính sẵn.
  const [saved, setOverride] = useState<{ base: PortalEventDetail | undefined; delta: number; mine: NonNullable<PortalEventDetail['myRegistration']> } | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const data = query.data
  const override = saved?.base === data ? saved : null
  const event = data && {
    ...data,
    registeredCount: data.registeredCount + (override?.delta ?? 0),
    myRegistration: override?.mine ?? data.myRegistration,
  }

  async function register() {
    setPending(true)
    setNotice(null)
    try {
      const result = await api<MemberRegistrationResult>(`/portal/events/${eventId}/registrations`, { method: 'POST' })
      setOverride({
        base: data,
        delta: (override?.delta ?? 0) + (result.alreadyRegistered ? 0 : 1),
        mine: { status: 'REGISTERED', registeredAt: result.registeredAt, cancelledAt: null },
      })
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.')
    } finally {
      setPending(false)
    }
  }

  async function cancel() {
    const result = await api<MemberCancellationResult>(`/portal/events/${eventId}/registrations/cancel`, { method: 'POST' })
    setOverride({
      base: data,
      delta: (override?.delta ?? 0) - 1,
      mine: { status: 'CANCELLED', registeredAt: override?.mine.registeredAt ?? result.cancelledAt, cancelledAt: result.cancelledAt },
    })
  }

  return (
    <AsyncState loading={query.loading} error={query.error} empty={!event} onRetry={query.reload}>
      {event && (
        <PanelBody
          event={event}
          pending={pending}
          notice={notice}
          onRegister={register}
          onAskCancel={() => setConfirming(true)}
          confirming={confirming}
          onCancel={cancel}
          onCloseConfirm={() => setConfirming(false)}
          onReload={query.reload}
        />
      )}
    </AsyncState>
  )
}

type BodyProps = {
  event: PortalEventDetail
  pending: boolean
  notice: string | null
  confirming: boolean
  onRegister: () => void
  onAskCancel: () => void
  onCancel: () => Promise<void>
  onCloseConfirm: () => void
  onReload: () => void
}

function PanelBody({ event, pending, notice, confirming, onRegister, onAskCancel, onCancel, onCloseConfirm, onReload }: BodyProps) {
  const registration = memberRegistrationState(event)
  const registered = event.myRegistration?.status === 'REGISTERED'
  const cancelled = event.myRegistration?.status === 'CANCELLED'
  const seatsLeft = event.capacity === null ? null : Math.max(0, event.capacity - event.registeredCount)
  const canRegister = !registered && registration === 'open' && seatsLeft !== 0
  const others = Math.max(0, event.registeredCount - (registered ? 1 : 0) - event.attendees.length)

  // Dòng trạng thái khi không đăng ký được (hoặc đã đăng ký).
  const statusText = registered
    ? 'Bạn đã đăng ký sự kiện này.'
    : cancelled && !canRegister
      ? 'Bạn đã hủy đăng ký.'
      : event.status === 'CANCELLED'
        ? 'Sự kiện đã hủy, không nhận đăng ký.'
        : registration === null
          ? 'Sự kiện đã kết thúc, không nhận đăng ký.'
          : registration === 'not_open'
            ? 'Chưa mở đăng ký.'
            : registration === 'closed'
              ? 'Đã hết hạn đăng ký.'
              : seatsLeft === 0
                ? 'Sự kiện đã hết chỗ.'
                : null

  return (
    <div className="grid gap-4 md:max-lg:grid-cols-2 md:max-lg:items-start">
      <section className="portal-card overflow-hidden">
        <img
          alt=""
          width={400}
          height={225}
          {...uploadedImage(eventPhoto(event.eventType, event.coverImageUrl), '(min-width: 1024px) 400px, 100vw')}
          className={`aspect-video w-full bg-apc-blue-pale object-cover ${event.status === 'PUBLISHED' ? '' : 'opacity-60 grayscale'}`}
        />
        <div className="px-[18px] py-4">
          <p className="text-[13px] font-extrabold text-[#4F6178]">
            {formatDate(event.startAt)} · {formatTime(event.startAt)}
          </p>
          <h2 className="font-display text-[22px] font-bold leading-[1.2]">{event.title}</h2>
          <p className="mt-1 text-[#4F6178]">
            {event.location ?? 'Trực tuyến'}
            {seatsLeft !== null && ` · còn ${seatsLeft} chỗ`}
          </p>
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            <li className={`${CHIP} bg-apc-blue-pale text-apc-blue-deep`}>{event.eventType}</li>
            <li className={`${CHIP} bg-[#EEF3F9] text-ink`}>{event.departmentName ?? 'CLB APC'}</li>
          </ul>

          <div aria-live="polite" className="mt-3.5 grid gap-2">
            {statusText && <p className="font-bold">{statusText}</p>}
            {notice && (
              <p role="alert" className="text-apc-red">
                {notice}
              </p>
            )}
            {canRegister && (
              <button type="button" onClick={onRegister} disabled={pending} className={`${ACTION} bg-apc-red text-paper hover:bg-[#cf4429]`}>
                {pending ? 'Đang xử lý…' : cancelled ? 'Đăng ký lại' : 'Đăng ký tham gia'}
              </button>
            )}
            {registered && memberCancellationOpen(event) && (
              <button type="button" onClick={onAskCancel} className={`${ACTION} bg-paper text-ink shadow-[inset_0_0_0_1px_#9FB0C6] hover:text-apc-red`}>
                Hủy đăng ký
              </button>
            )}
          </div>
          {(canRegister || registered) && <p className="mt-2 text-[14px] text-[#4F6178]">Có thể hủy đến hết hạn đăng ký.</p>}
          <Link to={`/portal/events/${event.id}`} className="mt-2 inline-block text-[14px] font-bold text-apc-blue hover:underline">
            Xem chi tiết
          </Link>
        </div>
      </section>

      <section className="portal-card px-[18px] py-4">
        <h2 className="portal-h2">Bạn bè cũng đi</h2>
        {event.attendees.length === 0 && others === 0 ? (
          <p className="mt-2.5 text-[14px] text-[#4F6178]">Chưa có ai đăng ký.</p>
        ) : (
          <div className="mt-2.5 flex items-center gap-1.5">
            {event.attendees.map((person) => (
              <PersonAvatar key={person.id} name={person.fullName} src={person.avatarUrl} size={36} />
            ))}
            {others > 0 && <span className="text-[14px] text-[#4F6178]">+ {others} người</span>}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        title="Hủy đăng ký sự kiện?"
        description={
          <>
            Bạn sẽ hủy đăng ký cho sự kiện <b>{event.title}</b>. Hủy xong chỗ của bạn được trả lại cho người khác; trong thời gian
            nhận đăng ký bạn có thể đăng ký lại.
          </>
        }
        confirmLabel="Xác nhận hủy đăng ký"
        danger
        reason="none"
        onConfirm={onCancel}
        onClose={onCloseConfirm}
        onReload={onReload}
      />
    </div>
  )
}
