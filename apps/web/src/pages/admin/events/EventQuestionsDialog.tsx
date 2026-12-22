import { type KeyboardEvent, type ReactNode, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api, ApiError } from '../../../lib/api'
import { formatDate, formatWeekday } from '../../../lib/format'
import type { RecruitmentQuestion } from '../../recruitment/types'
import { QuestionOptions } from '../recruitment/QuestionOptions'
import { type EventFormValues, eventTimes, isContest } from './eventForm'
import { copyQuestions, isTick, moveQuestion, newEventQuestion, QUESTION_KINDS, questionKind, questionProblems, readyToSave } from './eventQuestions'
import { lowerFirst } from './eventText'
import { Optional } from './fields'
import type { AdminEvent, AdminEventPage, EventQuestion } from './types'

type Props = {
  values: EventFormValues
  onSave: (questions: EventQuestion[], teamSize: number | null) => void
  onClose: () => void
}

/** Soạn câu hỏi thêm lúc giữ chỗ; bên cạnh là đơn mà người đăng ký sẽ thấy. Lưu thì trả về hộp Thêm tùy chọn, chưa gửi API. */
export function EventQuestionsDialog({ values, onSave, onClose }: Props) {
  const contest = isContest(values)
  const [questions, setQuestions] = useState(values.questions)
  const [teamSize, setTeamSize] = useState(values.teamSize)
  const [editing, setEditing] = useState<string | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const [copying, setCopying] = useState(false)
  useUnsaved(JSON.stringify([questions, teamSize]) !== JSON.stringify([values.questions, values.teamSize]))
  const errors = useFormErrors()

  const { startAt } = eventTimes(values)
  const when = startAt && `${contest ? `chung kết ${lowerFirst(formatWeekday(startAt))}` : formatWeekday(startAt)}/${formatDate(startAt).slice(-4)}`

  function change(next: EventQuestion[]) {
    setQuestions(next)
    errors.edited('questions')
  }
  const update = (id: string, patch: Partial<EventQuestion>) => change(questions.map((question) => (question.id === id ? { ...question, ...patch } : question)))

  function add(question: EventQuestion) {
    change([...questions, question])
    setEditing(question.id)
  }

  function save() {
    const problems = questionProblems(questions)
    if (Object.keys(problems).length > 0) {
      setEditing(questions[Number(Object.keys(problems)[0]!.split('.')[1])]?.id ?? null)
      // Lỗi hiện theo đường dẫn từng câu, nên báo dòng chung qua `questions`.
      return errors.reject(problems)
    }
    onSave(readyToSave(questions), teamSize)
  }

  return (
    <AdminModal title="Câu hỏi thêm khi giữ chỗ" onClose={onClose}>
      <form
        {...errors.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
        // Enter trong ô câu hỏi không được đóng cả hộp.
        onKeyDown={(event) => event.key === 'Enter' && event.target instanceof HTMLInputElement && event.preventDefault()}
      >
        <div className="grid items-start gap-6 px-1 pb-4 sm:px-2 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="grid min-w-0 gap-3">
            <p className="text-muted">
              {values.title || 'Buổi chưa đặt tên'}
              {when && `, ${when}`}
            </p>
            {errors.message && (
              <p role="alert" className="admin-note admin-note-red mb-0">
                {errors.message}
              </p>
            )}

            {contest && (
              <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[#DCE9FA] px-4 py-3">
                <p className="min-w-0 flex-1 basis-[260px]">
                  <b className="block">{teamSize ? 'Theo đội' : 'Từng người đăng ký'}</b>
                  <span className="text-[14.5px] font-bold text-apc-blue-deep">
                    {teamSize ? 'Đơn có thêm mục tên đội, mỗi đội nộp theo số bạn dưới đây.' : 'Mỗi bạn sẽ nộp một đơn riêng. Khi bạn bật Theo đội, đơn sẽ có thêm mục số người và tên đội.'}
                  </span>
                </p>
                <Switch label="Theo đội" checked={teamSize !== null} onChange={(checked) => setTeamSize(checked ? 3 : null)} />
                {teamSize !== null && (
                  <label className="flex basis-full items-center gap-2.5 font-bold">
                    Mỗi đội có
                    <input type="number" min={2} max={10} className={`${inputClass} !w-20`} value={teamSize} onChange={(event) => setTeamSize(Math.min(10, Math.max(2, Number(event.target.value) || 2)))} />
                    bạn
                  </label>
                )}
              </section>
            )}

            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-extrabold">Câu hỏi thêm</h2>
              {questions.length > 1 && <span className="text-[14.5px] text-muted">Kéo để đổi thứ tự</span>}
            </div>
            <ul className="grid gap-2">
              {(contest ? ['Họ tên, MSSV, khóa, khoa', 'Email sinh viên UMT và Zalo', 'Tài khoản UMTOJ'] : ['Họ tên, email và Zalo', 'Đang học ở đâu, thêm MSSV và lớp nếu là sinh viên UMT']).map((label, index) => (
                <li key={label} className="flex min-h-12 flex-wrap items-center gap-x-3 rounded-[10px] bg-soft px-4 py-2">
                  <Icon name="lock" className="text-[20px] text-muted" />
                  <b>{label}</b>
                  {contest && index === 2 && <span className="text-[14px] text-muted sm:ml-auto">Cuộc thi cần câu này nên không xóa được</span>}
                </li>
              ))}
              {questions.map((question, index) => (
                <li
                  key={question.id}
                  onDragOver={(event) => {
                    if (!dragged) return
                    event.preventDefault()
                    if (dragged !== question.id) change(moveQuestion(questions, dragged, index))
                  }}
                  className={`rounded-[10px] ${dragged === question.id ? 'opacity-50' : ''} ${editing === question.id ? 'shadow-[inset_0_0_0_2px_#1568C9]' : 'shadow-[inset_0_0_0_1px_#D5DDE8]'}`}
                >
                  <QuestionRow
                    question={question}
                    index={index}
                    open={editing === question.id}
                    errors={errors.paths}
                    onToggle={() => setEditing(editing === question.id ? null : question.id)}
                    onDrag={(on) => setDragged(on ? question.id : null)}
                    onMove={(by) => change(moveQuestion(questions, question.id, index + by))}
                    onChange={(patch) => update(question.id, patch)}
                    onCopy={() => add(copyQuestions([question])[0]!)}
                    onRemove={() => change(questions.filter((item) => item.id !== question.id))}
                  />
                </li>
              ))}
            </ul>

            <section className="rounded-xl bg-soft p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-extrabold">Thêm câu hỏi</h3>
                <Button type="button" variant="text" aria-expanded={copying} onClick={() => setCopying(!copying)}>
                  <Icon name="content_copy" className="text-[20px]" />
                  Chép từ sự kiện khác
                </Button>
              </div>
              {copying && (
                <CopyFrom
                  onCopied={(copied) => {
                    change([...questions, ...copied])
                    setCopying(false)
                  }}
                />
              )}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {QUESTION_KINDS.map((kind) => (
                  <button key={kind.type} type="button" className="grid min-h-[64px] content-center justify-items-center gap-1 rounded-[10px] bg-paper px-1 py-2 text-center text-[14px] font-extrabold hover:bg-apc-blue-pale" onClick={() => add(newEventQuestion(kind.type))}>
                    <Icon name={kind.icon} className="text-[22px] text-apc-blue" />
                    {kind.label}
                  </button>
                ))}
              </div>
            </section>
          </div>

          <QuestionsPreview values={values} questions={questions} teamSize={contest ? teamSize : null} />
        </div>

        <div className="admin-actions">
          <ModalCloseButton>Bỏ thay đổi</ModalCloseButton>
          <Button type="submit">Lưu câu hỏi</Button>
        </div>
      </form>
    </AdminModal>
  )
}

type QuestionRowProps = {
  question: EventQuestion
  index: number
  open: boolean
  errors: Record<string, string[]>
  onToggle: () => void
  onDrag: (on: boolean) => void
  onMove: (by: -1 | 1) => void
  onChange: (patch: Partial<EventQuestion>) => void
  onCopy: () => void
  onRemove: () => void
}

function QuestionRow({ question, index, open, errors, onToggle, onDrag, onMove, onChange, onCopy, onRemove }: QuestionRowProps) {
  const kind = questionKind(question)
  const name = question.label.trim() || 'Câu chưa có nội dung'
  const labelErrors = errors[`questions.${index}.label`]
  function handleKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    onMove(event.key === 'ArrowUp' ? -1 : 1)
  }
  return (
    <>
      <div className="flex min-h-14 items-center gap-1 pr-1.5">
        {/* Không dùng <button>: có trình duyệt không cho kéo nút. */}
        <div
          role="button"
          tabIndex={0}
          draggable
          aria-label={`Đổi thứ tự câu “${name}”, dùng phím mũi tên lên xuống`}
          title="Kéo, hoặc bấm mũi tên lên xuống"
          className="grid h-11 w-9 shrink-0 cursor-grab place-items-center text-muted"
          onDragStart={() => onDrag(true)}
          onDragEnd={() => onDrag(false)}
          onKeyDown={handleKey}
        >
          <Icon name="drag_indicator" className="text-[20px]" />
        </div>
        <button type="button" aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left" onClick={onToggle}>
          <Icon name={kind.icon} className="text-[22px] text-apc-blue" />
          <span className="min-w-0 leading-snug">
            <b className="[overflow-wrap:anywhere]">{name}</b> {!question.required && <Optional />}
            <span className="block text-[14px] text-muted">{kind.label}</span>
          </span>
        </button>
        {(
          [
            ['content_copy', 'Nhân đôi', onCopy],
            ['delete', 'Xóa', onRemove],
          ] as const
        ).map(([icon, label, run]) => (
          <button key={icon} type="button" aria-label={`${label} câu “${name}”`} title={label} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink" onClick={run}>
            <Icon name={icon} className="text-[20px]" />
          </button>
        ))}
      </div>
      {open && (
        <div className="grid gap-2.5 border-t border-[#D5DDE8] px-3.5 py-3">
          <label className={labelClass}>
            Nội dung câu hỏi
            <input type="text" autoFocus maxLength={500} name={`questions.${index}.label`} className={inputClass} aria-invalid={!!labelErrors} value={question.label} onChange={(event) => onChange({ label: event.target.value })} />
            <FieldError messages={labelErrors} />
          </label>
          {question.type === 'scale' && <p className="text-[14.5px] text-muted">Mọi người chọn một số từ 1 tới 5.</p>}
          {isTick(question) && <p className="text-[14.5px] text-muted">Chỉ có một lựa chọn thì câu này là một ô tick.</p>}
          <QuestionOptions question={question as RecruitmentQuestion} index={index} errors={errors} onChange={(options) => onChange({ options })} />
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-bold">
            <input type="checkbox" className="h-5 w-5 accent-apc-blue" checked={!!question.required} onChange={(event) => onChange({ required: event.target.checked })} />
            Bắt buộc trả lời
          </label>
        </div>
      )}
    </>
  )
}

/** Chọn một buổi cũ rồi chép các câu hỏi của buổi đó vào cuối danh sách. */
function CopyFrom({ onCopied }: { onCopied: (questions: EventQuestion[]) => void }) {
  const events = useApi<AdminEventPage>('/admin/events?pageSize=50')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)

  async function pick(id: string) {
    if (!id) return
    setPending(true)
    setNote('')
    try {
      const { questions, title } = await api<AdminEvent>(`/admin/events/${id}`)
      if (questions.length > 0) onCopied(copyQuestions(questions))
      else setNote(`“${title}” không có câu hỏi thêm nào.`)
    } catch (caught) {
      setNote(caught instanceof ApiError ? caught.message : 'Tụi mình chưa chép được, bạn thử lại nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mb-3">
      <label className={labelClass}>
        Chép từ buổi nào
        <select className={inputClass} value="" disabled={pending || events.loading} onChange={(event) => void pick(event.target.value)}>
          <option value="">{events.loading || pending ? 'Đang tải…' : 'Chọn một buổi'}</option>
          {events.data?.items.map((event) => (
            <option key={event.id} value={event.id}>
              {event.title}, {formatDate(event.startAt)}
            </option>
          ))}
        </select>
      </label>
      <p role="status" className="mt-1.5 text-[14.5px] font-bold text-apc-red-deep">
        {note || (events.error && events.error.message)}
      </p>
    </div>
  )
}

/** Đơn đăng ký như người giữ chỗ sẽ thấy, chỉ để nhìn. */
function QuestionsPreview({ values, questions, teamSize }: { values: EventFormValues; questions: EventQuestion[]; teamSize: number | null }) {
  const [wide, setWide] = useState(false)
  const contest = isContest(values)
  const { startAt } = eventTimes(values)
  const action = contest ? 'Đăng ký thi' : 'Giữ chỗ'
  const kept = contest ? 'tên, MSSV, lớp, Zalo, email, tài khoản UMTOJ' : 'tên, email, Zalo, nơi đang học'
  return (
    <aside aria-label="Người đăng ký sẽ thấy" className="min-w-0 lg:sticky lg:top-0">
      <h2 className="font-display text-[22px] font-bold leading-tight">Xem thử trên {wide ? 'máy tính' : 'điện thoại'}</h2>
      <p className="mb-3 text-muted">Tự cập nhật theo phần bạn soạn</p>
      <div inert className={`mx-auto grid gap-3 rounded-[26px] border-[7px] border-ink bg-paper p-4 ${wide ? 'sm:grid-cols-2' : 'max-w-[346px]'}`}>
        <div className="col-span-full">
          <p className="font-code text-[14px] font-bold text-apc-blue">{`// ${(values.title || 'tên sự kiện').toLowerCase()}`}</p>
          <p className="font-display text-[23px] font-bold leading-tight">{action}</p>
          {startAt && (
            <p className="text-[14.5px] text-muted">
              {contest ? `Chung kết ${lowerFirst(formatWeekday(startAt))}` : formatWeekday(startAt)}/{formatDate(startAt).slice(-4)}
            </p>
          )}
        </div>
        <Mock label="Họ và tên" />
        {contest ? (
          <>
            <Mock label="MSSV" />
            <Mock label="Khóa" />
            <Mock label="Khoa" />
            <Mock label="Email sinh viên UMT" />
            <Mock label="Zalo" />
            <Mock label="Tài khoản UMTOJ" optional hint="Để trống nếu bạn chưa có" />
          </>
        ) : (
          <>
            <Mock label="Email" />
            <Mock label="Zalo" optional />
            <Mock label="Bạn đang học ở đâu" />
          </>
        )}
        {teamSize !== null && <Mock label={`Tên đội, ${teamSize} bạn`} />}
        {questions.map((question) => (
          <PreviewQuestion key={question.id} question={question} />
        ))}
        <div className="col-span-full rounded-[10px] bg-soft p-3.5 text-[14.5px]">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {[
              ['Giữ', kept],
              ['Để', 'giữ chỗ và liên lạc'],
              ['Xóa', 'sau 12 tháng, hoặc khi bạn yêu cầu xóa'],
            ].map(([term, detail]) => (
              <div key={term} className="contents">
                <dt className="font-extrabold">{term}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-end justify-between gap-2">
            <MockTick label="Mình đồng ý" />
            <span className="font-bold text-apc-blue underline">Đọc đầy đủ</span>
          </div>
        </div>
        <span className="col-span-full grid min-h-12 place-items-center rounded-xl bg-apc-red font-extrabold text-paper shadow-[0_4px_0_#9A2A16]">{action}</span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 max-lg:hidden">
        <span className="text-muted">Chỉ xem thử</span>
        <Button type="button" variant="outline" onClick={() => setWide(!wide)}>
          <Icon name={wide ? 'smartphone' : 'desktop_windows'} className="text-[20px]" />
          {wide ? 'Đổi sang bản điện thoại' : 'Đổi sang bản máy tính'}
        </Button>
      </div>
    </aside>
  )
}

function Mock({ label, optional = false, hint = '', tall = false }: { label: ReactNode; optional?: boolean; hint?: string; tall?: boolean }) {
  return (
    <div className="min-w-0 text-[14.5px]">
      <p className="mb-1 font-extrabold [overflow-wrap:anywhere]">
        {label} {optional && <Optional />}
      </p>
      <span className={`block rounded-[10px] px-3 py-2.5 text-muted shadow-[inset_0_0_0_2px_#081F3D] ${tall ? 'min-h-20' : 'min-h-11'}`}>{hint}</span>
    </div>
  )
}

const MockTick = ({ label, round = false }: { label: string; round?: boolean }) => (
  <p className="mt-2 flex items-start gap-2.5">
    <span aria-hidden className={`mt-0.5 h-[18px] w-[18px] shrink-0 shadow-[inset_0_0_0_1.5px_#4B5B73] ${round ? 'rounded-full' : 'rounded-[3px]'}`} />
    <span className="font-bold [overflow-wrap:anywhere]">{label}</span>
  </p>
)

function PreviewQuestion({ question }: { question: EventQuestion }) {
  const label = question.label.trim() || 'Câu hỏi của bạn'
  if (isTick(question)) return <MockTick label={label} />
  if (question.type === 'short_text' || question.type === 'long_text' || question.type === 'link')
    return <Mock label={label} optional={!question.required} tall={question.type === 'long_text'} hint={question.type === 'link' ? 'https://' : ''} />
  return (
    <div className="min-w-0 text-[14.5px]">
      <p className="font-extrabold [overflow-wrap:anywhere]">
        {label} {!question.required && <Optional />}
      </p>
      {question.type === 'scale' ? (
        <p className="mt-1.5 flex gap-1.5">
          {[1, 2, 3, 4, 5].map((point) => (
            <span key={point} className="grid h-9 flex-1 place-items-center rounded-lg font-bold shadow-[inset_0_0_0_1.5px_#4B5B73]">
              {point}
            </span>
          ))}
        </p>
      ) : (
        question.options?.map((option, index) => <MockTick key={option.id} label={option.label.trim() || `Lựa chọn ${index + 1}`} round={question.type === 'single_choice'} />)
      )}
    </div>
  )
}
