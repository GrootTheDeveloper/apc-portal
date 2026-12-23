import { type FormEvent, useState } from 'react'

import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { MascotState } from '../../../../components/MascotState'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useAuth } from '../../../../hooks/useAuth'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { formatDayMonth, formatTime } from '../../../../lib/format'
import { daysUntil } from '../../../../lib/vnTime'
import { weekdayDate } from '../../../../lib/when'
import { AddPersonDialog } from '../AddPerson'
import { byResult, countView, inView, placeOf, rowKey, type View } from '../attendanceState'
import type { AttendanceData, AttendanceRow, AttendanceStatus } from '../types'
import { useRegistrationExport } from '../useRegistrationExport'

const SHOWN = 8
const VIEWS: { view: View; label: string }[] = [
  { view: 'all', label: 'Tất cả' },
  { view: 'present', label: 'Có mặt' },
  { view: 'excused', label: 'Có phép' },
  { view: 'absent', label: 'Vắng' },
]
const RESULTS: { status: Exclude<AttendanceStatus, 'NOT_MARKED'>; label: string; badge: string }[] = [
  { status: 'PRESENT', label: 'Có mặt', badge: 'admin-badge-blue' },
  { status: 'EXCUSED', label: 'Có phép', badge: 'admin-badge-gold' },
  { status: 'ABSENT', label: 'Vắng', badge: 'admin-badge-red' },
]
// Buổi chốt từ trước có thể còn người chưa điểm danh.
const NOT_MARKED = { label: 'Chưa điểm danh', badge: '' }
const resultOf = (status: AttendanceStatus) => RESULTS.find((result) => result.status === status) ?? NOT_MARKED

type FinalProps = { eventId: string; data: AttendanceData; onChanged: () => void }

/** Kết quả đã chốt: ai cũng xem được, chỉ Ban Chủ nhiệm sửa kèm lý do và trả lời lời báo bị ghi vắng (EVT-17). */
export function FinalAttendance({ eventId, data, onChanged }: FinalProps) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const toast = useToast()
  const { exporting, download } = useRegistrationExport(eventId)
  const [view, setView] = useState<View>('all')
  const [all, setAll] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  /** sửa xong hoặc hủy sửa thì con trỏ về lại nút Sửa của dòng này */
  const [edited, setEdited] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const { event, items } = data
  const rows = items.filter((row) => inView(view, row.attendanceStatus)).sort(byResult)
  const shown = all ? rows : rows.slice(0, SHOWN)
  const appeals = items.filter((row) => row.appeal).sort((a, b) => a.appeal!.at.localeCompare(b.appeal!.at))
  const present = countView('present', items)

  function edit(key: string | null) {
    setEditing(key)
    if (key) setEdited(key)
  }
  function show(next: View) {
    setView(next)
    setAll(false)
    setEdited(null)
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,352px)]">
      <div className="min-w-0">
        <section className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl bg-ink px-5 py-3.5 text-paper">
          <Icon name="lock" className="text-[30px] text-apc-gold" />
          <div className="min-w-0 flex-1 basis-[240px]">
            <h2 className="font-display text-[20px] font-bold leading-snug">
              Đã chốt lúc {formatTime(event.finalizedAt!)}, {weekdayDate(event.finalizedAt!)}
            </h2>
            <p>{event.finalizedBy ? `${event.finalizedBy} đã chốt điểm danh. ` : ''}Chỉ Ban Chủ nhiệm mới sửa được, các bạn khác chỉ có thể xem.</p>
          </div>
          <Button type="button" variant="outline" disabled={exporting} onClick={() => void download({ status: 'REGISTERED' })}>
            <Icon name="download" className="text-[20px]" />
            {exporting ? 'Đang tải…' : 'Tải danh sách'}
          </Button>
        </section>

        <div role="group" aria-label="Lọc theo kết quả" className="mb-3 flex gap-2 overflow-x-auto">
          {VIEWS.map(({ view: value, label }) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => show(value)} className={pillClass(view === value)}>
              {label} {countView(value, items)}
            </button>
          ))}
        </div>

        {rows.length === 0 ? (
          <MascotState kind="empty" title={items.length === 0 ? 'Buổi này chưa ghi nhận ai' : 'Không có bạn nào ở mục này'} />
        ) : (
          <div className="overflow-hidden rounded-xl border border-[#D5DDE8]">
            <table className="final-table">
              <thead>
                <tr>
                  <th>Ai</th>
                  <th className="max-sm:whitespace-nowrap max-sm:!px-2">Trạng thái</th>
                  <th className="max-sm:hidden">Giờ vào</th>
                  {isBoard && (
                    <th>
                      <span className="sr-only">Sửa</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => {
                  const key = rowKey(row)
                  if (editing === key)
                    return (
                      <tr key={key}>
                        <td colSpan={4} className="final-editing">
                          <EditRow
                            eventId={eventId}
                            row={row}
                            onCancel={() => edit(null)}
                            onStale={onChanged}
                            onSaved={() => {
                              edit(null)
                              onChanged()
                              toast(`Đã sửa kết quả của ${row.fullName}`)
                            }}
                          />
                        </td>
                      </tr>
                    )
                  const result = resultOf(row.attendanceStatus)
                  return (
                    <tr key={key}>
                      <td>
                        <Person row={row} sub={placeOf(row)} />
                      </td>
                      <td className="max-sm:w-[1%] max-sm:whitespace-nowrap max-sm:!px-2">
                        <span className={`admin-badge !px-3 !py-1 !text-[15px] ${result.badge}`}>{result.label}</span>
                        {row.checkedInAt && <span className="block pt-1 text-[14px] text-muted sm:hidden">{formatTime(row.checkedInAt)}</span>}
                      </td>
                      <td className="text-muted max-sm:hidden">{row.checkedInAt && formatTime(row.checkedInAt)}</td>
                      {isBoard && (
                        <td className="text-right max-sm:w-[1%] max-sm:!pl-0 max-sm:!pr-1.5">
                          <button type="button" autoFocus={edited === key} onClick={() => edit(key)} className="inline-flex min-h-11 items-center justify-center gap-2 font-extrabold max-sm:w-11 text-apc-blue hover:underline">
                            <Icon name="edit" className="text-[20px]" />
                            <span className="max-sm:sr-only">Sửa</span>
                            <span className="sr-only"> kết quả của {row.fullName}</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {rows.length > shown.length && (
              <button type="button" onClick={() => setAll(true)} className="block min-h-[52px] w-full border-t border-[#D5DDE8] font-extrabold text-apc-blue underline hover:bg-soft">
                Xem đủ {rows.length} người
              </button>
            )}
          </div>
        )}

        {isBoard && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Button type="button" variant="outline" onClick={() => setAdding(true)}>
              <Icon name="person_add" className="text-[20px]" />
              Thêm người có đến
            </Button>
            <p className="text-[14.5px] text-muted">Chỉ dành cho Ban Chủ nhiệm, cần ghi lý do.</p>
          </div>
        )}
      </div>

      <aside className="grid gap-3.5 max-lg:order-first">
        {appeals.length > 0 && (
          <section className="rounded-2xl bg-apc-red p-3.5 text-paper">
            <h2 className="mb-2.5 px-0.5 font-display text-[24px] font-extrabold leading-[1.1]">
              {appeals.length} bạn báo có đến
              <br />
              nhưng đang ghi vắng
            </h2>
            <ul className="grid gap-2.5">
              {appeals.map((row) => (
                <Appeal key={rowKey(row)} eventId={eventId} row={row} canAnswer={isBoard} onAnswered={onChanged} />
              ))}
            </ul>
          </section>
        )}
        <section className="rounded-[14px] border border-[#D5DDE8] px-4 pb-4 pt-3">
          <p className="mb-1.5 font-extrabold">
            <b className="mr-1.5 font-display text-[42px] font-extrabold leading-none text-apc-blue">{present}</b>
            {event.noSeat ? 'bạn có mặt' : `trên ${items.length} người có mặt`}
          </p>
          {!event.noSeat && <progress aria-label="Số người có mặt" className="seat-bar" max={Math.max(1, items.length)} value={present} />}
          {data.certificateCount > 0 && (
            <p className="mt-2.5 text-muted">
              Giấy xác nhận đã mở cho {data.certificateCount} {event.guestCertificate ? 'bạn' : 'thành viên'}.
            </p>
          )}
        </section>
      </aside>

      {adding && (
        <AddPersonDialog
          eventId={eventId}
          mode="correct"
          onClose={() => setAdding(false)}
          onAdded={({ item }) => {
            setAdding(false)
            onChanged()
            toast(`Đã ghi ${item.fullName} có mặt`)
          }}
        />
      )}
    </div>
  )
}

const Person = ({ row, sub }: { row: AttendanceRow; sub: string }) => (
  <div className="flex min-w-0 items-center gap-2.5">
    <PersonAvatar name={row.fullName} src={row.avatarUrl} size={38} />
    <p className="min-w-0 leading-snug [overflow-wrap:anywhere]">
      <b className="block font-bold">{row.fullName}</b>
      <span className="text-[14.5px] text-muted">{sub}</span>
    </p>
  </div>
)

type EditRowProps = { eventId: string; row: AttendanceRow; onCancel: () => void; onSaved: () => void; /** người khác vừa sửa bạn này: tải lại, giữ lý do đang gõ */ onStale: () => void }

/** Sửa một kết quả ngay tại dòng, bắt buộc lý do. */
function EditRow({ eventId, row, onCancel, onSaved, onStale }: EditRowProps) {
  const errors = useFormErrors()
  // Đang vắng mà mở ra sửa thì gần như luôn là để ghi có mặt.
  const [status, setStatus] = useState<AttendanceStatus>(row.attendanceStatus === 'EXCUSED' ? 'EXCUSED' : 'PRESENT')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const changed = status !== row.attendanceStatus
  const blocked = !changed ? 'Bạn chọn kết quả mới trước nhé.' : !reason.trim() ? 'Bạn điền lý do để lưu nhé.' : null
  useUnsaved(reason.trim() !== '' && !pending)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || blocked) return
    errors.reset()
    setPending(true)
    try {
      await api(`/admin/events/${eventId}/registrations/${row.id}/attendance`, { method: 'PATCH', body: { attendanceStatus: status, from: row.attendanceStatus, reason } })
      onSaved()
    } catch (caught) {
      errors.fail(caught)
      if (caught instanceof ApiError && caught.status === 409) onStale()
      setPending(false)
    }
  }

  return (
    <form {...errors.form} noValidate onSubmit={submit} onKeyDown={(event) => event.key === 'Escape' && !event.nativeEvent.isComposing && onCancel()}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-[230px]">
          <Person row={row} sub={`${placeOf(row)}, hiện đang ghi ${resultOf(row.attendanceStatus).label}`} />
        </div>
        <div role="group" aria-label={`Kết quả mới của ${row.fullName}`} className="flex gap-1.5">
          {RESULTS.map((result) => (
            <button key={result.status} type="button" aria-pressed={status === result.status} disabled={pending} onClick={() => setStatus(result.status)} className={pillClass(status === result.status)}>
              {result.label}
            </button>
          ))}
        </div>
      </div>
      {errors.message && !errors.fields.reason && (
        <p role="alert" className="mt-2 font-bold text-apc-red-deep">
          {errors.message}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className={`${labelClass} min-w-0 flex-1 basis-[240px]`}>
          Lý do sửa (cần điền)
          <input autoFocus name="reason" maxLength={500} autoComplete="off" placeholder="Ví dụ: tới trễ, quên quét mã" className={inputClass} aria-invalid={!!errors.fields.reason} value={reason} onChange={(event) => setReason(event.target.value)} />
          <FieldError messages={errors.fields.reason} />
        </label>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Hủy sửa
        </Button>
        <Button type="submit" variant="blue" disabled={pending || blocked !== null}>
          {blocked && <Icon name="lock" className="text-[20px]" />}
          {pending ? 'Đang lưu…' : 'Lưu thay đổi'}
        </Button>
      </div>
      {blocked && <p className="mt-1.5 text-[14.5px] text-muted">{blocked}</p>}
    </form>
  )
}

const sentAt = (value: string) => `Gửi lúc ${formatTime(value)}${daysUntil(value) === 0 ? '' : ` ngày ${formatDayMonth(value)}`}`

function Appeal({ eventId, row, canAnswer, onAnswered }: { eventId: string; row: AttendanceRow; canAnswer: boolean; onAnswered: () => void }) {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const { note, at, witness } = row.appeal!

  async function answer(accept: boolean) {
    setPending(true)
    setFailure(null)
    try {
      await api(`/admin/events/${eventId}/claims/${row.id}`, { body: { accept } })
      onAnswered()
      toast(accept ? `Đã ghi ${row.fullName} có mặt` : `Đã giữ nguyên vắng cho ${row.fullName}`)
    } catch (caught) {
      setFailure(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được, bạn thử lại nhé.')
      if (caught instanceof ApiError && caught.status === 409) onAnswered()
      setPending(false)
    }
  }

  return (
    <li className="rounded-xl bg-paper p-3 text-ink">
      <Person row={row} sub={sentAt(at)} />
      {note && <p className="mt-2 [overflow-wrap:anywhere]">“{note}”</p>}
      {witness && <p className="mt-1 text-[14.5px] text-muted">Bạn ấy nói có {witness} đi cùng.</p>}
      {failure && (
        <p role="alert" className="mt-1.5 font-bold text-apc-red-deep">
          {failure}
        </p>
      )}
      {canAnswer ? (
        <div role="group" aria-label={`Trả lời ${row.fullName}`} className="mt-2.5 flex flex-wrap gap-2 [&>*]:flex-1 [&>*]:!px-3">
          <Button type="button" variant="blue" disabled={pending} onClick={() => void answer(true)}>
            <Icon name="check" className="text-[20px]" />
            Ghi có mặt
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => void answer(false)}>
            Giữ nguyên vắng
          </Button>
        </div>
      ) : (
        <p className="mt-2 text-[14.5px] text-muted">Ban Chủ nhiệm sẽ xem và trả lời bạn ấy.</p>
      )}
    </li>
  )
}
