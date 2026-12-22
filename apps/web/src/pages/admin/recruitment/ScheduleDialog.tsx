import { type FormEvent, type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { fillTemplate } from '../../../lib/email'
import { formatTime, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import type { ApplicationListItem, InterviewItem, InterviewSetup } from '../../recruitment/types'
import { TokenTextarea } from '../message-templates/TokenTextarea'
import { givenName, shortName } from './board'
import { InvitesDialog } from './interviews/InvitesDialog'
import { inviteValues, MINUTE } from './interviews/interviewText'
import { OverlapNote } from './interviews/OverlapNote'
import { useOverlap } from './interviews/useOverlap'

const DAY = 24 * 60 * MINUTE
const DURATIONS = [15, 20, 30, 45, 60]

/** Điền sẵn theo một ca đang có, khi bấm "Hẹn vào giờ này". */
export type SchedulePreset = { startAt: string; durationMinutes: number; interviewerIds: string[] } & InterviewSetup['place']

/** Phần của đơn mà hộp hẹn cần; `updatedAt` để máy chủ biết đơn vừa có người khác sửa. */
export type MovableApplication = Pick<ApplicationListItem, 'id' | 'applicantName' | 'updatedAt' | 'desiredDepartmentId' | 'desiredDepartment' | 'replyDueAt'>

type ScheduleDialogProps = {
  roundId: string
  applications: readonly MovableApplication[]
  onDone: () => void
  onClose: () => void
  /** đơn vừa có người khác sửa: tải lại */
  onReload: () => void
  /** các bạn này mới là danh sách để chọn, chưa đánh dấu ai */
  pick?: boolean
  preset?: SchedulePreset | undefined
}

const titleOf = (chosen: readonly MovableApplication[]) => (chosen.length === 0 ? 'Hẹn phỏng vấn' : `Hẹn ${chosen.length === 1 ? chosen[0]!.applicantName : `${chosen.length} bạn`} phỏng vấn`)

/** Hẹn phỏng vấn một hoặc nhiều bạn; lưu xong thì sang hộp nhắn từng bạn. */
export function ScheduleDialog({ roundId, applications, pick = false, preset, onDone, onClose, onReload }: ScheduleDialogProps) {
  const setup = useApi<InterviewSetup>(`/admin/recruitment/${roundId}/interviewers`)
  const [saved, setSaved] = useState<InterviewItem[] | null>(null)
  const [title, setTitle] = useState(() => titleOf(pick ? [] : applications))

  if (saved) {
    return (
      <InvitesDialog
        roundId={roundId}
        interviews={saved}
        onClose={() => {
          onClose()
          onDone()
        }}
      />
    )
  }
  return (
    <AdminModal narrow title={title} onClose={onClose}>
      {setup.data ? (
        <ScheduleForm
          setup={setup.data}
          roundId={roundId}
          applications={applications}
          pick={pick}
          preset={preset}
          onTitle={setTitle}
          onSaved={setSaved}
          onReload={() => {
            onClose()
            onReload()
          }}
        />
      ) : (
        <AsyncState loading={setup.loading} error={setup.error} skeleton="record" onRetry={setup.reload} empty={false}>
          {null}
        </AsyncState>
      )}
    </AdminModal>
  )
}

type ScheduleFormProps = Pick<ScheduleDialogProps, 'roundId' | 'applications' | 'pick' | 'preset' | 'onReload'> & {
  setup: InterviewSetup
  onTitle: (title: string) => void
  onSaved: (interviews: InterviewItem[]) => void
}

function ScheduleForm({ setup, roundId, applications, pick, preset, onTitle, onSaved, onReload }: ScheduleFormProps) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const toast = useToast()
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  const [chosenIds, setChosenIds] = useState<readonly string[]>(() => (pick ? [] : applications.map(({ id }) => id)))
  const chosen = applications.filter(({ id }) => chosenIds.includes(id))

  const [first, setFirst] = useState(() => {
    const [date = '', time = ''] = preset ? toVnDatetimeInput(preset.startAt).split('T') : [toVnDatetimeInput(new Date(Date.now() + DAY)).slice(0, 10), '18:00']
    return { date, time }
  })
  const [minutes, setMinutes] = useState(preset?.durationMinutes ?? 30)
  /** giờ riêng của bạn không theo nhịp chung */
  const [ownTimes, setOwnTimes] = useState<Record<string, string>>({})
  const [place, setPlace] = useState(() => {
    const { mode, location, onlineUrl } = preset ?? setup.place
    return { mode, location: location ?? '', onlineUrl: onlineUrl ?? '' }
  })
  const [invite, setInvite] = useState(setup.invite.body)
  const [remember, setRemember] = useState(false)

  // Chỉ hiện người xem được đơn của mọi bạn đang chọn.
  const eligible = setup.items.filter((person) => person.wholeRound || chosen.every(({ desiredDepartmentId }) => desiredDepartmentId && person.departmentIds.includes(desiredDepartmentId)))
  const [wantedIds, setWantedIds] = useState<readonly string[]>(() => preset?.interviewerIds ?? (user ? [user.id] : []))
  const interviewers = eligible.filter(({ id }) => wantedIds.includes(id))

  const firstStart = first.date && first.time ? fromVnDatetimeInput(`${first.date}T${first.time}`) : null
  const startOf = (id: string) => {
    if (!firstStart || ownTimes[id] === '') return null
    if (ownTimes[id]) return fromVnDatetimeInput(`${first.date}T${ownTimes[id]}`)
    return new Date(Date.parse(firstStart) + chosenIds.indexOf(id) * minutes * MINUTE).toISOString()
  }
  const location = place.location.trim()
  // Dán link thiếu https:// thì thêm giúp.
  const link = place.onlineUrl.trim()
  const onlineUrl = link && !/^[a-z]+:/i.test(link) ? `https://${link}` : link
  const online = place.mode === 'ONLINE'
  const chosenPlace = { mode: place.mode, location: online ? null : location, onlineUrl: online ? onlineUrl : null }
  const fill = (application: MovableApplication) =>
    fillTemplate(
      invite,
      inviteValues(
        application,
        startOf(application.id),
        chosenPlace,
        interviewers.map(({ fullName }) => fullName),
      ),
    )

  const body = {
    items: chosen.map(({ id, updatedAt }) => ({ applicationId: id, updatedAt, startAt: startOf(id) })),
    durationMinutes: minutes,
    ...chosenPlace,
    interviewerIds: interviewers.map(({ id }) => id),
    inviteText: invite.trim(),
  }
  const overlap = useOverlap(JSON.stringify(body))

  function toggle(id: string) {
    const next = chosenIds.includes(id) ? chosenIds.filter((item) => item !== id) : [...chosenIds, id]
    setChosenIds(next)
    errors.edited('chosen', 'interviewerIds')
    onTitle(titleOf(applications.filter((application) => next.includes(application.id))))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (chosen.length === 0) return errors.reject({ chosen: ['Bạn chọn ít nhất một bạn để hẹn nhé.'] })
    if (!firstStart) return errors.reject({ items: ['Bạn chọn đủ ngày và giờ bắt đầu nhé.'] })
    const untimed = chosen.find(({ id }) => !startOf(id))
    if (untimed) return errors.reject({ chosen: [`Bạn chọn giờ cho ${shortName(untimed.applicantName)} giúp tụi mình nhé.`] })
    if (interviewers.length === 0) return errors.reject({ interviewerIds: ['Bạn chọn ít nhất một người phỏng vấn nhé.'] })
    // Mục chỉ có ở vài bạn: gửi đi sẽ thành chỗ trống trong tin.
    for (const application of chosen) {
      const lost = fill(application).missing.find((name) => name === 'Ban' || name === 'Hạn trả lời')
      if (lost) return errors.reject({ inviteText: [`Lời mời đang có mục {${lost}} mà ${shortName(application.applicantName)} chưa có thông tin này. Bạn bỏ mục đó giúp tụi mình nhé.`] })
    }
    errors.reset()
    setPending(true)
    try {
      const { items } = await api<{ items: InterviewItem[] }>(`/admin/recruitment/${roundId}/interviews`, { body: { ...body, allowOverlap: overlap.messages !== null } })
      if (remember && invite.trim() !== setup.invite.body) {
        try {
          await api('/admin/message-templates/APPLICATION_INTERVIEW', { method: 'PUT', body: { ...setup.invite, body: invite.trim() } })
        } catch (caught) {
          toast(`Lịch đã lưu, còn mẫu lời mời thì tụi mình chưa lưu được. ${caught instanceof ApiError ? caught.message : ''}`)
        }
      }
      onSaved(items)
    } catch (caught) {
      if (!overlap.catch(caught)) errors.fail(caught)
      setPending(false)
    }
  }

  const sample = chosen[0]
  return (
    <form {...errors.form} noValidate onSubmit={submit}>
      <div className="grid gap-4 px-1 pb-4 sm:px-2">
        {errors.message && (
          <div role="alert" className="admin-note admin-note-red mb-0 flex flex-wrap items-center gap-2">
            {errors.message}
            {errors.stale && (
              <Button type="button" variant="outline" onClick={onReload}>
                Tải lại
              </Button>
            )}
          </div>
        )}

        <div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1.3fr_1fr_1fr]">
            <label className={`${labelClass} max-sm:col-span-2`}>
              Ngày
              <input type="date" name="items" className={inputClass} value={first.date} aria-invalid={!!errors.fields.items} aria-describedby="schedule-items-error" onChange={(event) => setFirst({ ...first, date: event.target.value })} />
            </label>
            <label className={labelClass}>
              Bắt đầu
              <input type="time" name="items" className={inputClass} value={first.time} aria-invalid={!!errors.fields.items} aria-describedby="schedule-items-error" onChange={(event) => setFirst({ ...first, time: event.target.value })} />
            </label>
            <label className={labelClass}>
              Mỗi ca
              <select name="durationMinutes" className={inputClass} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
                {(DURATIONS.includes(minutes) ? DURATIONS : [...DURATIONS, minutes]).map((value) => (
                  <option key={value} value={value}>
                    {value} phút
                  </option>
                ))}
              </select>
            </label>
          </div>
          <FieldError id="schedule-items-error" messages={errors.fields.items} />
        </div>

        <div className="grid items-start gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <Group label="Hình thức gặp">
            <div className="flex gap-2">
              {(['IN_PERSON', 'ONLINE'] as const).map((mode) => (
                <button key={mode} type="button" aria-pressed={place.mode === mode} className={pillClass(place.mode === mode)} onClick={() => setPlace({ ...place, mode })}>
                  {mode === 'ONLINE' ? 'Online' : 'Gặp mặt'}
                </button>
              ))}
            </div>
          </Group>
          <Group label="Người phỏng vấn" error={errors.fields.interviewerIds}>
            <details className="group relative">
              <summary className={`${inputClass} flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden`}>
                <span className={interviewers.length === 0 ? 'text-muted' : ''}>{interviewers.length > 0 ? interviewers.map(({ fullName }) => shortName(fullName)).join(', ') : 'Chọn người phỏng vấn'}</span>
                <Icon name="expand_more" className="text-[20px] group-open:rotate-180" />
              </summary>
              <ul className="mt-1 max-h-56 overflow-y-auto rounded-lg bg-soft p-1.5">
                {eligible.map((person) => (
                  <li key={person.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-apc-blue-pale">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-apc-blue"
                        checked={wantedIds.includes(person.id)}
                        onChange={() => {
                          errors.edited('interviewerIds')
                          setWantedIds(wantedIds.includes(person.id) ? wantedIds.filter((id) => id !== person.id) : [...wantedIds, person.id])
                        }}
                      />
                      <PersonAvatar name={person.fullName} src={person.avatarUrl} size={28} />
                      {person.fullName}
                    </label>
                  </li>
                ))}
                {eligible.length < setup.items.length && <li className="px-2 py-1.5 text-[14.5px] text-muted">Danh sách này gồm những người xem được đơn của mọi bạn đang chọn.</li>}
              </ul>
            </details>
          </Group>
        </div>

        {online ? (
          <label className={labelClass}>
            Link phỏng vấn
            <span className="text-[14.5px] font-normal text-muted">Dán link Meet hoặc Teams vào đây</span>
            <input type="url" name="onlineUrl" className={inputClass} value={place.onlineUrl} maxLength={500} aria-invalid={!!errors.fields.onlineUrl} onChange={(event) => setPlace({ ...place, onlineUrl: event.target.value })} />
            <FieldError messages={errors.fields.onlineUrl} />
          </label>
        ) : (
          <label className={labelClass}>
            Địa điểm
            <span className="text-[14.5px] font-normal text-muted">Ví dụ Phòng 503</span>
            <input name="location" className={inputClass} value={place.location} maxLength={200} aria-invalid={!!errors.fields.location} onChange={(event) => setPlace({ ...place, location: event.target.value })} />
            <FieldError messages={errors.fields.location} />
          </label>
        )}

        <Group label={pick ? 'Chọn bạn để hẹn' : 'Lịch từng bạn'} error={errors.fields.chosen}>
          <ul className="grid gap-1.5">
            {applications.map((application) => (
              <Seat
                key={application.id}
                application={application}
                startAt={startOf(application.id)}
                chosen={chosenIds.includes(application.id)}
                invalid={!!errors.fields.chosen && chosen.length === 0}
                ownTime={ownTimes[application.id]}
                onToggle={pick ? () => toggle(application.id) : undefined}
                onTime={(time) => {
                  errors.edited('items', 'chosen')
                  setOwnTimes({ ...ownTimes, [application.id]: time })
                }}
              />
            ))}
          </ul>
        </Group>

        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <label htmlFor="schedule-invite" className={labelClass}>
              Lời mời (bạn có thể sửa)
            </label>
            {isBoard && (
              <Link to="/admin/message-templates" target="_blank" className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-2">
                Mở mẫu gốc
                <span className="sr-only"> (mở tab mới)</span>
              </Link>
            )}
          </div>
          <TokenTextarea id="schedule-invite" name="inviteText" value={invite} maxLength={4000} aria-invalid={!!errors.fields.inviteText} aria-describedby="schedule-invite-error" onChange={(event) => setInvite(event.target.value)} />
          <FieldError id="schedule-invite-error" messages={errors.fields.inviteText} />
          {isBoard && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-bold">
              <input type="checkbox" className="h-5 w-5 accent-apc-blue" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              Dùng mẫu lời mời này cho các lần sau
            </label>
          )}
          {sample && (
            <div className="rounded-xl bg-soft px-3.5 py-3">
              <p className="mb-1 font-extrabold text-muted">Tin {givenName(sample.applicantName)} sẽ nhận</p>
              <p className="whitespace-pre-line [overflow-wrap:anywhere]">{fill(sample).text}</p>
            </div>
          )}
        </div>

        <OverlapNote messages={overlap.messages} />
        <p className="flex items-center gap-3 rounded-xl bg-apc-gold-pale px-3.5 py-3 font-bold">
          <Icon name="info" className="text-[22px] text-[#8A5B00]" />
          Sau khi lưu, mục Phỏng vấn sẽ hiện nút Nhắn Zalo cho từng bạn. Nếu đã kết nối hộp thư, web sẽ gửi thêm email.
        </p>
      </div>
      <div className="admin-actions">
        <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        <Button type="submit" disabled={pending || errors.stale}>
          <Icon name="check" className="text-[20px]" />
          {pending ? 'Đang lưu…' : overlap.messages ? 'Vẫn lưu lịch này' : `Lưu lịch${chosen.length > 0 ? ` cho ${chosen.length === 1 ? givenName(chosen[0]!.applicantName) : `${chosen.length} bạn`}` : ''}`}
        </Button>
      </div>
    </form>
  )
}

function Group({ label, error, children }: { label: string; error?: string[] | undefined; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <p aria-hidden className={`${labelClass} mb-1`}>
        {label}
      </p>
      {children}
      <FieldError messages={error} />
    </div>
  )
}

type SeatProps = {
  application: MovableApplication
  startAt: string | null
  chosen: boolean
  /** chưa chọn bạn nào */
  invalid: boolean
  ownTime: string | undefined
  /** có thì dòng này là ô để chọn */
  onToggle: (() => void) | undefined
  onTime: (time: string) => void
}

/** Một bạn và giờ của bạn ấy; bấm Đổi giờ thì sửa ngay tại dòng. */
function Seat({ application, startAt, chosen, invalid, ownTime, onToggle, onTime }: SeatProps) {
  const [editing, setEditing] = useState(false)
  const { applicantName } = application
  const person = (
    <>
      <PersonAvatar name={applicantName} size={34} />
      <span className="min-w-0 flex-1 font-extrabold [overflow-wrap:anywhere]">{applicantName}</span>
    </>
  )
  return (
    <li className="flex min-h-[52px] flex-wrap items-center gap-x-3 rounded-[10px] bg-soft px-3 py-1">
      {onToggle ? (
        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-apc-blue" checked={chosen} aria-invalid={invalid} onChange={onToggle} />
          {person}
        </label>
      ) : (
        person
      )}
      {chosen && startAt && !editing && (
        <>
          <span className="font-display text-[18px] font-bold text-apc-blue">{formatTime(startAt)}</span>
          <button type="button" className="min-h-11 px-1 font-extrabold text-apc-blue hover:underline" onClick={() => setEditing(true)}>
            Đổi giờ<span className="sr-only"> của {applicantName}</span>
          </button>
        </>
      )}
      {chosen && editing && (
        <input type="time" autoFocus aria-label={`Giờ của ${applicantName}`} aria-invalid={ownTime === ''} className={`${inputClass} !w-32`} value={ownTime ?? (startAt ? formatTime(startAt) : '')} onChange={(event) => onTime(event.target.value)} />
      )}
    </li>
  )
}
