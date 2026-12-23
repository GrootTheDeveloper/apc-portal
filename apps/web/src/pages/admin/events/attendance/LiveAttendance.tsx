import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { MascotState } from '../../../../components/MascotState'
import { SearchField } from '../../../../components/SearchField'
import { SelectBar } from '../../../../components/SelectBar'
import { StickyAction } from '../../../../components/StickyAction'
import { useSelection } from '../../../../hooks/useSelection'
import { useToast } from '../../../../hooks/useToast'
import { formatDayMonth, formatTime } from '../../../../lib/format'
import { daysUntil } from '../../../../lib/vnTime'
import { matches } from '../../recruitment/board'
import { AddPersonDialog, PeopleResults } from '../AddPerson'
import { byGivenName, closedReason, countView, inView, noPhotoNames, rowKey, type View } from '../attendanceState'
import type { AddedPerson, AttendanceData, AttendanceRow } from '../types'
import { AttendanceItem } from './AttendanceItem'
import { FinalizeDialog } from './FinalizeDialog'
import { ScreenDialog } from './ScreenDialog'
import type { Attendance } from './useAttendance'

const VIEWS: { view: View; label: string }[] = [
  { view: 'waiting', label: 'Chưa tới' },
  { view: 'present', label: 'Đã tới' },
  { view: 'excused', label: 'Vắng có phép' },
  { view: 'all', label: 'Tất cả' },
]

/** "18:30", ngày khác thì "18:30 25/12" */
const moment = (value: string) => (daysUntil(value) === 0 ? formatTime(value) : `${formatTime(value)} ${formatDayMonth(value)}`)

/** Giờ hiện tại, tự nhảy đúng lúc `at` tới để nút tự mở khóa. */
function useReached(at: string) {
  const [now, setNow] = useState(() => Date.now())
  const wait = Date.parse(at) - now
  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(wait, 3_600_000))
    return () => clearTimeout(timer)
  }, [wait])
  return wait <= 0
}

type LiveProps = { eventId: string; event: AttendanceData['event']; attendance: Attendance }

export function LiveAttendance({ eventId, event, attendance }: LiveProps) {
  const toast = useToast()
  const { rows, mark } = attendance
  // Điện thoại thường dùng ở cửa phòng, nên mở sẵn những bạn chưa tới.
  const [view, setView] = useState<View>(() => (window.matchMedia('(max-width: 767px)').matches ? 'waiting' : 'all'))
  /** các dòng vừa chạm ở mục đang xem: vẫn đứng yên để dễ sửa khi chạm nhầm */
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set())
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  // `?screen=1` là nút Chiếu mã ở trang Hôm nay; chưa tới giờ mở mã thì ở lại trang này để đọc lý do.
  const [dialog, setDialog] = useState<'screen' | 'finalize' | null>(() =>
    new URLSearchParams(window.location.search).has('screen') && Date.parse(event.checkIn.opensAt) <= Date.now() ? 'screen' : null,
  )

  const sorted = [...rows].sort(byGivenName)
  // Đang tìm thì tìm trong cả buổi, không chỉ mục đang xem.
  const found = q ? sorted.filter((row) => matches({ applicantName: row.fullName, studentId: row.studentId ?? '' }, q)) : sorted
  const missing = q !== '' && found.length === 0
  const shown = q && !missing ? found : sorted.filter((row) => inView(view, row.attendanceStatus) || kept.has(rowKey(row)))
  const selection = useSelection(shown.map(rowKey))
  const selected = shown.filter((row) => selection.has(rowKey(row)))

  const present = countView('present', rows)
  const waiting = countView('waiting', rows)
  const closed = closedReason(event)
  const started = useReached(event.startAt)
  const codeOpen = useReached(event.checkIn.opensAt)
  const codeOver = useReached(event.checkIn.closesAt)

  const finalizeBlocked = closed
    ? closed
    : !started
      ? `Buổi bắt đầu lúc ${moment(event.startAt)}, từ lúc đó bạn mới chốt được. Bạn nào tới sớm cứ ghi có mặt nhé.`
      : attendance.stuck
        ? `Còn ${attendance.pending} lượt chưa gửi được. Khi có mạng lại, bạn chốt được nhé.`
        : null
  const codeBlocked = closed ? null : !codeOpen ? `Bạn chiếu mã được từ ${moment(event.checkIn.opensAt)}.` : codeOver ? 'Buổi đã xong khá lâu nên mã không còn dùng được. Bạn vẫn ghi tay được nhé.' : null

  function change(targets: AttendanceRow[], next: Parameters<typeof mark>[1]) {
    setKept((current) => new Set([...current, ...targets.map(rowKey)]))
    mark(targets, next)
  }
  function changeSelected(next: Parameters<typeof mark>[1]) {
    change(selected, next)
    selection.clear()
  }
  function show(next: View) {
    setView(next)
    setKept(new Set())
  }
  function added({ added: isNew, asOf, item }: AddedPerson) {
    attendance.accept(item, asOf)
    attendance.reload()
    setKept((current) => new Set([...current, rowKey(item)]))
    setAdding(null)
    setQ('')
    toast(isNew ? `Đã thêm ${item.fullName} và ghi có mặt` : `${item.fullName} có trong danh sách rồi, đã ghi có mặt`)
  }

  const pills = VIEWS.map(({ view: value, label }) => (
    <button key={value} type="button" aria-pressed={view === value} onClick={() => show(value)} className={`${pillClass(view === value)} ${value === 'excused' ? 'max-md:hidden' : ''}`}>
      {label} {countView(value, rows)}
    </button>
  ))
  const screenButton = (variant: 'blue' | 'outline', className: string) => (
    <Button type="button" variant={variant} className={className} disabled={!!closed || !!codeBlocked} onClick={() => setDialog('screen')}>
      <Icon name="qr_code_2" className="text-[20px]" />
      Chiếu mã
    </Button>
  )
  const progress = !event.noSeat && <progress aria-label="Số bạn đã tới" className="seat-bar" max={Math.max(1, rows.length)} value={present} />
  const names = noPhotoNames(sorted)
  const unphoto = selected.length > 0 && selected.every((row) => row.noPhoto)

  return (
    <>
      <div className="attendance-phone -mx-4 -mt-2 mb-3.5 bg-ink px-4 pb-4 pt-3 text-paper md:hidden">
        <div className="-ml-2 flex items-center gap-1.5">
          <Link to={`/admin/events/${eventId}`} aria-label="Quay lại trang buổi" className="grid h-11 w-11 shrink-0 place-items-center">
            <Icon name="arrow_back" />
          </Link>
          <h1 className="min-w-0 truncate font-extrabold">{event.title}</h1>
        </div>
        <div className="mb-2 mt-0.5 flex items-end justify-between gap-3">
          <p className="text-[19px] font-bold">
            <b className="font-display text-[46px] font-extrabold leading-none text-apc-gold-soft">{present}</b> {event.noSeat ? 'bạn đã tới' : `/${rows.length} có mặt`}
          </p>
          {screenButton('outline', '')}
        </div>
        {progress}
        {codeBlocked && <p className="mt-2 text-[14.5px]">{codeBlocked}</p>}
      </div>

      {closed && <p className="admin-note admin-note-gold">{closed}</p>}
      {attendance.stuck && (
        <p role="status" className="admin-note admin-note-gold flex items-center gap-2">
          <Icon name="cloud_off" />
          {attendance.stuck === 'network' ? 'Mạng đang yếu.' : 'Máy chủ đang bận.'} Tụi mình giữ {attendance.pending} lượt ở máy này và sẽ tự gửi lại, bạn cứ điểm danh tiếp nhé.
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_270px] xl:grid-cols-[minmax(0,1fr)_310px]">
        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap items-center gap-2 max-md:flex-col-reverse max-md:items-stretch">
            <div role="group" aria-label="Lọc danh sách" className={`flex min-w-0 flex-1 gap-2 overflow-x-auto ${missing ? 'max-md:hidden' : ''}`}>
              {pills}
            </div>
            {names && <NoPhotoNote names={names} className={missing ? 'hidden' : 'md:hidden'} />}
            <div className="relative md:w-[250px] lg:max-xl:w-[200px]">
              <SearchField label="Tên hoặc MSSV" value={q} onSearch={setQ} />
              {missing && (
                <div className="z-10 mt-1.5 rounded-xl border-[1.5px] border-ink bg-paper p-3 max-md:rounded-[14px] max-md:border-[#D5DDE8] md:absolute md:right-0 md:w-[368px]">
                  <PeopleResults eventId={eventId} q={q} mode="present" disabled={!!closed} onAdded={added} onNew={() => setAdding(q)} />
                </div>
              )}
            </div>
          </div>
          {names && <NoPhotoNote names={names} className="mb-2.5 max-md:hidden" />}

          <div className={missing ? 'max-md:hidden' : ''}>
            {shown.length > 0 ? (
              <ul aria-label="Danh sách điểm danh" className="attendance-list min-[1700px]:grid min-[1700px]:grid-cols-2 min-[1700px]:[&>:nth-child(odd)]:border-r">
                {shown.map((row) => (
                  <AttendanceItem
                    key={rowKey(row)}
                    row={row}
                    disabled={!!closed}
                    waiting={attendance.isWaiting(row) ? attendance.stuck : null}
                    note={attendance.clashOf(row)}
                    selected={selection.has(rowKey(row))}
                    onSelect={() => selection.toggle(rowKey(row))}
                    onChange={(next) => change([row], next)}
                    onRetry={attendance.retry}
                  />
                ))}
              </ul>
            ) : rows.length === 0 ? (
              <MascotState kind="empty" title="Chưa có ai giữ chỗ" text="Khi có người tới, bạn gõ tên vào ô tìm phía trên để thêm nhanh nhé." />
            ) : view === 'waiting' ? (
              <MascotState kind="rest" title="Mọi người tới đủ rồi" text="Không còn bạn nào chưa tới." />
            ) : (
              <MascotState kind="empty" title={view === 'present' ? 'Chưa có bạn nào tới' : 'Chưa có bạn nào xin vắng'} />
            )}
          </div>
        </div>

        <aside className="grid gap-3 max-lg:order-first max-lg:grid-cols-2 max-md:hidden">
          <section className="rounded-[14px] border border-[#D5DDE8] px-[18px] pb-4 pt-3">
            <p className="mb-2 text-[19px] font-extrabold">
              <b className="font-display text-[56px] font-extrabold leading-none text-apc-blue">{present}</b> {event.noSeat ? 'bạn đã tới' : `trên ${rows.length} đã tới`}
            </p>
            {progress}
            <p className="mt-2.5 flex gap-4 text-muted">
              <span>
                Vắng có phép <b className="ml-1 text-ink">{countView('excused', rows)}</b>
              </span>
              {!event.noSeat && (
                <span>
                  Chưa tới <b className="ml-1 text-ink">{waiting}</b>
                </span>
              )}
            </p>
          </section>
          <div>
            {screenButton('blue', 'w-full !min-h-[50px]')}
            {codeBlocked && <p className="mt-1.5 text-[14.5px] text-muted">{codeBlocked}</p>}
          </div>
          <section className="rounded-[14px] border border-[#D5DDE8] p-4 max-lg:col-span-2">
            <h2 className="portal-h2 mb-2">Khi kết thúc buổi</h2>
            <Button type="button" className="w-full !min-h-12" disabled={!!finalizeBlocked} onClick={() => setDialog('finalize')}>
              <Icon name="lock" className="text-[20px]" />
              Chốt điểm danh
            </Button>
            <p className="mt-2 text-[14.5px] text-muted">{finalizeBlocked ?? 'Sau khi chốt, chỉ Ban Chủ nhiệm mới sửa được và mỗi lần sửa cần ghi lý do.'}</p>
          </section>
        </aside>
      </div>

      <div className="md:hidden">
        <StickyAction>
          <div>
            {finalizeBlocked && !closed && <p className="mb-1.5 text-[14.5px] text-muted">{finalizeBlocked}</p>}
            <Button type="button" className="w-full !min-h-[50px]" disabled={!!finalizeBlocked} onClick={() => setDialog('finalize')}>
              Chốt điểm danh
            </Button>
          </div>
        </StickyAction>
      </div>

      {selected.length > 0 && (
        <SelectBar label={`Đã chọn ${selected.length} bạn`} onClear={selection.clear}>
          <Button type="button" variant="blue" onClick={() => changeSelected({ to: 'PRESENT' })}>
            <Icon name="check" className="text-[20px]" />
            Đánh dấu có mặt
          </Button>
          <Button type="button" variant="outline" onClick={() => changeSelected({ to: 'EXCUSED' })}>
            <Icon name="event_busy" className="text-[20px]" />
            Đánh dấu vắng có phép
          </Button>
          <Button type="button" variant="outline" onClick={() => changeSelected({ noPhoto: !unphoto })}>
            <Icon name={unphoto ? 'photo_camera' : 'no_photography'} className="text-[20px]" />
            {unphoto ? 'Cho đăng ảnh' : 'Không đăng ảnh'}
          </Button>
        </SelectBar>
      )}

      {adding !== null && <AddPersonDialog eventId={eventId} mode="present" name={adding} onClose={() => setAdding(null)} onAdded={added} />}
      {dialog === 'screen' && <ScreenDialog eventId={eventId} survey={event.survey} onClose={() => (setDialog(null), attendance.reload())} />}
      {dialog === 'finalize' && (
        <FinalizeDialog
          eventId={eventId}
          event={event}
          rows={rows}
          pending={attendance.pending}
          onClose={() => setDialog(null)}
          onReview={() => show('waiting')}
          onDone={() => {
            attendance.reload()
            toast('Đã chốt điểm danh')
          }}
          onReload={attendance.reload}
        />
      )}
    </>
  )
}

const NoPhotoNote = ({ names, className }: { names: string; className: string }) => (
  <p className={`flex items-center gap-2 rounded-[11px] bg-apc-gold-pale px-3 py-2 font-extrabold ${className}`}>
    <Icon name="no_photography" className="text-[21px] text-[#8A5B00]" />
    <span className="min-w-0 [overflow-wrap:anywhere]">Không đăng ảnh có {names}</span>
  </p>
)
