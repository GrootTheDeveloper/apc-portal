import type { ReactNode } from 'react'
import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { PageHero } from '../../../components/PageHero'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { EVENT_STATUS_STYLES, eventPhoto } from '../../../lib/eventVisual'
import { formatDate, formatDateTime, formatTime } from '../../../lib/format'
import { guestRegistrationState } from '../../events/types'
import { ADMIN_EVENT_STATUS_LABELS, type AdminEvent } from './types'

/**
 * PAGE-ADM-EVT-04 — xem trước sự kiện cho quản trị: dựng lại bố cục trang công khai
 * (`pages/events/detail/EventDetailPage.tsx`) từ GET /admin/events/:id, vì DRAFT không bao giờ lộ qua API công khai.
 */
export function AdminEventPreviewPage() {
  const { id } = useParams<{ id: string }>()
  const { data: event, loading, error, reload } = useApi<AdminEvent>(id ? `/admin/events/${id}` : null)

  return (
    <main>
      <AsyncState
        loading={loading}
        error={error}
        empty={!event}
        emptyText="Không tìm thấy sự kiện để xem trước."
        onRetry={reload}
      >
        {event && (
          <>
            <Seo
              title={event.title}
              description={event.description.split('\n\n')[0].slice(0, 160)}
              path={`/admin/events/${event.id}/preview`}
              imageUrl={event.coverImageUrl}
              robots="noindex, nofollow"
            />
            <p className="admin-note admin-note-gold">
              Bản xem trước. Trạng thái thực: {ADMIN_EVENT_STATUS_LABELS[event.status].label}.
            </p>
            <PublicEvent event={event} />
          </>
        )}
      </AsyncState>
    </main>
  )
}

function PublicEvent({ event }: { event: AdminEvent }) {
  // Bản nháp xem như đã công bố để thấy đúng khối đăng ký khách sẽ gặp (như xem trước đợt tuyển).
  const status = event.status === 'DRAFT' ? 'PUBLISHED' : event.status
  const registration = guestRegistrationState({ ...event, status })
  const sameDay = formatDate(event.startAt) === formatDate(event.endAt)
  const timeText = `${formatDateTime(event.startAt)} – ${sameDay ? formatTime(event.endAt) : formatDateTime(event.endAt)}`
  const onlineUrl = event.onlineUrl && /^https?:\/\//.test(event.onlineUrl) ? event.onlineUrl : null

  const metaRows: { label: string; content: ReactNode }[] = [
    { label: 'thời gian', content: timeText },
    {
      label: event.location ? 'địa điểm' : 'hình thức',
      content:
        event.location ??
        (onlineUrl ? (
          <a href={onlineUrl} target="_blank" rel="noopener noreferrer" className="text-apc-blue underline decoration-2 underline-offset-4">
            Trực tuyến ↗<span className="sr-only"> (mở tab mới)</span>
          </a>
        ) : (
          'Trực tuyến'
        )),
    },
    { label: 'ban tổ chức', content: event.department?.name ?? 'CLB APC' },
    { label: 'đầu mối liên hệ', content: event.contactPoint ?? 'CLB APC' },
  ]

  return (
    <article>
      <PageHero tone="blue" compact comment={event.eventType.toLowerCase()} title={event.title}>
        <p className="mt-6 flex flex-wrap items-center gap-3">
          <b className="font-display text-[clamp(20px,2vw,26px)] font-bold">{timeText}</b>
          {status !== 'PUBLISHED' && (
            <span className={`rounded-md px-2 py-1 font-code text-[13px] font-bold ${EVENT_STATUS_STYLES[status].chipClass}`}>
              {EVENT_STATUS_STYLES[status].label}
            </span>
          )}
        </p>
        {status === 'CANCELLED' && event.cancelReason && (
          <p className="mt-4 max-w-[60ch] rounded-xl bg-paper px-4 py-3 text-[16px] text-apc-red">
            <b>Lý do hủy: </b>
            {event.cancelReason}
          </p>
        )}
      </PageHero>

      <section className="px-4 py-10 md:px-8">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-16">
          <div className="min-w-0">
            <div className="photo aspect-[16/9] bg-soft">
              <img
                alt=""
                className={`h-full ${status === 'PUBLISHED' ? '' : 'opacity-60 grayscale'}`}
                src={eventPhoto(event.eventType, event.coverImageUrl)}
              />
            </div>
            <div aria-label="Mô tả sự kiện" className="mt-10 flex max-w-[68ch] flex-col gap-5 text-[18px] leading-relaxed">
              {event.description.split('\n\n').map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </div>

          <aside className="flex flex-col gap-6">
            <dl className="rounded-[20px] bg-soft p-6">
              {metaRows.map((row) => (
                <div key={row.label} className="border-b-2 border-ink/10 py-3 first:pt-0 last:border-0 last:pb-0">
                  <dt className="font-code text-[13px] font-bold text-muted">{row.label}</dt>
                  <dd className="mt-0.5 text-[16px] font-bold">{row.content}</dd>
                </div>
              ))}
            </dl>

            <div className="flex flex-col gap-3 rounded-[20px] bg-ink p-6 text-[16px] text-paper">
              <p className="font-code text-[14px] font-bold text-apc-gold-soft">{'// đăng ký'}</p>
              {registration === null ? (
                <p>{status === 'CANCELLED' ? 'Sự kiện đã hủy, không nhận đăng ký.' : 'Sự kiện đã kết thúc, không nhận đăng ký.'}</p>
              ) : (
                <>
                  {(event.registrationOpensAt || event.registrationClosesAt) && (
                    <p>
                      Nhận đăng ký:{' '}
                      <b>
                        {event.registrationOpensAt ? formatDate(event.registrationOpensAt) : '—'} →{' '}
                        {event.registrationClosesAt ? formatDateTime(event.registrationClosesAt) : '—'}
                      </b>
                    </p>
                  )}
                  <p>
                    Sức chứa: <b>{event.capacity ? `${event.capacity} người` : 'không giới hạn'}</b>
                  </p>
                  {registration === 'open' ? (
                    <Button className="mt-2 w-full" disabled title="Nút chỉ hoạt động trên trang công khai">
                      Đăng ký tham gia →
                    </Button>
                  ) : (
                    <p className="font-bold text-apc-gold-soft">
                      {registration === 'guests_off'
                        ? 'Sự kiện này chỉ nhận đăng ký của thành viên APC.'
                        : registration === 'not_open'
                          ? `Đăng ký mở vào ${formatDateTime(event.registrationOpensAt ?? event.startAt)}.`
                          : `Đã hết hạn đăng ký${event.registrationClosesAt ? ` từ ${formatDateTime(event.registrationClosesAt)}` : ''}.`}
                    </p>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      </section>
    </article>
  )
}
