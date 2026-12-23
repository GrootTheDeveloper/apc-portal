import { type FormEvent, type ReactNode, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { SortHandle } from '../../../components/SortHandle'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { applyPath, shortDate } from '../../../layouts/siteData'
import { api, ApiError, type Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { formatWeekday, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import { moveItem } from '../../../lib/moveItem'
import { copyText } from '../../../lib/zalo'
import type { AdminRecruitmentRound, AdminRoundRow } from '../../recruitment/types'
import { fullDepartmentName, type RoundStep } from './questions'
import { useQuestionsDraft } from './useQuestionsDraft'
import { WaitingList } from './WaitingList'

type Go = (round: string | null, step?: RoundStep) => void

/**
 * Hộp mở, sửa, đóng, mở lại đợt tuyển. Đặt một lần trong trang Tuyển, rồi mở bằng link `?edit=new` hoặc `?edit=<id>`.
 * `onChanged`: đợt vừa đổi, trang tải lại dữ liệu.
 */
export function RoundDialog({ onChanged }: { onChanged: () => void }) {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const id = params.get('edit')
  const step = params.get('step') as RoundStep
  const { data: round, loading, refreshing, error, reload } = useApi<AdminRecruitmentRound>(id && id !== 'new' && hasRole(user, 'BOARD') ? `/admin/recruitment/${id}` : null)
  if (!id || !hasRole(user, 'BOARD')) return null

  const go: Go = (nextId, nextStep = null) => {
    const next = new URLSearchParams(params)
    next.delete('edit')
    next.delete('step')
    if (nextId) next.set('edit', nextId)
    if (nextStep) next.set('step', nextStep)
    // Vừa mở xong thì trang phía sau xem luôn đợt đó.
    if (nextId && nextStep === 'opened') next.set('roundId', nextId)
    setParams(next, { replace: true })
  }
  const changed = () => {
    onChanged()
    reload()
  }
  const draft = id === 'new' || round?.status === 'DRAFT'
  const opened = step === 'opened' && round?.status === 'OPEN'
  const waiting = step === 'waiting' && !!round && round.status !== 'DRAFT'
  const title = opened ? 'Đợt tuyển đã mở' : waiting ? 'Nhắn các bạn đang chờ' : draft || !round ? 'Mở đợt tuyển mới' : `Sửa ${round.title.charAt(0).toLowerCase()}${round.title.slice(1)}`

  return (
    <AdminModal narrow title={title} onClose={() => go(null)}>
      {id === 'new' ? (
        <RoundForm go={go} onChanged={onChanged} />
      ) : (
        // Mỗi bước dựng từ `round`: vừa lưu xong thì chờ bản mới về rồi mới hiện, nếu không chữ sửa trong lúc chờ bị mất.
        <AsyncState loading={loading || refreshing} error={error} empty={false} onRetry={reload}>
          {round &&
            (opened ? (
              <Opened round={round} onWaiting={() => go(round.id, 'waiting')} />
            ) : waiting ? (
              <WaitingList round={round} />
            ) : round.status === 'DRAFT' && step === 'questions' ? (
              <QuestionStep key={round.updatedAt} round={round} go={go} onChanged={changed} />
            ) : (
              <RoundForm key={round.updatedAt} round={round} go={go} onChanged={changed} />
            ))}
        </AsyncState>
      )}
    </AdminModal>
  )
}

/** Điện thoại: hàng nút của hộp nằm sát đáy màn dù nội dung ngắn. */
const phoneFrame = 'max-sm:flex max-sm:min-h-full max-sm:flex-col max-sm:[&>.admin-actions]:mt-auto max-sm:[&>.btn]:self-start'

function Steps({ now }: { now: 1 | 2 }) {
  return (
    <div className="mb-3.5 flex items-center gap-2.5">
      <span className="h-[7px] flex-1 rounded-full bg-apc-blue" />
      <span className={`h-[7px] flex-1 rounded-full ${now === 2 ? 'bg-apc-blue' : 'bg-[#dde4ee]'}`} />
      <b className="whitespace-nowrap text-[15px]">
        <span className="sr-only">Bước </span>
        {now === 1 ? '1. Mốc và chỉ tiêu' : '2. Câu hỏi'}
      </b>
    </div>
  )
}

const DAY = 86_400_000
/** Ngày Việt Nam dạng "2026-12-31" cho ô chọn ngày. */
const dayOf = (value: string | Date | null) => toVnDatetimeInput(value).slice(0, 10)
const inDays = (days: number) => dayOf(new Date(Date.now() + days * DAY))

const DATES = ['opensAt', 'closesAt', 'interviewFrom', 'interviewTo', 'resultsBy', 'firstMeetingAt', 'replyDueAt'] as const
type DateField = (typeof DATES)[number]
/** Mốc bắt đầu tính từ 0 giờ, mốc hạn tính tới hết ngày. */
const STARTS: readonly DateField[] = ['opensAt', 'interviewFrom']
/** Giờ hẹn hay dùng của CLB, gợi ý cho buổi đầu tiên. */
const EVENING = '19:00'

type Values = { title: string; targetCount: string; departmentIds: string[]; allowUndecided: boolean; interviewMode: AdminRecruitmentRound['interviewMode']; firstMeetingTime: string } & Record<DateField, string>

const valuesOf = (round: AdminRecruitmentRound): Values => ({
  title: round.title,
  targetCount: round.targetCount ? String(round.targetCount) : '',
  departmentIds: round.departments.map((department) => department.id),
  allowUndecided: round.allowUndecided,
  interviewMode: round.interviewMode,
  firstMeetingTime: toVnDatetimeInput(round.firstMeetingAt).slice(11) || EVENING,
  ...(Object.fromEntries(DATES.map((field) => [field, dayOf(round[field])])) as Record<DateField, string>),
})

/** Gợi ý sẵn cho đợt mới: nhận đơn hai tuần, các mốc sau nối tiếp. */
const suggested = (): Omit<Values, 'departmentIds'> => ({
  title: `Đợt tuyển ${yearLabel(schoolYearOf(new Date()))}`,
  targetCount: '10',
  allowUndecided: true,
  interviewMode: null,
  opensAt: inDays(0),
  closesAt: inDays(16),
  interviewFrom: inDays(2),
  interviewTo: inDays(17),
  resultsBy: inDays(18),
  replyDueAt: inDays(20),
  firstMeetingAt: inDays(24),
  firstMeetingTime: EVENING,
})

const MODES = [
  { value: 'IN_PERSON', label: 'Gặp mặt' },
  { value: 'ONLINE', label: 'Online' },
  { value: null, label: 'Tùy từng bạn' },
] as const

type Department = { id: string; name: string }

function RoundForm({ round, go, onChanged }: { round?: AdminRecruitmentRound; go: Go; onChanged: () => void }) {
  const about = useApi<{ departments: Department[] }>('/public/about')
  const drafts = useApi<Page<AdminRoundRow>>(round ? null : '/admin/recruitment?status=DRAFT&pageSize=1')
  const pending = drafts.data?.items[0]
  // Ban đã ngừng hoạt động nhưng đợt này vẫn mở tuyển thì còn trong danh sách.
  const departments = [...(about.data?.departments ?? []), ...(round?.departments ?? []).filter((own) => !about.data?.departments.some((department) => department.id === own.id))]
  return (
    <AsyncState loading={about.loading} error={about.error} empty={false} onRetry={about.reload}>
      {about.data && (
        <>
          {pending && (
            <p className="admin-note flex flex-wrap items-center gap-x-3 gap-y-1">
              Bạn đang có bản nháp “{pending.title}” chưa mở.
              <button type="button" className="min-h-11 font-extrabold underline underline-offset-4" onClick={() => go(pending.id)}>
                Soạn tiếp bản đó
              </button>
            </p>
          )}
          <RoundFields round={round} departments={departments} go={go} onChanged={onChanged} />
        </>
      )}
    </AsyncState>
  )
}

function RoundFields({ round, departments, go, onChanged }: { round: AdminRecruitmentRound | undefined; departments: Department[]; go: Go; onChanged: () => void }) {
  const toast = useToast()
  const errors = useFormErrors()
  const [start] = useState<Values>(() => (round ? valuesOf(round) : { ...suggested(), departmentIds: departments.map((department) => department.id) }))
  const [values, setValues] = useState(start)
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState<'close' | 'archive' | null>(null)
  const dirty = JSON.stringify(values) !== JSON.stringify(start)
  useUnsaved(dirty && !saving)

  const editing = !!round && round.status !== 'DRAFT'
  const closed = round?.status === 'CLOSED'
  const archived = round?.status === 'ARCHIVED'
  const started = editing && (closed || new Date(round.opensAt) <= new Date())
  const reopening = closed && values.closesAt !== start.closesAt
  /** đợt đã đóng mà không mở lại thì tên, ban, ngày bắt đầu đứng yên */
  const fixed = closed && !reopening

  const set = (patch: Partial<Values>) => {
    setValues((current) => ({ ...current, ...patch }))
    errors.edited(...Object.keys(patch))
  }
  const toggleDepartment = (id: string) => set({ departmentIds: values.departmentIds.includes(id) ? values.departmentIds.filter((item) => item !== id) : [...values.departmentIds, id] })

  function body() {
    const dates = Object.fromEntries(
      DATES.map((field) => {
        const meeting = field === 'firstMeetingAt'
        // Không đổi gì thì gửi lại đúng giờ đang lưu.
        if (round && values[field] === start[field] && (!meeting || values.firstMeetingTime === start.firstMeetingTime)) return [field, round[field]]
        const time = meeting ? values.firstMeetingTime || EVENING : STARTS.includes(field) ? '00:00' : '23:59'
        return [field, values[field] ? fromVnDatetimeInput(`${values[field]}T${time}`) : null]
      }),
    )
    return {
      title: values.title,
      targetCount: values.targetCount ? Number(values.targetCount) : null,
      departmentIds: values.departmentIds,
      allowUndecided: values.allowUndecided,
      interviewMode: values.interviewMode,
      ...dates,
      ...(round && { updatedAt: round.updatedAt }),
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      if (!round) {
        const created = await api<{ id: string }>('/admin/recruitment', { body: body() })
        go(created.id, 'questions')
        onChanged()
        return
      }
      if (dirty) {
        await api(`/admin/recruitment/${round.id}`, { method: 'PATCH', body: body() })
        onChanged()
      }
      if (!editing) return go(round.id, 'questions')
      go(null)
      if (reopening) toast(`Đợt tuyển đã mở lại, nhận đơn tới ${shortDate(fromVnDatetimeInput(`${values.closesAt}T12:00`))}`)
      else if (dirty) toast('Đã lưu đợt tuyển')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
    } finally {
      setSaving(false)
    }
  }

  const day = (field: DateField, label: string, weekday = false, disabled = false) => (
    <DayBox name={field} label={label} value={values[field]} weekday={weekday} disabled={disabled} invalid={!!errors.fields[field]} onChange={(value) => set({ [field]: value })} />
  )
  const milestones = [
    { label: 'Nhận đơn từ', content: day('opensAt', 'Nhận đơn từ', false, started) },
    { label: 'Nhận đơn tới', content: day('closesAt', 'Nhận đơn tới') },
    {
      label: 'Phỏng vấn',
      content: (
        <>
          {day('interviewFrom', 'Phỏng vấn từ')}
          <span className="shrink-0">tới</span>
          {day('interviewTo', 'Phỏng vấn tới')}
        </>
      ),
    },
    { label: 'Kết quả chậm nhất', content: day('resultsBy', 'Kết quả chậm nhất') },
    { label: 'Buổi đầu tiên', content: day('firstMeetingAt', 'Buổi đầu tiên', true) },
  ]
  const dateProblems = DATES.filter((field) => field !== 'replyDueAt').flatMap((field) => errors.fields[field] ?? [])

  return (
    <>
      <form {...errors.form} noValidate onSubmit={submit}>
        {!editing && <Steps now={1} />}
        {closed && <p className="admin-note admin-note-gold">Đợt này đã đóng nhận đơn. Nếu muốn mở lại, bạn chọn một ngày sắp tới ở mốc Nhận đơn tới nhé.</p>}
        {archived && <p className="admin-note admin-note-gold">Đợt này đã lưu trữ nên bạn chỉ có thể xem lại.</p>}
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red">
            {errors.message}{' '}
            {errors.stale && round && (
              <button type="button" className="underline" onClick={onChanged}>
                Tải lại
              </button>
            )}
          </p>
        )}
        <fieldset disabled={archived || saving} className="grid min-w-0 gap-3.5 pb-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_170px]">
            <label className={labelClass}>
              Tên đợt
              <WithIcon icon="badge">
                <input name="title" value={values.title} disabled={fixed} maxLength={200} aria-invalid={!!errors.fields.title} className={`${inputClass} !pl-10`} onChange={(event) => set({ title: event.target.value })} />
              </WithIcon>
              <FieldError messages={errors.fields.title} />
            </label>
            <label className={labelClass}>
              Dự kiến nhận
              <WithIcon icon="group" suffix="bạn">
                <input
                  name="targetCount"
                  inputMode="numeric"
                  value={values.targetCount}
                  aria-invalid={!!errors.fields.targetCount}
                  className={`${inputClass} !pl-10 !pr-12`}
                  onChange={(event) => set({ targetCount: event.target.value.replace(/\D/g, '').slice(0, 3) })}
                />
              </WithIcon>
              <FieldError messages={errors.fields.targetCount} />
            </label>
          </div>

          <div role="group" aria-labelledby="round-departments">
            <p id="round-departments" className="mb-1.5 font-extrabold">
              Các ban mở tuyển
            </p>
            <div className="flex flex-wrap gap-[7px]">
              {departments.map((department) => (
                <CheckPill key={department.id} on={values.departmentIds.includes(department.id)} disabled={fixed} invalid={!!errors.fields.departmentIds} onClick={() => toggleDepartment(department.id)}>
                  {department.name.replace(/^Ban /, '')}
                </CheckPill>
              ))}
              <CheckPill on={values.allowUndecided} disabled={fixed} onClick={() => set({ allowUndecided: !values.allowUndecided })}>
                Cho phép chọn Chưa rõ
              </CheckPill>
            </div>
            <FieldError messages={errors.fields.departmentIds} />
          </div>

          <div role="group" aria-labelledby="round-milestones" className="rounded-[14px] bg-soft px-3 pb-3.5 pt-3">
            <p id="round-milestones" className="mb-1.5 font-extrabold">
              Năm mốc thời gian
            </p>
            <ol className="grid gap-2 sm:grid-cols-[.8fr_.8fr_1.5fr_1fr_1.1fr]">
              {milestones.map(({ label, content }, index) => (
                <li key={label} className="flex items-center gap-2.5 sm:flex-col sm:gap-1">
                  <span aria-hidden className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-apc-blue font-display text-[18px] font-bold text-paper">
                    {index + 1}
                  </span>
                  <span aria-hidden className="flex-1 text-[14px] font-extrabold leading-snug text-muted sm:grid sm:min-h-[2lh] sm:place-items-center sm:text-center">
                    {label}
                  </span>
                  <span className="flex min-h-11 items-center justify-center gap-1 rounded-[9px] bg-paper text-[15px] font-extrabold max-sm:w-[164px] sm:w-full">{content}</span>
                </li>
              ))}
            </ol>
            <FieldError messages={dateProblems} />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-[150px_150px_1fr]">
            <div>
              <p aria-hidden className="mb-1 font-extrabold">
                Trả lời trước
              </p>
              <div className="flex min-h-11 items-center gap-1 rounded-[9px] pl-3 font-bold [&>span:last-child]:justify-items-start shadow-[inset_0_0_0_1.5px_var(--edge)]">
                <Icon name="event_available" className="text-[19px] text-apc-blue" />
                {day('replyDueAt', 'Trả lời trước')}
              </div>
              <FieldError messages={errors.fields.replyDueAt} />
            </div>
            <label className="font-extrabold">
              <span className="mb-1 block">Buổi đầu lúc</span>
              <span className="flex min-h-11 items-center rounded-[9px] px-3 shadow-[inset_0_0_0_1.5px_var(--edge)] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-apc-blue">
                <input type="time" name="firstMeetingTime" value={values.firstMeetingTime} disabled={!values.firstMeetingAt} className="min-w-0 flex-1 bg-transparent font-bold outline-none disabled:text-muted" onChange={(event) => set({ firstMeetingTime: event.target.value })} />
              </span>
            </label>
            <div role="group" aria-labelledby="round-mode">
              <p id="round-mode" className="mb-1 font-extrabold">
                Hình thức phỏng vấn
              </p>
              <div className="flex flex-wrap gap-[7px]">
                {MODES.map((mode) => (
                  <button key={mode.label} type="button" aria-pressed={values.interviewMode === mode.value} className={pillClass(values.interviewMode === mode.value)} onClick={() => set({ interviewMode: mode.value })}>
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </fieldset>

        <div className="admin-actions">
          {round?.status === 'OPEN' && started && (
            <Button type="button" variant="danger" className="max-sm:!basis-full sm:mr-auto" disabled={saving} onClick={() => setAsking('close')}>
              <Icon name="block" className="text-[20px]" />
              Đóng nhận đơn sớm
            </Button>
          )}
          {closed && (
            <Button type="button" variant="outline" className="max-sm:!basis-full sm:mr-auto" disabled={saving} onClick={() => setAsking('archive')}>
              <Icon name="archive" className="text-[20px]" />
              Lưu trữ đợt này
            </Button>
          )}
          <ModalCloseButton disabled={saving}>{archived ? 'Đóng' : 'Quay lại'}</ModalCloseButton>
          {!archived && (
            <Button type="submit" disabled={saving}>
              {saving ? (
                'Đang lưu…'
              ) : !editing ? (
                <>
                  Tiếp: câu hỏi
                  <Icon name="arrow_forward" className="text-[20px]" />
                </>
              ) : (
                <>
                  <Icon name={reopening ? 'public' : 'check'} className="text-[20px]" />
                  {reopening ? 'Lưu và mở lại đợt' : 'Lưu'}
                </>
              )}
            </Button>
          )}
        </div>
      </form>

      {round && asking && (
        <ConfirmDialog
          open
          danger={asking === 'close'}
          title={asking === 'archive' ? 'Lưu trữ đợt này?' : 'Đóng nhận đơn sớm?'}
          description={
            (asking === 'archive'
              ? `Đợt này sẽ rời trang Gia nhập và không mở lại được nữa. ${round._count.applications} đơn đã nhận vẫn được giữ nguyên.`
              : `Link nộp đơn sẽ đóng ngay${round.waitingCount ? ` nên ${round.waitingCount} bạn đang chờ sẽ không nộp được nữa` : ''}. ${round._count.applications} đơn đã nhận vẫn được giữ nguyên. Nếu muốn mở lại sau, bạn có thể sửa hạn nộp đơn.`) + (dirty ? ' Những chỗ bạn vừa sửa mà chưa lưu sẽ không được giữ lại.' : '')
          }
          confirmLabel={asking === 'archive' ? 'Lưu trữ' : 'Đóng nhận đơn'}
          reason="none"
          onConfirm={async () => {
            // Form coi như đã xong, để đóng hộp không bị hỏi về chỗ chưa lưu.
            setSaving(true)
            await api(`/admin/recruitment/${round.id}/status`, { body: { status: asking === 'archive' ? 'ARCHIVED' : 'CLOSED' } }).catch((error: unknown) => {
              setSaving(false)
              throw error
            })
            onChanged()
            go(null)
            toast(asking === 'archive' ? 'Đã lưu trữ đợt tuyển' : 'Đợt tuyển đã đóng nhận đơn')
          }}
          onClose={() => setAsking(null)}
          onReload={onChanged}
        />
      )}
    </>
  )
}

function WithIcon({ icon, suffix, children }: { icon: string; suffix?: string; children: ReactNode }) {
  return (
    <span className="relative block">
      <Icon name={icon} className="pointer-events-none absolute left-3 top-3 z-[1] text-[19px] text-apc-blue" />
      {children}
      {suffix && <span className="pointer-events-none absolute right-3 top-[11px] text-[15.5px] font-bold text-muted">{suffix}</span>}
    </span>
  )
}

function CheckPill({ on, disabled = false, invalid = false, onClick, children }: { on: boolean; disabled?: boolean; invalid?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} aria-invalid={invalid} disabled={disabled} className={`${pillClass(on)} disabled:opacity-60`} onClick={onClick}>
      {on && <Icon name="check" className="text-[19px]" />}
      {children}
    </button>
  )
}

type DayBoxProps = { name: string; label: string; value: string; weekday: boolean; disabled: boolean; invalid: boolean; onChange: (value: string) => void }

/** Ô chọn ngày hiện gọn "31/12": ô ngày của trình duyệt nằm trong suốt bên trên, nên gõ phím và lịch vẫn dùng như thường. */
function DayBox({ name, label, value, weekday, disabled, invalid, onChange }: DayBoxProps) {
  const at = value ? fromVnDatetimeInput(`${value}T12:00`) : null
  return (
    <span className={`relative grid min-h-11 min-w-0 flex-1 place-items-center rounded-[9px] px-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-apc-blue ${invalid ? 'shadow-[inset_0_0_0_2px_#C23B22]' : ''} ${disabled ? 'text-muted' : ''}`}>
      <span aria-hidden className={`whitespace-nowrap ${at ? '' : 'text-[14px] text-muted'}`}>
        {at ? (weekday ? formatWeekday(at) : shortDate(at)) : 'Chọn ngày'}
      </span>
      <input
        type="date"
        name={name}
        aria-label={label}
        aria-invalid={invalid}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onClick={(event) => event.currentTarget.showPicker?.()}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
    </span>
  )
}

function QuestionStep({ round, go, onChanged }: { round: AdminRecruitmentRound; go: Go; onChanged: () => void }) {
  const navigate = useNavigate()
  const { questions, setQuestions, save } = useQuestionsDraft(round)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const shown = questions.filter((question) => !question.hidden)
  const own = shown.filter((question) => question.departmentId).length
  const interviewCount = round.interviewQuestions.filter((question) => !question.hidden).length
  const departmentName = (id: string) => fullDepartmentName(round.departments.find((department) => department.id === id)?.name ?? 'không mở tuyển')

  /** Lưu nốt thứ tự vừa đổi rồi mới làm việc tiếp theo. */
  async function run(action: () => Promise<unknown> | void) {
    setWorking(true)
    setProblem(null)
    try {
      if (save.dirty) await save.flush()
      await action()
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className={phoneFrame}>
      <Steps now={2} />
      {problem && (
        <p role="alert" className="admin-note admin-note-red">
          {problem}
        </p>
      )}
      <p className="mb-3 flex items-center gap-3 rounded-[10px] bg-apc-blue-pale px-3.5 py-2.5 font-semibold">
        <Icon name="content_copy" className="text-[20px] text-apc-blue" />
        {round.previousRound ? 'Tụi mình đã chép sẵn câu hỏi từ đợt trước, bạn cứ xem lại và sửa nếu cần.' : 'Tụi mình đã soạn sẵn vài câu hỏi, bạn cứ xem lại và sửa nếu cần.'}
      </p>
      <h2 className="font-extrabold">{shown.length === 0 ? 'Đơn chưa có câu hỏi thêm' : `Đơn: ${shown.length - own} câu chung${own ? `, ${own} câu riêng theo ban` : ''}`}</h2>
      <ol className="mt-1">
        {shown.map((question, index) => (
          <li key={question.id} className="flex min-h-[42px] items-center gap-1 border-t border-[var(--line)] data-[dragging]:bg-apc-blue-pale">
            <SortHandle label={`Dời câu ${index + 1}`} onMove={(by) => setQuestions((items) => moveItem(items, question.id, by))} />
            <span className="min-w-0 flex-1 py-1.5 font-bold [overflow-wrap:anywhere]">{question.label || <i className="text-muted">Câu chưa có nội dung</i>}</span>
            <span className="admin-badge">{question.departmentId ? departmentName(question.departmentId) : 'Mọi người'}</span>
          </li>
        ))}
      </ol>
      <p className="mb-2 mt-3 text-muted">{interviewCount > 0 ? `Phần phỏng vấn gồm ${interviewCount} câu hỏi để bạn ghi chú ngắn cho từng câu.` : 'Phần phỏng vấn chưa có câu hỏi nào.'}</p>
      <Button type="button" variant="outline" disabled={working} onClick={() => run(() => navigate(`/admin/recruitment/${round.id}/questions`))}>
        <Icon name="edit" className="text-[20px]" />
        Sửa câu hỏi
      </Button>
      <p className="mb-4 mt-2 text-[14.5px] text-muted">Nút này mở trang Sửa câu hỏi. Các mốc bạn vừa nhập vẫn được giữ, sửa xong sẽ có nút quay lại hộp này.</p>
      <div className="admin-actions">
        <Button
          type="button"
          variant="outline"
          disabled={working}
          onClick={() =>
            run(() => {
              go(round.id)
              onChanged()
            })
          }
        >
          Quay lại
        </Button>
        <Button
          type="button"
          disabled={working}
          onClick={() =>
            run(async () => {
              await api(`/admin/recruitment/${round.id}/status`, { body: { status: 'OPEN' } })
              go(round.id, 'opened')
              onChanged()
            })
          }
        >
          <Icon name="public" className="text-[20px]" />
          {working ? 'Đang mở…' : 'Mở nhận đơn'}
        </Button>
      </div>
    </div>
  )
}

function Opened({ round, onWaiting }: { round: AdminRecruitmentRound; onWaiting: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const link = window.location.origin + applyPath(round)
  const since = new Date(round.opensAt) > new Date() ? `Từ ${shortDate(round.opensAt)}` : 'Từ lúc này'
  return (
    <div className={phoneFrame}>
      <p className="mb-3 font-bold">
        {since}, ai có đường link này đều có thể nộp đơn tới {shortDate(round.closesAt)}.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[10px] bg-soft py-2 pl-3.5 pr-2">
        <Icon name="link" className="text-[20px] text-apc-blue" />
        <span className="min-w-0 flex-1 basis-[200px] select-all font-code text-[15px] font-bold [overflow-wrap:anywhere]">{link.replace(/^https?:\/\//, '')}</span>
        <Button type="button" variant="blue" onClick={async () => setCopied(await copyText(link))}>
          <Icon name={copied ? 'check' : 'content_copy'} className="text-[20px]" />
          {copied ? 'Đã chép link' : 'Chép link'}
        </Button>
      </div>
      <p role="status" className={copied === false ? 'mb-3 font-bold' : 'sr-only'}>
        {copied === false && 'Trình duyệt chưa cho tụi mình chép tự động, bạn bôi đen đường link rồi chép tay giúp nhé.'}
        {copied && 'Đã chép link'}
      </p>
      {!!round.waitingCount && (
        <div className="mb-3 flex items-center gap-x-3.5 gap-y-2 rounded-[10px] border border-[var(--line)] px-3.5 py-2.5 max-sm:flex-wrap">
          <Icon name="hourglass_top" className="text-[26px] text-apc-gold-deep" />
          <p className="min-w-0 flex-1">
            <b>{round.waitingCount} bạn đang chờ đợt này</b>
            <span className="block text-[14.5px] text-muted">Các bạn ấy đã để lại số Zalo từ trước.</span>
          </p>
          <Button type="button" variant="blue" className="max-sm:w-full" onClick={onWaiting}>
            <Icon name="chat" className="text-[20px]" />
            Nhắn {round.waitingCount} bạn đang chờ
          </Button>
        </div>
      )}
      <div className="admin-actions">
        <ModalCloseButton>Đã xong</ModalCloseButton>
      </div>
    </div>
  )
}
