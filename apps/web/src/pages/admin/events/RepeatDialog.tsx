import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { formatTime, formatWeekday, toVnDatetimeInput } from '../../../lib/format'
import { addMonths, calendarCells, monthKeyLabel, parseMonthKey } from '../../../lib/vnTime'
import { placeText } from './eventText'
import { everyWeeks, MAX_REPEAT, toggleDay } from './repeatDates'
import type { AdminEvent } from './types'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const PRESETS = [
  { label: 'Mỗi tuần, 8 buổi', step: 1, count: 8 },
  { label: 'Mỗi hai tuần', step: 2, count: 4 },
] as const

type Props = { event: AdminEvent; onClose: () => void; onDone: () => void }

/** Lặp lại một buổi: chọn nhiều ngày một lần, mỗi ngày thành một bản nháp trong cùng chuỗi. */
export function RepeatDialog({ event, onClose, onDone }: Props) {
  const navigate = useNavigate()
  const toast = useToast()
  const errors = useFormErrors()
  const now = toVnDatetimeInput(new Date())
  const today = now.slice(0, 10)
  const [startDay = '', startTime] = toVnDatetimeInput(event.startAt).split('T')
  const [preset, setPreset] = useState<number | null>(0)
  const [days, setDays] = useState<readonly string[]>(() => everyWeeks(startDay, today, PRESETS[0].step, PRESETS[0].count))
  const [month, setMonth] = useState(days[0]!.slice(0, 7))
  const [seriesName, setSeriesName] = useState((event.seriesName ?? event.title).slice(0, 100))
  const [pending, setPending] = useState(false)
  // Hộp tự đưa con trỏ vào ô chữ đầu tiên là Tên chuỗi, trên điện thoại sẽ cuộn mất phần chọn ngày.
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])

  function choose(index: number | null) {
    setPreset(index)
    errors.edited('dates')
    if (index === null) return
    const next = everyWeeks(startDay, today, PRESETS[index]!.step, PRESETS[index]!.count)
    setDays(next)
    setMonth(next[0]!.slice(0, 7))
  }

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    errors.reset()
    setPending(true)
    try {
      const { created, skipped } = await api<{ created: { id: string }[]; skipped: string[] }>(`/admin/events/${event.id}/repeat`, { body: { dates: days, seriesName } })
      onDone()
      const skippedNote = skipped.length > 0 ? `, bỏ qua ${skipped.length} ngày chuỗi này đã có buổi` : ''
      toast(created.length > 0 ? `Đã tạo ${created.length} bản nháp${skippedNote}` : 'Các ngày này chuỗi đã có buổi rồi, nên tụi mình không tạo thêm', {
        label: 'Xem các bản nháp',
        onClick: () => navigate(`/admin/events?${new URLSearchParams({ view: 'draft', q: event.title })}`),
      })
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <AdminModal narrow title="Lặp lại buổi này" onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-4 px-1 pb-4 sm:px-2">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red mb-0">
              {errors.message}
            </p>
          )}
          <div className="flex items-center gap-3 rounded-xl bg-soft px-3.5 py-3">
            <Icon name="event" className="text-[24px] text-apc-blue" />
            <p className="min-w-0 leading-snug">
              <b className="[overflow-wrap:anywhere]">{event.title}</b>
              <span className="block text-[14.5px] text-muted">
                {formatWeekday(event.startAt).replace(/ [\d/]+$/, '')}, {formatTime(event.startAt)} đến {formatTime(event.endAt)}, {placeText(event)}
                {event.capacity !== null && `, ${event.capacity} chỗ`}
              </span>
            </p>
          </div>

          <div>
            <h2 className="mb-1.5 font-extrabold">Chọn nhanh</h2>
            <div role="group" aria-label="Chọn nhanh" className="flex flex-wrap gap-2">
              {PRESETS.map(({ label }, index) => (
                <button key={label} ref={index === 0 ? first : undefined} type="button" aria-pressed={preset === index} className={pillClass(preset === index)} onClick={() => choose(index)}>
                  {label}
                </button>
              ))}
              <button type="button" aria-pressed={preset === null} className={pillClass(preset === null)} onClick={() => choose(null)}>
                Tự chọn ngày
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between">
              <MonthButton label="Tháng trước" icon="chevron_left" disabled={month <= today.slice(0, 7)} onClick={() => setMonth(addMonths(month, -1))} />
              <MonthButton label="Tháng sau" icon="chevron_right" onClick={() => setMonth(addMonths(month, 1))} />
            </div>
            <div className="-mt-11 grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {[month, addMonths(month, 1)].map((key) => (
                <MonthGrid
                  key={key}
                  month={key}
                  // Ngày đã qua, hôm nay mà đã quá giờ, và ngày của chính buổi này thì không tạo thêm được.
                  isClosed={(day) => `${day}T${startTime}` < now || day === startDay}
                  days={days}
                  onToggle={(day) => {
                    setPreset(null)
                    errors.edited('dates')
                    setDays(toggleDay(days, day))
                  }}
                />
              ))}
            </div>
            <p role="status" className="mt-2 text-[14.5px] text-muted">
              Bạn có thể bấm để thêm hoặc bỏ từng ngày. Hiện đang chọn {days.length} ngày{days.length >= MAX_REPEAT && ', đủ số ngày cho một lần tạo rồi'}.
            </p>
            <FieldError messages={errors.fields.dates} />
          </div>

          <label className={labelClass}>
            Tên chuỗi
            <input type="text" name="seriesName" maxLength={100} className={inputClass} aria-invalid={!!errors.fields.seriesName} value={seriesName} onChange={(changed) => setSeriesName(changed.target.value)} />
            <FieldError messages={errors.fields.seriesName} />
          </label>

          <p className="flex items-center gap-3 rounded-xl bg-[#DCE9FA] px-3.5 py-3 font-bold">
            <Icon name="info" className="text-[22px] text-apc-blue" />
            <span>
              Giờ, phòng, {event.qualifierStartAt && 'vòng sơ loại, '}ảnh bìa và người phụ trách sẽ được chép từ buổi cũ.
              {days.length > 0 && ` Tụi mình sẽ tạo ${days.length} bản nháp và chưa đăng lên web.`}
            </span>
          </p>
        </div>

        <div className="admin-actions items-center">
          {days.length === 0 && <p className="mr-auto text-[14.5px] text-muted">Bạn chọn ít nhất một ngày nhé.</p>}
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending || days.length === 0}>
            <Icon name="event_repeat" className="text-[20px]" />
            {pending ? 'Đang tạo…' : `Tạo ${days.length} bản nháp`}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

const MonthButton = ({ label, icon, disabled = false, onClick }: { label: string; icon: string; disabled?: boolean; onClick: () => void }) => (
  <button type="button" aria-label={label} disabled={disabled} className="relative z-10 grid h-11 w-11 place-items-center rounded-lg text-apc-blue hover:bg-soft disabled:invisible" onClick={onClick}>
    <Icon name={icon} className="text-[24px]" />
  </button>
)

type MonthGridProps = { month: string; isClosed: (day: string) => boolean; days: readonly string[]; onToggle: (day: string) => void }

function MonthGrid({ month, isClosed, days, onToggle }: MonthGridProps) {
  const { year, month: number } = parseMonthKey(month)!
  const cells = calendarCells(year, number)
  const lead = cells.findIndex((cell) => cell.inMonth)
  return (
    <section aria-label={monthKeyLabel(month)}>
      <h3 className="grid h-11 place-items-center font-extrabold">{monthKeyLabel(month)}</h3>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((weekday) => (
          <b key={weekday} aria-hidden className="text-[14px] text-muted">
            {weekday}
          </b>
        ))}
        {cells
          .filter((cell) => cell.inMonth)
          .map(({ day }) => {
            const key = `${month}-${String(day).padStart(2, '0')}`
            const picked = days.includes(key)
            return (
              <button
                key={key}
                type="button"
                aria-pressed={picked}
                aria-label={`Ngày ${day} ${monthKeyLabel(month).toLowerCase()}`}
                disabled={isClosed(key)}
                style={day === 1 ? { gridColumnStart: lead + 1 } : undefined}
                className={`mx-auto grid h-11 w-11 max-w-full place-items-center rounded-full text-[15px] font-extrabold disabled:text-[#9FB0C6] sm:h-9 ${picked ? 'bg-apc-blue text-paper' : 'hover:bg-apc-blue-pale'}`}
                onClick={() => onToggle(key)}
              >
                {day}
              </button>
            )
          })}
      </div>
    </section>
  )
}
