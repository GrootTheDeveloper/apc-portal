import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { FilterSelect } from '../../../components/FilterSelect'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { Pagination } from '../../../components/Pagination'
import { SearchField } from '../../../components/SearchField'
import { YearSelect } from '../../../components/YearSelect'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useSchoolYear } from '../../../hooks/useSchoolYear'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { eventIcon } from '../../../lib/eventVisual'
import { formatDayMonth } from '../../../lib/format'
import { ADMIN_MENU, hasPage } from '../../../lib/menu'
import { daysUntil } from '../../../lib/vnTime'
import { EVENT_TYPES } from '../../events/types'
import { canDecide, departmentText, midSentence, momentLabel, restoreDaysLeft, sublineText, type Tone } from './eventText'
import { PublishedDialog, RestoreConfirm } from './EventDialogs'
import { type AdminEvent, type AdminEventPage, type AdminEventRow, CONTEST_TYPE, type EventView, PAPER_LABELS } from './types'

const PAGE_SIZE = 20

const VIEWS: { view: EventView; label: string }[] = [
  { view: 'upcoming', label: 'Sắp tới' },
  { view: 'draft', label: 'Nháp' },
  { view: 'done', label: 'Đã xong' },
  { view: 'cancelled', label: 'Đã hủy' },
  { view: 'archived', label: 'Đã lưu trữ' },
]
/** Link cũ lọc theo trạng thái vẫn mở đúng mục. */
const VIEW_OF_STATUS: Record<string, EventView> = { DRAFT: 'draft', ENDED: 'done', CANCELLED: 'cancelled', ARCHIVED: 'archived' }

const TONES: Record<Tone, string> = {
  red: 'bg-apc-red text-paper',
  gold: 'bg-apc-gold-pale text-[#6B4700]',
  blue: 'bg-apc-blue-pale text-[#0B4A94]',
  plain: 'bg-soft text-muted',
}
const chip = 'inline-block whitespace-nowrap rounded-[7px] px-2 py-0.5 text-[14px] font-extrabold'
const titleLink = 'underline decoration-[#9FB0C6] decoration-2 underline-offset-[3px] [overflow-wrap:anywhere] hover:text-apc-blue'

/** Mỗi mục trống vì một lý do khác nhau. */
const EMPTY: Record<EventView, string> = {
  upcoming: 'Chưa có buổi nào sắp tới',
  draft: 'Không có bản nháp nào',
  done: 'Chưa có buổi nào đã xong',
  cancelled: 'Chưa có buổi nào bị hủy',
  archived: 'Chưa có buổi nào được lưu trữ',
}

/** Bản nháp, hoặc buổi đã công bố mà chưa diễn ra xong; đang hoãn cũng là chưa diễn ra. */
const isAhead = ({ status, postponedAt, endAt }: AdminEventRow) => status === 'DRAFT' || (status === 'PUBLISHED' && (postponedAt !== null || new Date(endAt) >= new Date()))

/** PAGE-MGT-EVT-01: danh sách sự kiện. Ban Chủ nhiệm thấy cả CLB, quản lý ban chỉ thấy ban mình (API tự thu hẹp phạm vi). */
export function AdminEventListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const year = useSchoolYear()
  const wanted = searchParams.get('view') ?? VIEW_OF_STATUS[searchParams.get('status') ?? '']
  const { view, label } = VIEWS.find((item) => item.view === wanted) ?? VIEWS[0]!
  const q = searchParams.get('q') ?? ''
  const type = searchParams.get('type') ?? ''
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const [restoring, setRestoring] = useState<AdminEventRow | null>(null)
  const published = (location.state as { published?: AdminEvent } | null)?.published

  // Sắp tới và Nháp là việc còn phải lo nên gồm mọi năm học, trừ khi chọn hẳn một năm; API tính số trên các viên theo cùng luật.
  const anyYear = view === 'upcoming' || view === 'draft'
  const everyYear = anyYear && !searchParams.has('year')

  const query = new URLSearchParams({ view, page: String(page), pageSize: String(PAGE_SIZE) })
  if (searchParams.has('year')) query.set('year', String(year))
  if (q) query.set('q', q)
  if (type) query.set('type', type)
  const { data, loading, refreshing, error, reload } = useApi<AdminEventPage>(`/admin/events?${query}`, undefined, { keepPrevious: true })
  const events = data?.items ?? []

  function update(changes: Record<string, string>, replace = false) {
    const next = new URLSearchParams(searchParams)
    next.delete('status')
    next.set('view', view)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (next.get('view') === 'upcoming') next.delete('view')
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next, { replace })
  }

  const filtered = !!q || !!type
  // Theo tình trạng của từng buổi, không theo mục đang chọn: lúc chờ tải mục mới, dữ liệu cũ còn hiện một nhịp.
  const cards = events.filter(isAhead)
  const rows = events.filter((event) => !cards.includes(event))

  return (
    <main>
      <h1 className="sr-only">Sự kiện của CLB</h1>
      <ListHead
        tabs={
          <div role="group" aria-label="Lọc theo tình trạng" className="flex max-w-full gap-2 max-sm:overflow-x-auto sm:flex-wrap">
            {/* Đã lưu trữ ít khi cần: có thì mới hiện. */}
            {VIEWS.filter((item) => item.view !== 'archived' || item.view === view || !!data?.viewCounts.archived).map((item) => (
              <button key={item.view} type="button" aria-pressed={item.view === view} className={pillClass(item.view === view)} onClick={() => update({ view: item.view })}>
                {item.label} {data?.viewCounts[item.view]}
              </button>
            ))}
          </div>
        }
        extra={<YearSelect anyYear={anyYear} />}
        action={
          <Link to="/admin/events/new" className={buttonClass()}>
            <Icon name="add" className="text-[20px]" />
            Tạo sự kiện
          </Link>
        }
        search={<SearchField label="Tìm tên buổi" value={q} onSearch={(value) => update({ q: value }, true)} />}
        filters={{
          count: [anyYear ? searchParams.has('year') : year !== schoolYearOf(new Date()), type].filter(Boolean).length,
          onClear: () => update({ year: '', type: '' }),
          fields: (
            <FilterSelect label="Loại sự kiện" value={type} onChange={(value) => update({ type: value })}>
              <option value="">Loại: tất cả</option>
              {EVENT_TYPES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </FilterSelect>
          ),
        }}
      />

      <AsyncState
        loading={loading}
        error={error}
        refreshing={refreshing}
        empty={events.length === 0}
        filtered={filtered}
        emptyText={q ? `Không thấy buổi nào tên “${q}”` : filtered ? `Chưa có buổi ${type} nào ở mục này` : EMPTY[view]}
        emptyNote={`Bạn đang xem mục ${label}, ${everyYear ? 'gồm mọi năm học' : `năm học ${yearLabel(year)}`}.`}
        emptyAction={
          filtered ? (
            <Button variant="blue" onClick={() => update({ q: '', type: '' })}>
              Bỏ tìm và lọc
            </Button>
          ) : (
            view !== 'upcoming' && (
              <Button variant="blue" onClick={() => update({ view: '' })}>
                Xem các buổi sắp tới
              </Button>
            )
          )
        }
        onRetry={reload}
      >
        {cards.length > 0 && (
          <ul className="grid gap-2.5 min-[1700px]:grid-cols-2">
            {cards.map((event) => (
              <EventCardRow key={event.id} event={event} />
            ))}
          </ul>
        )}
        {rows.length > 0 && (
          <ul className={`overflow-hidden rounded-xl border border-[#D5DDE8] ${cards.length > 0 ? 'mt-2.5' : ''}`}>
            {rows.map((event) => (
              <EventLine key={event.id} event={event} onRestore={() => setRestoring(event)} />
            ))}
          </ul>
        )}
        {data && data.total > PAGE_SIZE && (
          <div className="mt-3">
            <Pagination currentPage={page} totalPages={Math.ceil(data.total / PAGE_SIZE)} onPageChange={(next) => update({ page: String(next) })} />
          </div>
        )}
      </AsyncState>

      <RestoreConfirm event={restoring} onClose={() => setRestoring(null)} onDone={reload} />
      {published && <PublishedDialog event={published} onClose={() => navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })} />}
    </main>
  )
}

/** Lối tắt hợp lúc này nhất của một buổi; trang chưa có thì lùi về việc kế tiếp. */
function shortcutOf(event: AdminEventRow): { label: string; icon: string; tab: string } | null {
  if (event.status === 'DRAFT' || event.expectedCount !== null) return null
  if (event.eventType === CONTEST_TYPE) return { label: 'Xem thí sinh', icon: 'group', tab: 'registrations' }
  const days = daysUntil(event.startAt)
  if (!event.postponedAt && days <= 0) return { label: 'Điểm danh', icon: 'qr_code_2', tab: 'attendance' }
  if (!event.postponedAt && days <= 3 && hasPage(ADMIN_MENU, '/admin/events/:id/prep')) return { label: 'Chuẩn bị', icon: 'checklist', tab: 'prep' }
  return { label: 'Xem ai giữ chỗ', icon: 'group', tab: 'registrations' }
}

/** Buổi sắp tới hoặc bản nháp. Bấm đâu trên dòng cũng mở buổi, nút bên phải là lối tắt riêng. */
function EventCardRow({ event }: { event: AdminEventRow }) {
  const icon = eventIcon(event.eventType)
  const moment = momentLabel(event)
  const shortcut = shortcutOf(event)
  return (
    <li className="relative flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-[#D5DDE8] p-[11px] pr-3.5 hover:bg-soft">
      <span aria-hidden className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl sm:h-[84px] sm:w-[84px] ${icon.tone}`}>
        <img src={icon.src} alt="" loading="lazy" className="h-[50px] max-w-[56px] object-contain sm:h-[66px] sm:max-w-[72px]" />
      </span>
      <div className="min-w-0 flex-1 basis-[200px]">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`${chip} ${TONES[moment.tone]}`}>{moment.text}</span>
          {event.audience === 'PUBLIC' ? <span className="text-[14px] font-bold text-muted">Mở cho sinh viên</span> : <span className={`${chip} bg-ink text-paper`}>Dành cho thành viên</span>}
        </p>
        <h2 className="mt-1 font-display text-[21px] font-bold leading-[1.15]">
          <Link to={`/admin/events/${event.id}`} className={`${titleLink} after:absolute after:inset-0 after:rounded-xl`}>
            {event.title}
          </Link>
        </h2>
        <p className="text-muted">{sublineText(event)}</p>
      </div>
      <div className="font-bold text-muted max-sm:w-full sm:w-[190px]">
        <Seats event={event} />
      </div>
      <div className="flex justify-end max-sm:w-full lg:w-[176px]">
        {shortcut && (
          <Link to={`/admin/events/${event.id}/${shortcut.tab}`} className={buttonClass('blue', 'relative max-sm:w-full')}>
            <Icon name={shortcut.icon} className="text-[20px]" />
            {shortcut.label}
            <span className="sr-only"> của {event.title}</span>
          </Link>
        )}
      </div>
    </li>
  )
}

function Seats({ event }: { event: AdminEventRow }) {
  if (event.expectedCount !== null) return <p>{event.audience === 'CLUB' ? `Cả CLB ${event.expectedCount} bạn, không cần giữ chỗ` : `${departmentText(event.department?.name)}, ${event.expectedCount} bạn`}</p>
  if (event.status === 'DRAFT') return <p>{event.publishRequestedAt ? 'Đang chờ Ban Chủ nhiệm duyệt' : event.capacity ? `${event.capacity} chỗ` : 'Không giới hạn số chỗ'}</p>
  if (event.eventType === CONTEST_TYPE)
    return (
      <p>
        {event.registeredCount > 0 ? `Đã có ${event.registeredCount} bạn đăng ký` : 'Chưa có ai đăng ký'}
        {event.registrationClosesAt && new Date(event.registrationClosesAt) > new Date() && `, còn nhận tới ${formatDayMonth(event.registrationClosesAt)}`}
      </p>
    )
  if (event.capacity === null) return <p>{event.registeredCount} bạn đã giữ chỗ</p>
  return (
    <>
      <p className="mb-1 flex justify-between text-[15px]">
        <span>Giữ chỗ</span>
        <span>
          {event.registeredCount}/{event.capacity}
        </span>
      </p>
      <progress aria-label={`Số chỗ đã giữ của ${event.title}`} max={event.capacity} value={event.registeredCount} className="seat-bar" />
    </>
  )
}

/** Buổi đã xong, đã hủy hoặc đã lưu trữ: một dòng gọn. */
function EventLine({ event, onRestore }: { event: AdminEventRow; onRestore: () => void }) {
  const { user } = useAuth()
  const cancelled = event.status === 'CANCELLED'
  const daysLeft = restoreDaysLeft(event)
  const canRestore = daysLeft !== null && canDecide(user, event)
  const missing = event.missingPapers
  const reason = event.cancelReason ? ` vì ${midSentence(event.cancelReason.replace(/\.$/, ''))}` : ''
  return (
    <li className={`flex min-h-14 flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-[#D5DDE8] px-4 py-1.5 first:border-t-0 ${cancelled ? 'bg-soft' : ''}`}>
      <b className="w-14 text-muted">{formatDayMonth(event.startAt)}</b>
      <div className="min-w-0 flex-1 basis-[180px] py-1">
        <Link to={`/admin/events/${event.id}`} className={`${titleLink} font-extrabold`}>
          {event.title}
        </Link>
        {cancelled && (
          <p className="text-[14.5px] text-muted">
            Đã hủy{event.cancelledAt && ` ngày ${formatDayMonth(event.cancelledAt)}`}
            {reason}.{' '}
            {daysLeft === null ? 'Đã quá 30 ngày nên không khôi phục được nữa.' : !canRestore ? 'Ban Chủ nhiệm khôi phục được buổi này.' : daysLeft === 0 ? 'Hôm nay là ngày cuối để khôi phục.' : `Bạn còn ${daysLeft} ngày để khôi phục.`}
          </p>
        )}
      </div>
      {!cancelled &&
        event.audience === 'PUBLIC' &&
        (missing.length > 0 ? (
          <span className={`${chip} bg-apc-red-pale text-apc-red-deep`}>Thiếu {missing.length === 1 ? PAPER_LABELS[missing[0]!] : `${missing.length} giấy`}</span>
        ) : (
          <span className={`${chip} ${TONES.plain}`}>Đủ giấy</span>
        ))}
      <span className="flex justify-end sm:w-[154px]">
        {canRestore && (
          <Button type="button" variant="blue" onClick={onRestore}>
            <Icon name="restore" className="text-[20px]" />
            Khôi phục
            <span className="sr-only"> {event.title}</span>
          </Button>
        )}
        {/* Buổi đã lưu trữ thì tab Chuẩn bị chỉ để xem. */}
        {!cancelled && event.status !== 'ARCHIVED' && missing.length > 0 && hasPage(ADMIN_MENU, '/admin/events/:id/prep') && (
          <Link to={`/admin/events/${event.id}/prep`} className={buttonClass('blue')}>
            <Icon name="upload" className="text-[20px]" />
            Bổ sung giấy
            <span className="sr-only"> cho {event.title}</span>
          </Link>
        )}
      </span>
    </li>
  )
}
