import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { PageTitle } from '../../../../components/Seo'
import { StatusScreen } from '../../../../components/StatusScreen'
import { buttonClass } from '../../../../components/buttonClass'
import { safeHttpUrl } from '../../../../lib/content'
import { api, ApiError } from '../../../../lib/api'
import { EVENT_STATUS_STYLES, eventPhoto, type EventCardStatus } from '../../../../lib/eventVisual'
import { formatDate, formatDateTime, formatTime, vnParts } from '../../../../lib/format'
import { uploadedImage } from '../../../../lib/image'
import { useApi } from '../../../../hooks/useApi'
import {
  memberCancellationOpen,
  memberRegistrationState,
  type MemberCancellationResult,
  type MemberRegistrationResult,
  type PortalEventDetail,
} from '../types'

const AUDIENCE_LABELS: Record<PortalEventDetail['audience'], string> = {
  PUBLIC: 'Công khai',
  CLUB: 'Toàn CLB',
  DEPARTMENT: 'Nội bộ ban',
}

type RegistrationDelta = {
  /** Bản dữ liệu mà kết quả này cộng thêm vào; tải lại có bản mới thì bỏ, vì server đã tính sẵn. */
  base: PortalEventDetail | undefined
  /** Độ lệch số người đã đăng ký so với dữ liệu server tải lần đầu (đăng ký +1, hủy −1). */
  registeredCountDelta: number
  myRegistration: NonNullable<PortalEventDetail['myRegistration']>
}

/** PAGE-MEM-05 — chi tiết và đăng ký sự kiện trong portal (E5, FLOW-14 luồng 1). */
export function PortalEventDetailPage() {
  const { id } = useParams()
  if (!id) {
    return (
      <StatusScreen
        compact
        code="404"
        title="Không tìm thấy sự kiện"
        text="Sự kiện không tồn tại hoặc không thuộc phạm vi bạn được xem."
        action={
          <Link className={buttonClass('outline')} to="/portal/events">
            Về danh sách sự kiện
          </Link>
        }
      />
    )
  }
  // key theo id: mở sự kiện khác là dựng lại từ đầu, trạng thái đăng ký tạm không dính sang sự kiện mới.
  return <PortalEventDetail key={id} eventId={id} />
}

function PortalEventDetail({ eventId }: { eventId: string }) {
  const query = useApi<PortalEventDetail>(`/portal/events/${eventId}`)
  // Kết quả đăng ký/hủy cập nhật thẳng từ phản hồi của API (như trang tra cứu), không phải tải lại trang;
  // server vẫn là nguồn sự thật — query.reload() (nút Tải lại của hộp 409) lấy dữ liệu mới về.
  const [saved, setDelta] = useState<RegistrationDelta | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [confirming, setConfirming] = useState(false)

  const data = query.data
  const delta = saved?.base === data ? saved : null
  const detail: PortalEventDetail | null = data
    ? {
        ...data,
        registeredCount: data.registeredCount + (delta?.registeredCountDelta ?? 0),
        myRegistration: delta?.myRegistration ?? data.myRegistration,
      }
    : null

  if (query.error?.status === 404) {
    return (
      <StatusScreen
        compact
        code="404"
        title="Không tìm thấy sự kiện"
        text="Sự kiện không tồn tại hoặc không thuộc phạm vi bạn được xem."
        action={
          <Link className={buttonClass('outline')} to="/portal/events">
            Về danh sách sự kiện
          </Link>
        }
      />
    )
  }
  if (query.loading) {
    return (
      <AsyncState loading empty={false}>
        {null}
      </AsyncState>
    )
  }
  if (!detail) {
    return (
      <AsyncState loading={false} error={query.error} empty={false} onRetry={query.reload}>
        {null}
      </AsyncState>
    )
  }

  const statusStyle = EVENT_STATUS_STYLES[detail.status as EventCardStatus]
  const registration = memberRegistrationState(detail)
  const registered = detail.myRegistration?.status === 'REGISTERED'
  const cancelled = detail.myRegistration?.status === 'CANCELLED'
  const canCancel = registered && memberCancellationOpen(detail)
  const start = vnParts(detail.startAt)
  const end = vnParts(detail.endAt)
  const sameDay = start.year === end.year && start.month === end.month && start.day === end.day
  const timeText = sameDay
    ? `${formatDateTime(detail.startAt)} – ${formatTime(detail.endAt)}`
    : `${formatDateTime(detail.startAt)} – ${formatDateTime(detail.endAt)}`
  const onlineUrl = safeHttpUrl(detail.onlineUrl)
  const seatsLeft = detail.capacity === null ? null : Math.max(0, detail.capacity - detail.registeredCount)

  async function handleRegister() {
    setPending(true)
    setNotice(null)
    try {
      const result = await api<MemberRegistrationResult>(`/portal/events/${eventId}/registrations`, { method: 'POST' })
      setDelta({
        base: data,
        registeredCountDelta: (delta?.registeredCountDelta ?? 0) + (result.alreadyRegistered ? 0 : 1),
        myRegistration: { status: 'REGISTERED', registeredAt: result.registeredAt, cancelledAt: null },
      })
      setNotice({
        kind: 'success',
        text: result.alreadyRegistered
          ? 'Bạn đã đăng ký sự kiện này từ trước.'
          : 'Đã đăng ký thành công. Email xác nhận đã được gửi tới địa chỉ email trong hồ sơ của bạn.',
      })
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.' })
    } finally {
      setPending(false)
    }
  }

  async function handleCancel() {
    const result = await api<MemberCancellationResult>(`/portal/events/${eventId}/registrations/cancel`, { method: 'POST' })
    setDelta({
      base: data,
      registeredCountDelta: (delta?.registeredCountDelta ?? 0) - 1,
      myRegistration: {
        status: 'CANCELLED',
        registeredAt: delta?.myRegistration.registeredAt ?? result.cancelledAt,
        cancelledAt: result.cancelledAt,
      },
    })
    setNotice({ kind: 'success', text: 'Đã hủy đăng ký. Email xác nhận hủy đã được gửi tới địa chỉ email trong hồ sơ của bạn.' })
  }

  const metaRows: { label: string; content: ReactNode }[] = [
    { label: 'Thời gian', content: timeText },
    {
      label: detail.location ? 'Địa điểm' : 'Hình thức',
      content: detail.location
        ? detail.location
        : onlineUrl
          ? (
              <a href={onlineUrl} target="_blank" rel="noopener noreferrer" className="text-apc-blue underline">
                Trực tuyến ↗<span className="sr-only"> (mở tab mới)</span>
              </a>
            )
          : 'Trực tuyến',
    },
    { label: 'Ban tổ chức', content: detail.departmentName ?? 'CLB APC' },
    { label: 'Đầu mối liên hệ', content: detail.contactPoint ?? 'CLB APC' },
    {
      label: 'Đối tượng',
      content:
        detail.audience === 'DEPARTMENT' && detail.departmentName
          ? `Nội bộ ${detail.departmentName}`
          : AUDIENCE_LABELS[detail.audience],
    },
    ...(detail.registrationOpensAt || detail.registrationClosesAt
      ? [
          {
            label: 'Nhận đăng ký',
            content: `${detail.registrationOpensAt ? formatDate(detail.registrationOpensAt) : '—'} → ${detail.registrationClosesAt ? formatDateTime(detail.registrationClosesAt) : '—'}`,
          },
        ]
      : []),
  ]

  return (
    <main>
      <PageTitle title={detail.title} />
      <AdminPanel
        filters={
          <>
            <h1 className="admin-title">{detail.title}</h1>
            <span className="admin-badge self-center">{detail.eventType}</span>
            {statusStyle && detail.status !== 'PUBLISHED' && (
              <span className={`admin-badge self-center ${detail.status === 'CANCELLED' ? 'admin-badge-red' : ''}`}>{statusStyle.label}</span>
            )}
          </>
        }
      >
        <div className="admin-body">
          {detail.status === 'CANCELLED' && detail.cancelReason && (
            <p role="alert" className="admin-note admin-note-red">
              Sự kiện đã bị hủy: {detail.cancelReason}
            </p>
          )}
          {notice && (
            <p
              role={notice.kind === 'success' ? 'status' : 'alert'}
              className={`admin-note ${notice.kind === 'success' ? '' : 'admin-note-red'}`}
            >
              {notice.text}
            </p>
          )}

          {/* Trạng thái đăng ký và nút nằm trên cùng để thấy ngay khi mở modal. */}
          <div aria-live="polite" className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md bg-soft px-3 py-2">
            <div className="min-w-0">
              <p>
                Đã đăng ký: <b>{detail.registeredCount}</b>
                {detail.capacity !== null && (
                  <>
                    {' / '}
                    {detail.capacity} chỗ{seatsLeft === 0 ? '' : ` (còn ${seatsLeft})`}
                  </>
                )}
              </p>
              {registered ? (
                <>
                  <p className="font-bold">
                    Bạn đã đăng ký sự kiện này
                    {detail.myRegistration?.registeredAt ? ` từ ${formatDateTime(detail.myRegistration.registeredAt)}` : ''}.
                  </p>
                  {!canCancel && (
                    <p className="text-muted">
                      Đã hết thời hạn hủy đăng ký cho sự kiện này. Vui lòng liên hệ đầu mối liên hệ nếu cần hỗ trợ.
                    </p>
                  )}
                </>
              ) : cancelled ? (
                <p className="font-bold">
                  Bạn đã hủy đăng ký
                  {detail.myRegistration?.cancelledAt ? ` từ ${formatDateTime(detail.myRegistration.cancelledAt)}` : ''}.
                </p>
              ) : registration === null ? (
                <p className="font-bold">
                  {detail.status === 'CANCELLED' ? 'Sự kiện đã hủy, không nhận đăng ký.' : 'Sự kiện đã kết thúc, không nhận đăng ký.'}
                </p>
              ) : registration === 'not_open' ? (
                <p className="font-bold">Đăng ký mở vào {formatDateTime(detail.registrationOpensAt ?? detail.startAt)}.</p>
              ) : registration === 'closed' ? (
                <p className="font-bold">
                  Đã hết hạn đăng ký{detail.registrationClosesAt ? ` từ ${formatDateTime(detail.registrationClosesAt)}` : ''}.
                </p>
              ) : (
                seatsLeft === 0 && <p className="font-bold">Sự kiện đã hết chỗ.</p>
              )}
            </div>
            {canCancel ? (
              <Button variant="outline" onClick={() => setConfirming(true)}>
                Hủy đăng ký
              </Button>
            ) : (
              !registered &&
              registration === 'open' &&
              seatsLeft !== 0 && (
                <Button onClick={handleRegister} disabled={pending}>
                  {pending ? 'Đang xử lý…' : cancelled ? 'Đăng ký lại' : 'Đăng ký'}
                </Button>
              )
            )}
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4">
            <img
              alt=""
              className={`aspect-[16/9] w-full max-w-[200px] rounded-md bg-soft object-cover ${detail.status === 'PUBLISHED' ? '' : 'opacity-60 grayscale'}`}
              width={200}
              height={113}
              {...uploadedImage(eventPhoto(detail.eventType, detail.coverImageUrl), '200px')}
            />
            <dl className="admin-fields">
              {metaRows.map((row) => (
                <div key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.content}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </AdminPanel>

      <AdminPanel>
        <h2 className="admin-h2">Mô tả</h2>
        <div className="admin-body flex flex-col gap-3 leading-relaxed">
          {detail.description.split('\n\n').map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line [overflow-wrap:anywhere]">
              {paragraph}
            </p>
          ))}
        </div>
      </AdminPanel>

      {/* Hộp xác nhận hành động nhạy cảm: nêu đối tượng và ảnh hưởng (STATE-07); lỗi 409 có nút Tải lại */}
      <ConfirmDialog
        open={confirming}
        title="Hủy đăng ký sự kiện?"
        description={
          <>
            Bạn sẽ hủy đăng ký cho sự kiện <b>{detail.title}</b>. Hủy xong chỗ của bạn được trả lại cho người khác; trong
            thời gian nhận đăng ký bạn có thể đăng ký lại.
          </>
        }
        confirmLabel="Xác nhận hủy đăng ký"
        danger
        reason="none"
        onConfirm={handleCancel}
        onClose={() => setConfirming(false)}
        onReload={query.reload}
      />
    </main>
  )
}
