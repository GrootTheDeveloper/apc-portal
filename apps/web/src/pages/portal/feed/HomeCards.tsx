import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { DateBox } from '../../../components/DateBox'
import { FaceRating } from '../../../components/FaceRating'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { eventIcon } from '../../../lib/eventVisual'
import { formatTime } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import { capitalize, dayLabel, timeAndDay, weekdayDate } from '../../../lib/when'
import { seatNote } from './seats'
import { departmentLabel, nameList, shortName } from './text'
import type { HomeData, SeatEvent } from './types'

// Các thẻ quanh Bảng tin, dữ liệu từ GET /portal/me/home. Thẻ nào không có gì thì trang không vẽ.

type Card<T> = T & { className: string }

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')

const CardError = ({ text }: { text: string }) =>
  text && (
    <p role="alert" className="mt-2 font-bold text-apc-red-deep">
      {text}
    </p>
  )

export function HostingCard({ event, className }: Card<{ event: NonNullable<HomeData['hosting']> }>) {
  const button = 'inline-flex min-h-[50px] items-center justify-center gap-1.5 rounded-[9px] px-3 text-[15.5px] font-extrabold no-underline'
  return (
    <section className={`${className} rounded-[14px] bg-apc-red px-4 py-[15px] text-paper`}>
      <p className="font-extrabold">Bạn phụ trách, {timeAndDay(event.startAt)}</p>
      <h2 className="font-display text-[22px] font-bold leading-[1.15] [overflow-wrap:anywhere]">{event.title}</h2>
      <p className="mb-3 mt-0.5">
        {event.registeredCount === null ? 'Buổi này khỏi giữ chỗ' : event.registeredCount > 0 ? `${event.registeredCount} bạn đã giữ chỗ` : 'Chưa có bạn nào giữ chỗ'}
        {event.location && `, ${event.location}`}
      </p>
      {event.canManage ? (
        <div className="grid grid-cols-2 gap-2">
          <Link to={`/admin/events/${event.id}/attendance?screen=1`} className={`${button} bg-ink text-paper hover:text-paper`}>
            <Icon name="qr_code_2" className="text-[20px]" />
            Chiếu mã
          </Link>
          <Link to={`/admin/events/${event.id}/attendance`} className={`${button} bg-paper text-ink`}>
            <Icon name="how_to_reg" className="text-[20px]" />
            Điểm danh
          </Link>
        </div>
      ) : (
        <Link to={`/portal/events/${event.id}`} className={`${button} w-full bg-paper text-ink`}>
          Mở buổi
        </Link>
      )}
    </section>
  )
}

export function TicketCard({ event, className }: Card<{ event: NonNullable<HomeData['next']> }>) {
  const [now] = useState(() => Date.now())
  const started = new Date(event.startAt).getTime() <= now
  const icon = eventIcon(event.eventType)
  return (
    <Link to={`/portal/events/${event.id}`} className={`${className} flex items-center gap-3 rounded-[14px] bg-apc-blue py-2.5 pl-2.5 pr-3 text-paper no-underline hover:text-paper`}>
      <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl ${icon.tone}`}>
        <img src={icon.src} alt="" width={icon.width} height={220} className="h-12 w-auto max-w-[94%] object-contain" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block font-extrabold [overflow-wrap:anywhere]">
          {started ? 'Đang diễn ra' : `${capitalize(dayLabel(event.startAt))} ${formatTime(event.startAt)}`}, {event.title}
        </b>
        <span className="block">Mở buổi{event.location && `, ${event.location}`}</span>
      </span>
      <Icon name="chevron_right" />
    </Link>
  )
}

export function SurveyCard({ event, onAnswered, className }: Card<{ event: NonNullable<HomeData['survey']>; onAnswered: () => void }>) {
  return (
    <section className={`${className} rounded-[14px] bg-apc-gold-pale px-3.5 py-3.5`}>
      <h2 className="font-display text-[21px] font-bold leading-[1.15] [overflow-wrap:anywhere]">Bạn thấy buổi {event.title} thế nào?</h2>
      <p className="mt-0.5">Bạn chạm một biểu tượng là đủ, không ai biết bạn chọn mức nào.</p>
      <FaceRating eventId={event.id} title={event.title} onAnswered={onAnswered} />
    </section>
  )
}

export function CertificateCard({ certificate, className }: Card<{ certificate: NonNullable<HomeData['certificate']> }>) {
  return (
    <Link to={`/portal/certificates/${certificate.id}`} className={`${className} flex min-h-[74px] items-center gap-3.5 rounded-[14px] bg-apc-blue-pale px-4 py-3 text-ink no-underline hover:text-ink`}>
      <Icon name="workspace_premium" className="text-[28px] text-apc-blue" />
      <span className="min-w-0 flex-1">
        <b className="block font-extrabold">Đã có giấy xác nhận</b>
        <span className="block [overflow-wrap:anywhere]">{certificate.title}</span>
      </span>
      <Icon name="download" className="text-[24px] text-apc-blue" />
    </Link>
  )
}

export function TasksCard({ tasks, onChanged, className }: Card<{ tasks: HomeData['tasks']; onChanged: () => void }>) {
  const toast = useToast()
  const [saving, setSaving] = useState<string[]>([])
  const [error, setError] = useState('')
  const save = (id: string, done: boolean) => api(`/portal/department/tasks/${id}/done`, { body: { done } })

  async function finish(id: string) {
    setSaving((all) => [...all, id])
    setError('')
    try {
      await save(id, true)
      toast('Xong một việc rồi, cảm ơn bạn nhé', {
        label: 'Hoàn tác',
        onClick: () =>
          void save(id, false).then(
            () => {
              setSaving((all) => all.filter((one) => one !== id))
              onChanged()
            },
            (caught: unknown) => setError(errorText(caught)),
          ),
      })
      onChanged()
    } catch (caught) {
      setSaving((all) => all.filter((one) => one !== id))
      setError(errorText(caught))
    }
  }

  return (
    <section className={`${className} rounded-[14px] border-2 border-apc-blue px-4 py-3`}>
      <h2 className="mb-1.5 font-display text-[19px] font-bold leading-[1.15]">Việc bạn đang nhận</h2>
      <ul className="grid gap-2">
        {tasks.map((task) => (
          <li key={task.id}>
            <label className={`flex min-h-12 items-center gap-2.5 ${task.auto ? '' : 'cursor-pointer'}`}>
              <span className="min-w-0 flex-1 leading-snug">
                <b className="block font-extrabold [overflow-wrap:anywhere]">{task.title}</b>
                <span className="text-[14.5px] text-muted">{[task.context, task.dueAt && `hạn ${weekdayDate(task.dueAt)}`].filter(Boolean).join(', ')}</span>
              </span>
              {task.auto ? (
                <span className="max-w-[112px] text-right text-[14.5px] leading-snug text-muted">Tự đánh dấu khi bạn làm xong</span>
              ) : (
                <>
                  <b className="text-[14.5px] font-extrabold">Đã xong</b>
                  <input type="checkbox" checked={saving.includes(task.id)} disabled={saving.includes(task.id)} onChange={() => finish(task.id)} className="h-[26px] w-[26px] shrink-0 accent-apc-blue" />
                </>
              )}
            </label>
            {task.noPhoto.length > 0 && <p className="text-[14.5px] font-extrabold text-[#6B4700]">Không đăng ảnh: {nameList(task.noPhoto)}</p>}
          </li>
        ))}
      </ul>
      <CardError text={error} />
    </section>
  )
}

const RECEIVE_NOTE: Record<string, string> = {
  BOARD: 'Vai này cần bảo mật 2 bước. Nếu chưa bật thì bạn bật trước ngày đó giúp nhé.',
  TECH_ADMIN: 'Vai này cần thêm một bạn đang giữ quyền kỹ thuật duyệt.',
}

/** Phần bàn giao nhiệm kỳ chờ mình nhận. Bấm từng phần, vì có thể nhận phần này mà còn hỏi lại phần kia. */
export function HandoverCard({ handover, onChanged, className }: Card<{ handover: NonNullable<HomeData['handover']>; onChanged: () => void }>) {
  const toast = useToast()
  const [saving, setSaving] = useState<string>()
  const [error, setError] = useState('')

  async function accept(id: string) {
    setSaving(id)
    setError('')
    try {
      await api(`/portal/handover/${id}/accept`, { body: {} })
      toast('Bạn đã nhận rồi, cảm ơn bạn nhé')
      onChanged()
    } catch (caught) {
      setError(errorText(caught))
    }
    setSaving(undefined)
  }

  return (
    <section className={`${className} rounded-[14px] border-2 border-apc-gold px-4 py-3`}>
      <h2 className="font-display text-[19px] font-bold leading-[1.15]">Bạn được giao cho nhiệm kỳ {yearLabel(handover.year)}</h2>
      <p className="mb-1.5 text-[14.5px] text-muted">Bắt đầu từ {weekdayDate(handover.effectiveAt)}. Bạn xem lời dặn rồi bấm Đã nhận giúp tụi mình nhé.</p>
      <ul className="grid gap-3">
        {handover.items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 basis-[180px] leading-snug">
              <b className="block font-extrabold [overflow-wrap:anywhere]">{item.title}</b>
              {item.from && <span className="block text-[14.5px] text-muted">Nhận từ {shortName(item.from)}</span>}
              {item.note && <p className="text-[15px] [overflow-wrap:anywhere]">“{item.note}”</p>}
              {item.role && RECEIVE_NOTE[item.role] && <p className="text-[14.5px] text-muted">{RECEIVE_NOTE[item.role]}</p>}
            </div>
            <Button variant="blue" className="!min-h-11 !px-4" disabled={saving !== undefined} onClick={() => void accept(item.id)}>
              {saving === item.id ? 'Đang lưu…' : 'Đã nhận'}
              <span className="sr-only">: {item.title}</span>
            </Button>
          </li>
        ))}
      </ul>
      <CardError text={error} />
    </section>
  )
}

/** Khối danh sách có tiêu đề in hoa. `items` là undefined khi đang tải. */
function ListCard({ title, count, empty, className, children }: Card<{ title: string; count: number | undefined; empty: string; children: ReactNode }>) {
  return (
    <section className={`${className} portal-card edge-card rounded-[10px] px-[17px] py-[15px] max-sm:px-4`}>
      <h2 className="portal-h2 mb-2.5">{title}</h2>
      {count === undefined && <p className="text-muted">Đang tải…</p>}
      {count === 0 && <p className="text-muted">{empty}</p>}
      {!!count && <ul className="grid gap-3">{children}</ul>}
    </section>
  )
}

const DATE_TONES = ['bg-[#FCE7C4] text-[#6B4700]', 'bg-[#DCE9FA] text-[#0B4A94]']

export function UpcomingCard({ events, className }: Card<{ events: SeatEvent[] | undefined }>) {
  return (
    <ListCard title="Sự kiện sắp tới" count={events?.length} empty="Chưa có buổi nào sắp tới, bạn ghé lại sau nhé." className={className}>
      {events?.map((event, index) => (
        <li key={event.id}>
          <Link to={`/portal/events/${event.id}`} className="group flex items-center gap-3 text-ink no-underline hover:text-ink">
            <DateBox date={event.startAt} className={DATE_TONES[index % 2]!} />
            <span className="min-w-0">
              <b className="block text-[15.5px] font-extrabold [overflow-wrap:anywhere] group-hover:underline">{event.title}</b>
              <span className="text-[14.5px] text-muted">{seatNote(event)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ListCard>
  )
}

function joinedNote(joinedAt: string): string {
  const days = -daysUntil(joinedAt)
  if (days <= 0) return ', gia nhập hôm nay'
  if (days === 1) return ', gia nhập hôm qua'
  return days < 7 ? `, gia nhập ${days} ngày trước` : ''
}

export function NewMembersCard({ members, className }: Card<{ members: HomeData['newMembers'] | undefined }>) {
  if (members?.length === 0) return null
  return (
    <ListCard title="Thành viên mới" count={members?.length} empty="" className={className}>
      {members?.map((member) => (
        <li key={member.id}>
          <Link to={`/portal/members/${member.id}`} className="group flex items-center gap-2.5 text-ink no-underline hover:text-ink">
            <PersonAvatar name={member.name} src={member.avatarUrl} size={38} />
            <span className="min-w-0">
              <b className="block font-extrabold group-hover:underline">{member.name}</b>
              <span className="text-[14.5px] text-muted">
                {member.departmentName ? departmentLabel(member.departmentName) : 'Chưa vào ban'}
                {joinedNote(member.joinedAt)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ListCard>
  )
}
