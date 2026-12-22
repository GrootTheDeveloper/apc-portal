import { type FormEvent, type ReactNode, useState } from 'react'

import { Button } from '../../../components/Button'
import { type ButtonVariant, pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { EVENT_TYPES } from '../../events/types'
import { type EventFormValues, eventTimes, isContest, paperDeadline, validateEventForm } from './eventForm'
import { EventOptionsDialog } from './EventOptionsDialog'
import { departmentText } from './eventText'
import { DepartmentField, Optional } from './fields'
import { AUDIENCE_LABELS, type EventAudience } from './types'
import { useEventDepartments } from './useEventDepartments'

const AUDIENCES: EventAudience[] = ['PUBLIC', 'CLUB', 'DEPARTMENT']
const FORMATS = [
  { value: 'onsite', label: 'Gặp trực tiếp' },
  { value: 'online', label: 'Online' },
  { value: 'both', label: 'Cả hai' },
] as const

export type EventFormAction = { key: string; label: string; icon?: string; variant: ButtonVariant; run: (values: EventFormValues) => Promise<void> }

type Props = {
  initial: EventFormValues
  /** các nút ở chân hộp, nút đầu tiên cũng là việc của phím Enter */
  actions: (values: EventFormValues) => readonly EventFormAction[]
  /** đứng trước các nút: nút thôi */
  leave?: ReactNode
  /** quản lý ban sửa buổi thì không đổi được đối tượng */
  lockAudience?: boolean
  registeredCount?: number
}

type TextKey = 'title' | 'date' | 'from' | 'to' | 'endDate' | 'location' | 'onlineUrl' | 'capacity' | 'description' | 'qualifierDate' | 'qualifierFrom' | 'qualifierTo'

/** Bảy ô chính của một buổi, dùng cho cả tạo và sửa; phần còn lại nằm trong hộp Thêm tùy chọn. */
export function EventForm({ initial, actions, leave, lockAudience = false, registeredCount = 0 }: Props) {
  const departments = useEventDepartments()
  const [values, setValues] = useState(initial)
  const [pending, setPending] = useState<string | null>(null)
  const [showOptions, setShowOptions] = useState(false)
  useUnsaved(pending === null && JSON.stringify(values) !== JSON.stringify(initial))

  const problems = validateEventForm(values, { requireDepartment: !departments.isBoard, registeredCount })
  const errors = useFormErrors(problems)
  const contest = isContest(values)
  // Quản lý một ban thì ban đã gán sẵn, không cần hỏi.
  const askDepartment = departments.isBoard ? values.audience === 'DEPARTMENT' : departments.managed.length > 1

  function set<K extends keyof EventFormValues>(key: K, value: EventFormValues[K], ...cleared: string[]) {
    setValues((current) => ({ ...current, [key]: value }))
    if (cleared.length > 0) errors.edited(...cleared)
  }

  async function run(action: EventFormAction) {
    if (pending) return
    if (Object.keys(problems).length > 0) return errors.showAll()
    errors.reset()
    setPending(action.key)
    try {
      await action.run(values)
    } catch (caught) {
      errors.fail(caught)
    } finally {
      setPending(null)
    }
  }

  /** Ô chữ, ngày, giờ: `name` là tên trường của API để lỗi 422 rơi đúng chỗ. */
  const field = (key: TextKey, name: string) => ({
    name,
    value: values[key],
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
    className: inputClass,
    'aria-invalid': !!errors.fields[name],
  })

  const list = actions(values)
  const { startAt } = eventTimes(values)
  const hasPartner = values.partnerName.trim() !== ''
  const deadline = paperDeadline({ audience: values.audience, startAt, hasPartner })
  const note = deadline?.overdue ? (
    <>
      <Icon name="event_busy" className="text-[22px]" />
      {hasPartner ? 'Vì có đơn vị ngoài trường nên trường' : 'Trường'} cần hồ sơ trước {deadline.day}, hiện đã quá hạn.
    </>
  ) : contest ? (
    'Thể lệ PDF đính kèm ở tab Thông tin'
  ) : (
    deadline && `Trường cần hồ sơ trước ${deadline.day}.`
  )
  const formats = <Formats value={values.format} onChange={(format) => set('format', format, 'onlineUrl', 'location')} />

  return (
    <>
      <form
        {...errors.form}
        noValidate
        aria-label="Thông tin buổi"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          void run(list[0]!)
        }}
      >
        <div className="grid gap-4 px-1 pb-4 sm:px-2">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red mb-0">
              {errors.message}
            </p>
          )}

          <fieldset disabled={lockAudience}>
            <legend className="mb-1.5 font-extrabold">Buổi này dành cho ai</legend>
            <div className="flex flex-wrap gap-2">
              {AUDIENCES.map((audience) => (
                <button
                  key={audience}
                  type="button"
                  aria-pressed={values.audience === audience}
                  className={`${pillClass(values.audience === audience)} disabled:opacity-60`}
                  onClick={() => set('audience', audience, 'audience', 'departmentId', 'capacity')}
                >
                  {AUDIENCE_LABELS[audience]}
                </button>
              ))}
            </div>
            {lockAudience && <p className="mt-1.5 text-[14.5px] text-muted">Mục này do Ban Chủ nhiệm đổi.</p>}
            <FieldError messages={errors.fields.audience} />
          </fieldset>

          {askDepartment && (
            <DepartmentField
              label="Ban nào phụ trách"
              value={values.departmentId}
              required={values.audience === 'DEPARTMENT'}
              options={departments}
              error={errors.fields.departmentId}
              onChange={(id) => set('departmentId', id)}
            />
          )}

          <div className="grid gap-x-2.5 gap-y-4 sm:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <label className={labelClass}>
              {contest ? 'Tên cuộc thi' : 'Tên sự kiện'}
              <input type="text" required maxLength={200} {...field('title', 'title')} />
              <FieldError messages={errors.fields.title} />
            </label>
            <label className={labelClass}>
              Loại
              <select name="eventType" className={inputClass} value={values.eventType} onChange={(event) => set('eventType', event.target.value)}>
                {/* Buổi cũ có thể mang loại không còn trong danh sách. */}
                {[...new Set<string>([...EVENT_TYPES, values.eventType])].map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
          </div>

          {contest ? (
            <div className="grid gap-2">
              <TimeRow
                label="Sơ loại"
                head
                date={<input type="date" aria-label="Ngày sơ loại" {...field('qualifierDate', 'qualifierStartAt')} />}
                from={<input type="time" aria-label="Sơ loại từ" {...field('qualifierFrom', 'qualifierStartAt')} />}
                to={<input type="time" aria-label="Sơ loại đến" {...field('qualifierTo', 'qualifierEndAt')} />}
                errors={[...(errors.fields.qualifierStartAt ?? []), ...(errors.fields.qualifierEndAt ?? [])]}
              />
              <TimeRow
                label="Chung kết"
                date={<input type="date" aria-label="Ngày chung kết" {...field('date', 'startAt')} />}
                from={<input type="time" aria-label="Chung kết từ" {...field('from', 'startAt')} />}
                to={<input type="time" aria-label="Chung kết đến" {...field('to', 'endAt')} />}
                errors={[...(errors.fields.startAt ?? []), ...(errors.fields.endAt ?? [])]}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 items-start gap-x-2.5 gap-y-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <label className={`${labelClass} max-sm:col-span-2`}>
                Ngày
                <input type="date" required {...field('date', 'startAt')} />
                <FieldError messages={errors.fields.startAt} />
              </label>
              <label className={labelClass}>
                Từ
                <input type="time" required {...field('from', 'startAt')} />
              </label>
              <label className={labelClass}>
                Đến
                <input type="time" required {...field('to', 'endAt')} />
                <FieldError messages={errors.fields.endAt} />
              </label>
              {/* Chỉ hackathon, hoặc buổi đã lưu qua đêm, mới kéo sang ngày khác. */}
              {(values.eventType === 'Hackathon' || initial.endDate) && (
                <label className={`${labelClass} max-sm:col-span-2`}>
                  <span>
                    Ngày kết thúc <Optional>nếu khác ngày</Optional>
                  </span>
                  <input type="date" min={values.date} {...field('endDate', 'endAt')} />
                </label>
              )}
            </div>
          )}

          <div className="grid items-start gap-x-2.5 gap-y-4 sm:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            {contest ? (
              <label className={labelClass}>
                Nhận đăng ký tới
                <input
                  type="date"
                  name="registrationClosesAt"
                  className={inputClass}
                  aria-invalid={!!errors.fields.registrationClosesAt}
                  value={values.registrationClosesAt.slice(0, 10)}
                  // Nhận tới hết ngày đã chọn.
                  onChange={(event) => set('registrationClosesAt', event.target.value && `${event.target.value}T23:59`)}
                />
                <FieldError messages={errors.fields.registrationClosesAt} />
              </label>
            ) : (
              formats
            )}
            <label className={labelClass}>
              Số chỗ
              <input type="number" inputMode="numeric" min={1} placeholder={values.audience === 'PUBLIC' ? 'Không giới hạn' : 'Khỏi giữ chỗ'} {...field('capacity', 'capacity')} />
              <FieldError messages={errors.fields.capacity} />
            </label>
          </div>
          {contest && formats}

          {values.format !== 'online' && (
            <label className={labelClass}>
              Địa điểm
              <input type="text" maxLength={200} {...field('location', 'location')} />
              <FieldError messages={errors.fields.location} />
            </label>
          )}
          {values.format !== 'onsite' && (
            <label className={labelClass}>
              <span>
                Link họp <Optional>chỉ người đã giữ chỗ mới thấy</Optional>
              </span>
              <input type="url" maxLength={2000} placeholder="https://" {...field('onlineUrl', 'onlineUrl')} />
              <FieldError messages={errors.fields.onlineUrl} />
            </label>
          )}

          <label className={labelClass}>
            Giới thiệu ngắn để mọi người muốn tham gia
            <textarea rows={4} required maxLength={20000} {...field('description', 'description')} />
            <FieldError messages={errors.fields.description} />
          </label>

          <button type="button" aria-haspopup="dialog" className="flex min-h-12 w-full items-center gap-2.5 rounded-[10px] bg-soft px-3.5 py-2 text-left hover:bg-apc-blue-pale" onClick={() => setShowOptions(true)}>
            <Icon name="tune" className="text-[20px] text-apc-blue" />
            <b className="shrink-0">Thêm tùy chọn</b>
            <span className="min-w-0 flex-1 text-[14.5px] text-muted sm:truncate">
              {departmentText(departments.nameOf(values.departmentId))} phụ trách, {values.contactPoint ? `liên hệ ${values.contactPoint}` : 'chưa có người liên hệ'},{' '}
              {values.coverImageUrl ? 'đã có ảnh bìa' : 'chưa có ảnh bìa'}
            </span>
            <Icon name="expand_more" className="text-[22px]" />
          </button>
        </div>

        <div className="admin-actions items-center">
          {note && <p className={`mr-auto flex min-w-0 flex-1 basis-[220px] items-center gap-2 text-[14.5px] max-sm:basis-full ${deadline?.overdue ? 'font-bold text-apc-red-deep' : 'text-muted'}`}>{note}</p>}
          {leave}
          {list.map((action, index) => (
            <Button key={action.key} type={index === 0 ? 'submit' : 'button'} variant={action.variant} disabled={pending !== null} onClick={index === 0 ? undefined : () => void run(action)}>
              {action.icon && <Icon name={action.icon} className="text-[20px]" />}
              {pending === action.key ? 'Đang lưu…' : action.label}
            </Button>
          ))}
        </div>
      </form>

      {/* Đứng ngoài <form>: hộp này cũng là một form. */}
      {showOptions && (
        <EventOptionsDialog
          values={values}
          departments={departments}
          onClose={() => setShowOptions(false)}
          onSave={(next) => {
            setValues(next)
            errors.edited('departmentId', 'arriveAt', 'registrationClosesAt')
            setShowOptions(false)
          }}
        />
      )}
    </>
  )
}

function Formats({ value, onChange }: { value: EventFormValues['format']; onChange: (value: EventFormValues['format']) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-extrabold">Hình thức tổ chức</legend>
      <div className="flex flex-wrap gap-2">
        {FORMATS.map((format) => (
          <button key={format.value} type="button" aria-pressed={value === format.value} className={pillClass(value === format.value)} onClick={() => onChange(format.value)}>
            {format.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** Một vòng thi: ngày, từ, đến trên một hàng; hàng đầu có tên cột. */
function TimeRow({ label, head = false, date, from, to, errors }: { label: string; head?: boolean; date: ReactNode; from: ReactNode; to: ReactNode; errors: string[] }) {
  const cell = (name: string, input: ReactNode, className = '') => (
    <div className={`min-w-0 ${className}`}>
      {head && (
        <span aria-hidden className="mb-1 block font-extrabold max-sm:hidden">
          {name}
        </span>
      )}
      {input}
    </div>
  )
  return (
    <div>
      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[84px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <span className="font-extrabold max-sm:col-span-2 sm:pb-2.5">{label}</span>
        {cell('Ngày', date, 'max-sm:col-span-2')}
        {cell('Từ', from)}
        {cell('Đến', to)}
      </div>
      <FieldError messages={errors} />
    </div>
  )
}
