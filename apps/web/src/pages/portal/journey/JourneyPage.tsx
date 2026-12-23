import { Link, Navigate, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { DateBox } from '../../../components/DateBox'
import { Icon } from '../../../components/Icon'
import { MascotState } from '../../../components/MascotState'
import { ShortList } from '../../../components/ShortList'
import { SubTabs } from '../../../components/SubTabs'
import { YearSelect } from '../../../components/YearSelect'
import { useApi } from '../../../hooks/useApi'
import { useKept } from '../../../hooks/useKept'
import { useAuth } from '../../../hooks/useAuth'
import { usePortalMobile } from '../../../hooks/usePortalMobile'
import { useSchoolYear } from '../../../hooks/useSchoolYear'
import { calendarUrl } from '../../../lib/calendar'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { formatTime, vnParts } from '../../../lib/format'
import { hasPage, PORTAL_MENU } from '../../../lib/menu'
import { capitalize, dayLabel } from '../../../lib/when'
import { monthYear } from '../../certificates/paper'
import type { HomeData } from '../feed/types'
import { CertificatesTab } from './CertificatesTab'
import { type JourneyData, type JourneyItem, journeyYears, milestones, monthBars, nextGoal, placeOf, STATE_CHIP, yearStats } from './journey'

const TABS = [
  { to: '/portal/journey', label: 'Buổi đã tham gia' },
  { to: '/portal/journey?tab=certificates', label: 'Giấy' },
]

/** PAGE-MEM: các buổi đã tham gia theo năm học kèm số liệu, cột mốc; tab Giấy là mọi giấy xác nhận của mình. */
export function JourneyPage() {
  const { data, loading, error, reload } = useApi<JourneyData>('/portal/me/journey')
  const [params] = useSearchParams()
  const papers = params.get('tab') === 'certificates'
  const year = useSchoolYear()
  const alumni = useAuth().user?.alumni === true
  // Cựu thành viên không còn buổi nào ở năm học này: mở sẵn năm gần nhất có buổi.
  const lastYear = data?.items[0]?.year
  if (alumni && !papers && !params.has('year') && lastYear !== undefined && lastYear !== year) return <Navigate to={`/portal/journey?year=${lastYear}`} replace />
  return (
    <main>
      <h1 className="mb-1.5 font-display text-[29px] font-extrabold leading-[1.1] lg:text-[44px]">Hành trình</h1>
      <div className="mb-3.5">
        <SubTabs label="Hành trình" tabs={TABS} />
      </div>
      <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
        {data &&
          (papers ? (
            <CertificatesTab items={data.items} praises={data.praises} alumni={alumni} />
          ) : alumni && data.items.length === 0 ? (
            <MascotState kind="empty" title="Tụi mình chưa ghi buổi nào của bạn" text="Nếu bạn từng tham gia mà không thấy ở đây, bạn nhắn tụi mình nhé." />
          ) : alumni || data.items.some((item) => item.state !== 'HELD') ? (
            <Attended key={year} data={data} year={year} alumni={alumni} />
          ) : (
            <NotStarted />
          ))}
      </AsyncState>
    </main>
  )
}

/** Chưa đi buổi nào: buổi sắp tới gần nhất và mốc đầu tiên, thay cho số liệu toàn số 0. */
function NotStarted() {
  const { data } = useApi<HomeData>('/portal/me/home')
  const event = data?.next ?? data?.upcoming[0]
  return (
    <div className="mx-auto grid max-w-[440px] gap-3 lg:max-w-[1000px] lg:grid-cols-2 lg:gap-x-12 lg:pt-8">
      <div className="text-center lg:row-span-2">
        <img src="/assets/mascot/lua_chao.webp" alt="" className="mx-auto h-[228px] w-auto" />
        <h2 className="mt-1.5 font-display text-[27px] font-bold leading-[1.12]">Hành trình sắp bắt đầu</h2>
        <p className="mt-1 text-muted">Sau buổi đầu tiên bạn tham gia, các cột mốc sẽ hiện ở đây.</p>
      </div>
      {event && (
        <section className="mt-3 rounded-[20px] bg-ink lg:mt-0 px-[18px] pb-5 pt-3.5 text-paper">
          <p className="font-code text-[15px] font-bold text-apc-gold-soft">{'// buổi sắp tới'}</p>
          <h3 className="mt-1 font-display text-[22px] font-bold leading-[1.15] [overflow-wrap:anywhere]">
            <Link to={`/portal/events/${event.id}`} className="tap text-paper hover:underline">
              {event.title}
            </Link>
          </h3>
          <p className="text-apc-blue-pale">
            {capitalize(dayLabel(event.startAt))} {formatTime(event.startAt)}, {event.location ?? 'trực tuyến'}
          </p>
          <a href={calendarUrl({ title: event.title, startAt: event.startAt, endAt: event.endAt, place: event.location })} target="_blank" rel="noopener noreferrer" className={buttonClass('gold', 'mt-4 w-full !min-h-[50px] !rounded-xl')}>
            <Icon name="calendar_add_on" className="text-[20px]" />
            Thêm vào lịch
          </a>
        </section>
      )}
      <section className="flex items-center gap-3.5 rounded-[20px] bg-apc-gold-pale px-4 py-3">
        <span aria-hidden className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-paper text-apc-red">
          <Icon name="flag" className="text-[26px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-[#6B4700]">Mốc đầu tiên</p>
          <h3 className="font-display text-[19px] font-bold leading-[1.2]">Buổi đầu tiên</h3>
          <span aria-hidden className="mt-2 block h-[9px] rounded-full bg-paper" />
        </div>
        <b className="font-display text-[21px] font-extrabold">
          0/1
        </b>
      </section>
    </div>
  )
}

function Attended({ data, year, alumni }: { data: JourneyData; year: number; alumni: boolean }) {
  const items = data.items.filter((item) => item.year === year)
  const stats = yearStats(items)
  const past = year < schoolYearOf(new Date())
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-7 gap-y-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div>
          <YearSelect options={journeyYears(data.items, year).map((option) => ({ year: option }))} />
        </div>
        <GoalCard present={stats.present} year={year} alumni={alumni} />
        {items.length > 0 ? <EventList items={items} alumni={alumni} /> : <NoEvents year={year} alumni={alumni} />}
      </div>
      <aside className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <ul className="grid grid-cols-3 gap-2">
          <Stat value={stats.present} label="buổi có mặt" tone="bg-apc-blue text-paper" />
          <Stat value={past ? stats.streak.longest : stats.streak.current} label="tuần liền" tone="bg-apc-gold-pale" />
          <Stat value={stats.rate === null ? 'Chưa có' : `${stats.rate}%`} label="tỷ lệ có mặt" tone="bg-soft" />
        </ul>
        <MonthChart items={items} year={year} />
        <Milestones items={items} past={past} />
      </aside>
      <AllTime data={data} />
    </div>
  )
}

function GoalCard({ present, year, alumni }: { present: number; year: number; alumni: boolean }) {
  const goal = nextGoal(present)
  const current = !alumni && year === schoolYearOf(new Date())
  return (
    <section className="flex items-center gap-4 rounded-[14px] bg-apc-gold-pale px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-[21px] font-bold leading-[1.2]">{present} buổi có mặt</h2>
        <p>{!current ? `Cả năm học ${yearLabel(year)}` : goal === 1 ? 'Bạn ghé một buổi là chạm mốc đầu tiên' : `Bạn còn ${goal - present} buổi nữa là chạm mốc ${goal} buổi`}</p>
      </div>
      {current && (
        <span aria-hidden className="h-[9px] w-[130px] shrink-0 overflow-hidden rounded-full bg-soft max-sm:w-24">
          <span className="grid h-full grid-cols-3 overflow-hidden rounded-full" style={{ width: `${(present / goal) * 100}%` }}>
            <span className="bg-apc-red" />
            <span className="bg-apc-gold" />
            <span className="bg-apc-blue" />
          </span>
        </span>
      )}
    </section>
  )
}

const SHOWN = 6
const chip = 'whitespace-nowrap rounded-[7px] px-2.5 py-1 text-[14px] font-extrabold'

function EventList({ items, alumni }: { items: readonly JourneyItem[]; alumni: boolean }) {
  const mobile = usePortalMobile()
  if (!mobile) return <EventHistory items={items} alumni={alumni} />

  // API trả buổi mới nhất trước, đảo riêng nhóm giữ chỗ để hiện buổi gần nhất.
  const upcoming = items.filter((item) => item.state === 'HELD').reverse()
  const history = items.filter((item) => item.state !== 'HELD')
  return (
    <div className="grid min-w-0 gap-5">
      {upcoming.length > 0 && (
        <section className="min-w-0">
          <h2 className="mb-1 font-display text-[18px] font-bold">Sắp tới, bạn đã giữ chỗ</h2>
          <ShortList items={upcoming} limit={3} strictLimit noun="buổi">
            {(shown) => (
              <ul>
                {shown.map((item) => (
                  <EventRow key={item.eventId} item={item} alumni={alumni} />
                ))}
              </ul>
            )}
          </ShortList>
        </section>
      )}
      {history.length > 0 && (
        <section className="min-w-0">
          <h2 className="mb-1 font-display text-[18px] font-bold">Đã tham gia</h2>
          <EventHistory items={history} alumni={alumni} />
        </section>
      )}
    </div>
  )
}

function EventHistory({ items, alumni }: { items: readonly JourneyItem[]; alumni: boolean }) {
  const [all, setAll] = useKept('đã tham gia', false)
  const shown = all ? items : items.slice(0, SHOWN)
  return (
    <div>
      <ul>
        {shown.map((item) => (
          <EventRow key={item.eventId} item={item} alumni={alumni} />
        ))}
      </ul>
      {items.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 inline-flex min-h-11 items-center gap-2 px-1.5 font-extrabold text-apc-blue hover:underline">
          <Icon name="expand_more" className="text-[20px]" />
          Xem thêm {items.length - shown.length} buổi
        </button>
      )}
    </div>
  )
}

/** Trang của buổi chỉ dành cho người đang sinh hoạt, nên cựu thành viên chỉ thấy tên buổi. */
function EventRow({ item, alumni }: { item: JourneyItem; alumni: boolean }) {
  const { label, tone } = STATE_CHIP[item.state]
  const appeal = !alumni && item.state === 'ABSENT' && item.finalized && !item.appealed && hasPage(PORTAL_MENU, '/portal/events/:id/appeal')
  return (
    <li className="flex items-center gap-2 py-2.5 max-sm:relative sm:gap-3 sm:border-b sm:border-[#D5DDE8]">
      <DateBox date={item.startAt} className="bg-soft" />
      <div className="min-w-0 flex-1 leading-snug">
        {alumni ? (
          <b className="font-extrabold [overflow-wrap:anywhere]">{item.title}</b>
        ) : (
          <Link to={`/portal/events/${item.eventId}`} className="tap font-extrabold text-ink [overflow-wrap:anywhere] hover:underline max-sm:static">
            {item.title}
          </Link>
        )}
        <p className="text-[15px] text-muted">{placeOf(item)}</p>
        {appeal && (
          <Link to={`/portal/events/${item.eventId}/appeal`} className="inline-flex min-h-11 items-center text-[15px] font-extrabold text-apc-blue underline max-sm:relative">
            Bạn có đến nhưng bị ghi vắng?
          </Link>
        )}
      </div>
      {/* Điện thoại đã có tiêu đề "bạn đã giữ chỗ" ở trên nhóm này. */}
      <span className={`${chip} ${tone} ${item.state === 'HELD' ? 'max-sm:hidden' : ''}`}>{label}</span>
      {item.certificateId && (
        <Link to={`/portal/certificates/${item.certificateId}`} aria-label={`Giấy của buổi ${item.title}`} className="inline-flex min-h-11 items-center px-1.5 font-extrabold text-apc-blue hover:underline max-sm:relative max-sm:min-w-11 max-sm:shrink-0 max-sm:justify-center">
          Giấy
        </Link>
      )}
    </li>
  )
}

function NoEvents({ year, alumni }: { year: number; alumni: boolean }) {
  const current = year === schoolYearOf(new Date())
  return (
    <div className="mascot-state">
      <img src="/assets/mascot/nang_hop.webp" alt="" width={292} height={320} />
      <h2>{current ? 'Năm học này bạn chưa có buổi nào' : `Bạn không có buổi nào trong năm ${yearLabel(year)}`}</h2>
      {current && !alumni && (
        <>
          <p>Bạn giữ chỗ một buổi sắp tới nhé, tụi mình chờ bạn.</p>
          <div>
            <Link to="/portal/events" className={buttonClass('primary')}>
              Xem buổi sắp tới
            </Link>
          </div>
        </>
      )}
    </div>
  )
}

const Stat = ({ value, label, tone }: { value: number | string; label: string; tone: string }) => (
  <li className={`rounded-[14px] px-3 pb-2.5 pt-2 text-[14.5px] font-extrabold leading-snug ${tone}`}>
    <b className={`block font-display font-extrabold ${typeof value === 'string' && !value.endsWith('%') ? 'text-[20px] leading-[36px]' : 'text-[30px] leading-[1.2]'}`}>{value}</b>
    {label}
  </li>
)

function MonthChart({ items, year }: { items: readonly JourneyItem[]; year: number }) {
  const bars = monthBars(items)
  const now = vnParts(new Date())
  const thisYear = year === schoolYearOf(new Date())
  // Tháng nhiều buổi thì cột thấp lại, khung giữ nguyên chiều cao.
  const unit = Math.min(32, 160 / Math.max(1, ...bars.map(({ done, held }) => done + held)))
  return (
    <section aria-label="Số buổi theo tháng" className="rounded-[14px] border border-[#D5DDE8] px-3 pb-2.5 pt-3">
      <p className="px-1 text-[14.5px] leading-snug text-muted">Số dưới mỗi cột là từng tháng. Nét đứt là những buổi bạn đã giữ chỗ nhưng chưa diễn ra.</p>
      <ol className="mt-2 flex items-end gap-1 text-center font-extrabold">
        {bars.map(({ month, done, held }) => {
          const today = thisYear && month === now.month
          return (
            <li key={month} className="min-w-0 flex-1" aria-label={`Tháng ${month}: ${done} buổi có mặt${held > 0 ? `, ${held} buổi đã giữ chỗ` : ''}`}>
              {held > 0 && (
                <span aria-hidden className={`grid place-items-center rounded-t-[10px] border-2 border-dashed border-apc-blue text-[15px] text-apc-blue ${done > 0 ? 'border-b-0' : ''}`} style={{ height: Math.max(held * unit, 24) }}>
                  +{held}
                </span>
              )}
              {done > 0 && (
                <span aria-hidden className="grid place-items-center rounded-t-[10px] bg-apc-blue text-[15.5px] text-paper" style={{ height: Math.max(done * unit, 22) }}>
                  {done}
                </span>
              )}
              {done + held === 0 && <span aria-hidden className="block h-1.5 rounded-full bg-[#D5DDE8]" />}
              <span aria-hidden className={`mt-2 block border-t-[3px] pt-1 text-[14px] ${today ? 'border-apc-red' : 'border-transparent text-muted'}`}>
                {month}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const BADGE = { done: 'bg-apc-blue text-paper', next: 'bg-apc-gold', later: 'bg-soft text-[#9FB0C6]' }

function Milestones({ items, past }: { items: readonly JourneyItem[]; past: boolean }) {
  return (
    <section>
      <h2 className="mb-1.5 font-display text-[21px] font-bold">Các cột mốc của bạn</h2>
      <ul className="grid gap-[18px]">
        {milestones(items, past).map(({ label, note, state, need }) => (
          <li key={label} className="flex items-center gap-[13px] leading-snug">
            <span aria-hidden className={`grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full font-extrabold ${BADGE[state]}`}>
              {state === 'done' ? <Icon name="check" className="text-[21px]" /> : state === 'later' ? <Icon name="lock" className="text-[19px]" /> : need}
            </span>
            <p className="min-w-0 text-[15px] text-muted">
              <b className={`block text-[16px] font-extrabold ${state === 'later' ? '' : 'text-ink'}`}>{label}</b>
              {note}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function AllTime({ data }: { data: JourneyData }) {
  const present = data.items.filter((item) => item.state === 'PRESENT')
  const years = [...new Set(present.map((item) => item.year))]
  return (
    <details className="group rounded-[14px] border border-[#D5DDE8] lg:col-span-2">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-4 font-extrabold [&::-webkit-details-marker]:hidden">
        Từ ngày đầu đến nay
        <Icon name="expand_more" className="text-[22px] transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-4">
        <p>
          {data.joinedAt && `Bạn vào CLB từ tháng ${monthYear(data.joinedAt)}. `}
          {present.length > 0 ? `Tới nay bạn đã có mặt ${present.length} buổi.` : 'Bạn chưa có mặt buổi nào, tụi mình chờ bạn nhé.'}
        </p>
        {years.length > 0 && (
          <ul className="mt-2">
            {years.map((year) => (
              <li key={year} className="flex justify-between gap-4 border-t border-[#D5DDE8] py-2.5">
                <Link to={`/portal/journey?year=${year}`} className="font-extrabold text-apc-blue hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
                  Năm học {yearLabel(year)}
                </Link>
                {present.filter((item) => item.year === year).length} buổi có mặt
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}
