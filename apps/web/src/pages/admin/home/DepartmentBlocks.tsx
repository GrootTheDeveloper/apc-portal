import { Link } from 'react-router-dom'

import { PersonAvatar } from '../../../components/PersonAvatar'
import { formatTime } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import { capitalize, dayLabel, dayMonth, weekdayDate } from '../../../lib/when'
import { personNote, placeOf, type Today, type TodayUpcoming } from './today'

type Department = NonNullable<Today['department']>

function UpcomingCard({ event }: { event: TodayUpcoming }) {
  const today = daysUntil(event.startAt) <= 0
  return (
    <li className={`relative rounded-[14px] px-[15px] pb-[15px] pt-[13px] ${today ? 'bg-ink text-paper' : 'bg-soft hover:bg-apc-blue-pale'}`}>
      <p className={`text-[14.5px] font-extrabold ${today ? 'text-apc-gold-soft' : 'text-apc-blue'}`}>{today ? `${capitalize(dayLabel(event.startAt))} ${dayMonth(event.startAt)}` : capitalize(weekdayDate(event.startAt))}</p>
      <p className="mb-[3px] mt-px font-display text-[30px] font-extrabold leading-[1.05]">{formatTime(event.startAt)}</p>
      <h3 className="font-bold leading-[1.3] [overflow-wrap:anywhere]">
        {/* Sự kiện của ban khác thì trưởng ban chỉ xem được ở khu thành viên. */}
        <Link to={event.own ? `/admin/events/${event.id}` : `/portal/events/${event.id}`} className="after:absolute after:inset-0 after:rounded-[14px]">
          {event.part && `${event.part}: `}
          {event.title}
        </Link>
      </h3>
      <p className={`text-[14.5px] ${today ? 'text-apc-blue-pale' : 'text-muted'}`}>{placeOf(event)}</p>
    </li>
  )
}

/** "Lịch sắp tới của ban": ba buổi gần nhất. */
export function UpcomingBlock({ events }: { events: Department['upcoming'] }) {
  return (
    <section>
      <h2 className="mb-[9px] font-display text-[22px] font-bold leading-[1.12]">Lịch sắp tới của ban</h2>
      {events.length === 0 ? (
        <p className="rounded-[14px] bg-soft px-[15px] py-[13px] text-muted">
          Ban mình chưa có buổi nào sắp tới.{' '}
          <Link to="/admin/events/new" className="font-extrabold text-apc-blue hover:underline">
            Tạo sự kiện
          </Link>
        </p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-3">
          {events.map((event) => (
            <UpcomingCard key={event.id} event={event} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** "Thành viên trong ban": ai mới vào, ai chưa đăng nhập lần nào. */
export function PeopleBlock({ people, viewerId }: { people: Department['people']; viewerId: string | undefined }) {
  const more = people.total - people.items.length
  return (
    <section className="rounded-[14px] border border-[#D5DDE8] px-4 pb-1.5 pt-3.5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="font-display text-[22px] font-bold leading-[1.12]">Thành viên trong ban</h2>
        <b className="shrink-0 text-muted">{people.total} bạn</b>
      </div>
      <ul>
        {people.items.map((person) => (
          <li key={person.id} className="relative flex min-h-[54px] items-center gap-[11px] border-t border-[#D5DDE8] py-1">
            <PersonAvatar name={person.fullName} src={person.avatarUrl} size={38} />
            <div className="min-w-0 flex-1 leading-[1.25]">
              <Link to={`/admin/members/${person.id}`} className="font-bold after:absolute after:inset-0 hover:text-apc-blue">
                {person.fullName}
              </Link>
              <p className="text-[14px] text-muted">{personNote(person, viewerId)}</p>
            </div>
            {person.neverSignedIn ? (
              <span className="shrink-0 rounded-[7px] bg-apc-gold-pale px-[9px] py-0.5 text-[14px] font-extrabold text-[#6B4700]">Chưa đăng nhập</span>
            ) : (
              person.isNew && <span className="shrink-0 rounded-[7px] bg-apc-blue-pale px-[9px] py-0.5 text-[14px] font-extrabold text-[#0B4A94]">Mới</span>
            )}
          </li>
        ))}
      </ul>
      {more > 0 && (
        <Link to="/admin/members" className="flex min-h-11 items-center justify-center border-t border-[#D5DDE8] font-extrabold text-apc-blue hover:underline">
          Xem thêm {more} bạn
        </Link>
      )}
    </section>
  )
}
