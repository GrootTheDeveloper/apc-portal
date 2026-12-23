import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { MascotState } from '../../../components/MascotState'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasAnyRole, hasRole, type Role } from '../../../lib/auth'
import { eventIcon } from '../../../lib/eventVisual'
import { adminPageReady } from '../../../lib/menu'
import { daysUntil } from '../../../lib/vnTime'
import { timeAndDay, weekdayDate } from '../../../lib/when'
import { PeopleBlock, UpcomingBlock } from './DepartmentBlocks'
import { TaskList } from './TaskList'
import { liveLine, liveNote, liveWhen, mostUrgent, nextWhen, type TaskLine, taskLine, type Today, type TodayEvent } from './today'

const QUICK: readonly { label: string; icon: string; to: string; roles: readonly Role[] }[] = [
  { label: 'Tạo sự kiện', icon: 'event_available', to: '/admin/events/new', roles: ['DEPARTMENT_MANAGER', 'BOARD'] },
  { label: 'Viết bài', icon: 'edit_note', to: '/admin/content/posts/new', roles: ['DEPARTMENT_MANAGER', 'BOARD'] },
  { label: 'Thêm thành viên', icon: 'person_add', to: adminPageReady('/admin/members/new') ? '/admin/members/new' : '/admin/accounts', roles: ['BOARD'] },
  { label: 'Sửa website', icon: 'language', to: '/admin/website', roles: ['BOARD'] },
]

/** PAGE-MGT-01: việc hôm nay theo vai. Trưởng ban xem việc của ban mình, Ban Chủ nhiệm và người kỹ thuật xem một danh sách chung. */
export function AdminHomePage() {
  const today = useApi<Today>('/admin/today')
  return (
    <main>
      <AsyncState loading={today.loading} error={today.error} empty={false} onRetry={today.reload}>
        {today.data && (
          <>
            {today.data.failed.length > 0 && (
              <div role="alert" className="stale-note">
                <Icon name="error" className="text-[22px]" />
                <p>Tụi mình chưa tải được vài loại việc nên danh sách dưới đây có thể còn thiếu.</p>
                <button type="button" onClick={today.reload}>
                  Thử lại
                </button>
              </div>
            )}
            {today.data.department ? <DepartmentToday today={today.data} department={today.data.department} /> : <ClubToday today={today.data} />}
          </>
        )}
      </AsyncState>
    </main>
  )
}

const notNull = (line: TaskLine | null) => line !== null

/** Hết việc. Nguồn nào đang lỗi thì chưa chắc đã hết, nên màn này không hiện. */
function Rest({ text, busyToday = false, children }: { text: string; busyToday?: boolean; children?: ReactNode }) {
  return (
    <div className="[&_h2]:max-w-[12em] max-lg:[&_.mascot-state]:!border-0 max-lg:[&_h2]:!text-[32px] max-lg:[&_h2]:!leading-[1.1] max-lg:[&_img]:!h-[200px]">
      <h1 className="sr-only">Hôm nay</h1>
      <MascotState kind="rest" title={busyToday ? 'Các việc khác đã xong hết' : 'Hôm nay đã xong hết việc'} text={text} action={children} />
    </div>
  )
}

function QuickLinks({ links, className }: { links: typeof QUICK; className: string }) {
  return (
    <div className={`grid gap-2 ${className}`}>
      {links.map((link) => (
        <Link key={link.to} to={link.to} className={buttonClass('outline', '!px-2')}>
          <Icon name={link.icon} className="text-[20px]" />
          {link.label}
        </Link>
      ))}
    </div>
  )
}

function useQuickLinks() {
  const { user } = useAuth()
  return QUICK.filter((link) => hasAnyRole(user, link.roles))
}

/** Điện thoại: tiêu đề, dải sự kiện hôm nay, các dòng việc, rồi cột phụ. Các khung tan ra (`contents`) và xếp lại bằng `order`. */
function ClubToday({ today }: { today: Today }) {
  const { user } = useAuth()
  const quick = useQuickLinks()
  const lines = today.tasks.map((task) => taskLine(task)).filter(notNull)
  const rest = lines.length === 0 && today.failed.length === 0
  const business = hasRole(user, 'BOARD')
  return (
    <div className="max-lg:flex max-lg:flex-col">
      {today.live.map((event) => (
        <LiveBanner key={event.id} event={event} viewerId={user?.id} />
      ))}
      <div className="contents lg:flex lg:items-start lg:gap-[18px]">
        {rest ? (
          <div className="order-3 min-w-0 flex-1">
            <Rest busyToday={today.live.length > 0} text={business ? 'Hiện không có đơn nào đang chờ và không có buổi nào chưa chốt điểm danh.' : 'Hiện không có quyết định phân quyền nào đang chờ bạn.'}>
              {quick.length > 0 && <QuickLinks links={quick.slice(0, 2)} className="w-[min(348px,80vw)] lg:hidden" />}
            </Rest>
          </div>
        ) : (
          <section className="contents lg:block lg:min-w-0 lg:flex-1 lg:rounded-xl lg:border lg:border-[#D5DDE8]">
            <div className="order-1 max-lg:mb-[9px] lg:px-[18px] lg:pb-[11px] lg:pt-[13px]">
              <h1 className="font-display text-[27px] font-extrabold leading-[1.05] lg:text-[28px]">{lines.length > 0 ? `${lines.length} việc đang chờ bạn` : 'Chưa tải được việc của bạn'}</h1>
              <p className="text-[16px] text-muted max-lg:hidden">Hôm nay là {weekdayDate(new Date())}, các việc được xếp theo hạn gần nhất. Khi bạn làm xong việc nào, dòng đó sẽ ẩn đi.</p>
            </div>
            <TaskList lines={lines} className="order-3" />
          </section>
        )}
        {business && (
          <aside aria-label="Sắp tới và thao tác nhanh" className="order-4 grid gap-3.5 max-lg:mt-5 lg:w-[340px] lg:shrink-0">
            <NextEvent event={today.next} />
            <section className={rest ? 'max-lg:hidden' : ''}>
              <h2 className="mb-2 text-[14px] font-extrabold uppercase text-muted">Thao tác nhanh</h2>
              <QuickLinks links={quick} className="grid-cols-2" />
            </section>
          </aside>
        )}
      </div>
    </div>
  )
}

function LiveBanner({ event, viewerId }: { event: TodayEvent; viewerId: string | undefined }) {
  const icon = eventIcon(event.eventType)
  const started = new Date(event.startAt) <= new Date()
  const attendance = `/admin/events/${event.id}/attendance`
  return (
    <section aria-label={event.title} className="order-2 mb-1 flex items-center gap-5 rounded-2xl bg-apc-red px-4 py-3 text-paper max-lg:flex-wrap lg:mb-4 lg:px-[22px] lg:py-4">
      <span aria-hidden className="grid h-[78px] w-[78px] shrink-0 place-items-center rounded-[18px] bg-apc-gold-pale max-lg:hidden">
        <img src={icon.src} alt="" className="h-[61px] max-w-[67px] object-contain" />
      </span>
      <div className="min-w-0 flex-1 max-lg:basis-full">
        <p className="font-extrabold lg:text-[16px] lg:text-apc-gold-pale">
          <span className="max-lg:hidden">{liveWhen(event)}</span>
          <span className="lg:hidden">{started ? 'Đang diễn ra' : timeAndDay(event.startAt)}</span>
        </p>
        <p className="font-display text-[20px] font-bold leading-[1.12] [overflow-wrap:anywhere] lg:mb-0.5 lg:mt-px lg:text-[31px] lg:font-extrabold lg:leading-[1.05]">
          <Link to={`/admin/events/${event.id}`} className="tap hover:underline focus-visible:outline-paper">
            {event.title}
          </Link>
        </p>
        <p className="text-[16px] font-bold max-lg:hidden">{liveNote(event, viewerId)}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 max-lg:-mt-2.5 max-lg:w-full lg:flex lg:gap-[9px] lg:[&_.btn]:!min-h-[52px] lg:[&_.btn]:!px-5 lg:[&_.btn]:!text-[17px]">
        <Link to={`${attendance}?screen=1`} className={buttonClass('light', '!bg-ink !text-paper focus-visible:outline-paper')}>
          <Icon name="qr_code_2" className="text-[20px]" />
          Chiếu mã
        </Link>
        <Link to={attendance} className={buttonClass('light', 'focus-visible:outline-paper')}>
          <Icon name="how_to_reg" className="text-[20px]" />
          Điểm danh
        </Link>
      </div>
    </section>
  )
}

function NextEvent({ event }: { event: TodayEvent | null }) {
  if (!event) return <p className="rounded-xl border border-[#D5DDE8] px-4 py-3.5 text-muted">Chưa có sự kiện nào sắp tới.</p>
  const days = daysUntil(event.startAt)
  const { registeredCount, capacity } = event
  return (
    <section className="relative rounded-xl border border-[#D5DDE8] px-4 pb-4 pt-3.5 text-[16px] hover:bg-soft">
      <p className="font-extrabold text-[#6B4700]">{days === 1 ? 'Ngày mai' : `Còn ${days} ngày`}</p>
      <h2 className="font-display text-[21px] font-bold leading-[1.12] [overflow-wrap:anywhere]">
        <Link to={`/admin/events/${event.id}`} className="after:absolute after:inset-0 after:rounded-xl">
          {event.title}
        </Link>
      </h2>
      <p className="text-muted">{nextWhen(event)}</p>
      {event.needsSeat ? (
        <>
          <p className="mb-[5px] mt-[9px] flex justify-between text-[15px] font-extrabold">
            <span>Đã giữ chỗ</span>
            <span>{capacity === null ? `${registeredCount} bạn` : `${registeredCount}/${capacity}`}</span>
          </p>
          {capacity !== null && (
            <div aria-hidden className="h-[9px] overflow-hidden rounded-full bg-[#DDE4EE]">
              <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${Math.min(100, (registeredCount / capacity) * 100)}%` }}>
                {['bg-apc-red', 'bg-apc-gold', 'bg-apc-blue'].map((color) => (
                  <span key={color} className={`flex-1 ${color}`} />
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="mt-[9px] text-[15px] font-extrabold">Cả nhà cứ tới, không cần giữ chỗ</p>
      )}
    </section>
  )
}

function DepartmentToday({ today, department }: { today: Today; department: NonNullable<Today['department']> }) {
  const { user } = useAuth()
  const quick = useQuickLinks()
  const lines = today.tasks.map((task) => taskLine(task, { departments: department.names, canPublish: !!user?.canPublishWeb })).filter(notNull)
  const live = today.live.map((event) => ({ id: event.id, ...liveLine(event) }))
  const total = lines.length + live.length
  const role = `Trưởng ban ${department.names.map((name) => name.replace(/^Ban /, '')).join(', ')}`
  const pill = 'inline-flex items-center gap-1.5 rounded-full py-[3px] pl-[9px] pr-3 text-[14.5px] font-bold'
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-[18px]">
      <div className="grid min-w-0 flex-1 gap-5 lg:gap-[18px]">
        {total === 0 && today.failed.length === 0 ? (
          <Rest text="Hiện không có đơn nào đang chờ và không có buổi nào chưa chốt điểm danh.">
            <QuickLinks links={quick} className="w-[min(348px,80vw)] lg:w-auto lg:grid-cols-2" />
          </Rest>
        ) : (
          <section className="lg:overflow-hidden lg:rounded-[14px] lg:border lg:border-[#D5DDE8]">
            <div className="max-lg:mb-1 lg:flex lg:items-center lg:gap-4 lg:bg-apc-gold-pale lg:px-5 lg:pb-2.5 lg:pt-3">
              <img src="/assets/mascot/lua_loa.webp" alt="" width={106} height={104} className="h-[104px] w-auto max-lg:hidden" />
              <div className="min-w-0">
                <p className={`${pill} bg-apc-gold-pale lg:bg-paper`}>
                  <Icon name="visibility" className="text-[18px] text-apc-blue" />
                  <span>
                    <span className="max-lg:hidden">Bạn đang xem với vai </span>
                    <span className="lg:hidden">Vai </span>
                    {role}
                  </span>
                </p>
                <h1 className="mt-1.5 font-display text-[27px] font-extrabold leading-[1.05] lg:text-[36px]">{total > 0 ? `Ban mình đang có ${total} việc` : 'Chưa tải được việc của ban'}</h1>
                <p className="text-[16px] max-lg:hidden">
                  Hôm nay là {weekdayDate(new Date())}, {mostUrgent(today.live[0], lines)}.
                </p>
              </div>
            </div>
            <TaskList department lines={lines} live={live} />
          </section>
        )}
        <UpcomingBlock events={department.upcoming} />
      </div>
      <aside aria-label="Thành viên trong ban" className="lg:w-[326px] lg:shrink-0">
        <PeopleBlock people={department.people} viewerId={user?.id} />
      </aside>
    </div>
  )
}
