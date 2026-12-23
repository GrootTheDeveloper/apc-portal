import { type FormEvent, useMemo, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { SearchField } from '../../../components/SearchField'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api, ApiError } from '../../../lib/api'
import { formatTime } from '../../../lib/format'
import { ATTENDANCE_LABELS } from './attendanceState'
import { departmentText } from './eventText'
import { Optional } from './fields'
import type { AddedPerson, AttendanceStatus } from './types'

/** `present`: đang điểm danh, thêm là ghi có mặt. `seat`: chỉ giữ chỗ. `correct`: buổi đã chốt, cần lý do. */
type Mode = 'present' | 'seat' | 'correct'
type FoundPerson = { key: string; userId: string | null; fullName: string; department: string | null; avatarUrl: string | null; listed: boolean; attendanceStatus: AttendanceStatus | null }

const addPerson = (eventId: string, body: Record<string, unknown>) => api<AddedPerson>(`/admin/events/${eventId}/registrations`, { body })

type ResultsProps = {
  eventId: string
  q: string
  mode: Mode
  disabled?: boolean
  onAdded: (result: AddedPerson) => void
  /** thêm người ngoài với tên đang gõ */
  onNew: () => void
  /** chọn một thành viên khi còn phải hỏi thêm lý do */
  onPick?: (person: FoundPerson) => void
}

/** Kết quả tìm trong CLB và trong danh sách của buổi; không thấy ai thì mời thêm đúng tên vừa gõ. */
export function PeopleResults({ eventId, q, mode, disabled = false, onAdded, onNew, onPick }: ResultsProps) {
  const options = useMemo(() => ({ method: 'POST' as const, body: { q } }), [q])
  const { data, loading, error } = useApi<{ items: FoundPerson[] }>(`/admin/events/${eventId}/people/search`, options)
  const [pending, setPending] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const people = data?.items ?? []
  /** Đã giữ chỗ mà chưa ghi có mặt thì bấm được: máy này chưa kịp thấy bạn ấy, hoặc buổi khỏi giữ chỗ đã chốt. */
  const canAdd = ({ listed, userId, attendanceStatus }: FoundPerson) => !listed || (mode !== 'seat' && userId !== null && attendanceStatus !== 'PRESENT')

  async function add(person: FoundPerson) {
    if (onPick) return onPick(person)
    setPending(person.key)
    setFailure(null)
    try {
      onAdded(await addPerson(eventId, { userId: person.userId, markPresent: mode === 'present' }))
    } catch (caught) {
      setFailure(caught instanceof ApiError ? caught.message : 'Tụi mình chưa thêm được, bạn thử lại nhé.')
    } finally {
      setPending(null)
    }
  }

  if (loading) return <p className="py-2 text-muted">Đang tìm trong CLB…</p>
  return (
    <div className="grid gap-2.5">
      {people.length > 0 ? (
        <ul className="grid gap-1">
          {people.map((person) => (
            <li key={person.key} className="flex items-center gap-2.5 py-1">
              <PersonAvatar name={person.fullName} src={person.avatarUrl} size={38} />
              <p className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
                <b className="block">{person.fullName}</b>
                <span className="text-[14.5px] text-muted">{person.userId ? (person.department ? departmentText(person.department) : 'Thành viên') : 'Khách'}</span>
              </p>
              {!canAdd(person) ? (
                <span className="admin-badge">{mode === 'seat' ? 'Đã giữ chỗ' : ATTENDANCE_LABELS[person.attendanceStatus ?? 'NOT_MARKED']}</span>
              ) : (
                <Button type="button" variant="blue" disabled={disabled || pending !== null} onClick={() => void add(person)}>
                  {pending === person.key ? 'Đang thêm…' : mode === 'present' ? 'Ghi có mặt' : 'Thêm'}
                  <span className="sr-only"> {person.fullName}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="flex items-center gap-2.5 font-bold text-muted">
          <Icon name="search_off" className="text-[24px]" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{error ? error.message : mode === 'present' ? `Không tìm thấy “${q}”` : `Không tìm thấy “${q}” trong CLB hay danh sách giữ chỗ.`}</span>
        </p>
      )}
      {failure && (
        <p role="alert" className="font-bold text-apc-red-deep">
          {failure}
        </p>
      )}
      <Button type="button" variant={people.length > 0 ? 'outline' : 'blue'} className={`!whitespace-normal ${mode === 'present' ? 'md:w-full' : 'justify-self-start'} max-md:justify-self-start`} disabled={disabled} onClick={onNew}>
        <Icon name="person_add" className="text-[20px]" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {people.length > 0 ? 'Thêm người khác tên ' : 'Thêm '}
          {q}
        </span>
      </Button>
    </div>
  )
}

type AddPersonProps = {
  eventId: string
  mode: Mode
  /** đã có tên thì vào thẳng bước điền thông tin */
  name?: string
  onClose: () => void
  onAdded: (result: AddedPerson) => void
}

/** Thêm bạn chưa giữ chỗ: tìm trước, không thấy thì điền tên và MSSV (EVT-14). */
export function AddPersonDialog({ eventId, mode, name, onClose, onAdded }: AddPersonProps) {
  const [q, setQ] = useState('')
  const [target, setTarget] = useState<{ name: string; person?: FoundPerson } | null>(name === undefined ? null : { name })

  if (target)
    return (
      <AdminModal key="form" sheet title={`Thêm ${target.name}`} onClose={onClose}>
        <PersonForm eventId={eventId} mode={mode} {...target} onBack={name === undefined ? () => setTarget(null) : undefined} onAdded={onAdded} />
      </AdminModal>
    )
  return (
    <AdminModal key="search" sheet title={mode === 'correct' ? 'Thêm người có đến' : 'Thêm bạn chưa giữ chỗ'} onClose={onClose}>
      <div className="grid gap-3 px-1 pb-4 sm:px-2 [&_.search-field]:max-w-none">
        <SearchField label="Tên hoặc MSSV" value={q} onSearch={setQ} />
        {q ? (
          <div className="rounded-[14px] border border-[#D5DDE8] p-3.5">
            <PeopleResults
              eventId={eventId}
              q={q}
              mode={mode}
              onAdded={onAdded}
              onNew={() => setTarget({ name: q })}
              {...(mode === 'correct' ? { onPick: (person: FoundPerson) => setTarget({ name: person.fullName, person }) } : {})}
            />
          </div>
        ) : (
          <p className="text-muted">Bạn gõ tên trước nhé. Nếu bạn ấy đã ở trong CLB, tên sẽ hiện ra để bạn bấm thêm ngay.</p>
        )}
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </AdminModal>
  )
}

function PersonForm({ eventId, mode, name, person, onBack, onAdded }: { eventId: string; mode: Mode; name: string; person?: FoundPerson; onBack: (() => void) | undefined; onAdded: (result: AddedPerson) => void }) {
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  // Gõ toàn số thì đó là MSSV, không phải tên.
  const typedId = /^\d{4,20}$/.test(name)
  const [form, setForm] = useState({ fullName: typedId ? '' : name, studentId: typedId ? name : '', consent: false, reason: '' })
  const label = mode === 'seat' ? 'Thêm vào danh sách' : 'Thêm và ghi có mặt'

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!person && !form.fullName.trim()) return errors.reject({ fullName: ['Bạn điền họ tên giúp tụi mình nhé.'] })
    if (!person && !form.consent) return errors.reject({ consent: ['Bạn hỏi bạn ấy trước, rồi đánh dấu ô này giúp tụi mình nhé.'] })
    if (mode === 'correct' && !form.reason.trim()) return errors.reject({ reason: ['Bạn điền lý do giúp tụi mình nhé.'] })
    errors.reset()
    setPending(true)
    try {
      const who = person ? { userId: person.userId } : { fullName: form.fullName, studentId: form.studentId, consent: form.consent }
      onAdded(await addPerson(eventId, { ...who, markPresent: mode !== 'seat', ...(mode === 'correct' ? { reason: form.reason } : {}) }))
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <form {...errors.form} noValidate onSubmit={submit}>
      <div className="grid gap-4 px-1 pb-4 sm:px-2">
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red mb-0">
            {errors.message}
          </p>
        )}
        {!person && (
          <>
            <label className={labelClass}>
              Họ tên
              <input name="fullName" maxLength={100} autoComplete="off" className={inputClass} aria-invalid={!!errors.fields.fullName} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
              <FieldError messages={errors.fields.fullName} />
            </label>
            <label className={labelClass}>
              <span>
                MSSV <Optional />
              </span>
              <span className="text-[14.5px] font-normal text-muted">Khách trường khác có thể để trống</span>
              <input name="studentId" maxLength={20} autoComplete="off" className={inputClass} aria-invalid={!!errors.fields.studentId} value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value })} />
              <FieldError messages={errors.fields.studentId} />
            </label>
            <div>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                <input name="consent" type="checkbox" className="h-[22px] w-[22px] shrink-0 accent-apc-blue" aria-invalid={!!errors.fields.consent} checked={form.consent} onChange={(event) => setForm({ ...form, consent: event.target.checked })} />
                Bạn ấy đồng ý cho CLB ghi tên
              </label>
              <FieldError messages={errors.fields.consent} />
            </div>
          </>
        )}
        {mode === 'correct' && (
          <label className={labelClass}>
            Lý do thêm
            <input name="reason" maxLength={500} autoComplete="off" placeholder="Ví dụ: tới trễ, quên quét mã" className={inputClass} aria-invalid={!!errors.fields.reason} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
            <FieldError messages={errors.fields.reason} />
          </label>
        )}
        <p className="flex items-center gap-3 rounded-xl bg-[#DCE9FA] px-3.5 py-3 font-bold">
          <Icon name="check_circle" className="text-[23px] text-apc-blue" />
          {mode === 'present'
            ? `Ngay khi bạn thêm, bạn ấy sẽ được ghi Có mặt lúc ${formatTime(new Date())}.`
            : mode === 'seat'
              ? 'Bạn ấy sẽ được thêm vào danh sách giữ chỗ. Khi bạn ấy tới, bạn ghi có mặt ở tab Điểm danh nhé.'
              : 'Bạn ấy sẽ được ghi Có mặt, và lý do được lưu vào nhật ký.'}
        </p>
      </div>
      <div className="admin-actions max-sm:flex-col-reverse">
        {onBack ? (
          <Button type="button" variant="outline" disabled={pending} onClick={onBack}>
            Quay lại
          </Button>
        ) : (
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        )}
        <Button type="submit" disabled={pending}>
          <Icon name="check" className="text-[20px]" />
          {pending ? 'Đang thêm…' : label}
        </Button>
      </div>
    </form>
  )
}
