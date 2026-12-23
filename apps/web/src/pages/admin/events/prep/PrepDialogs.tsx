import { type FormEvent, type ReactNode, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { type ButtonVariant, pillClass } from '../../../../components/buttonClass'
import { CopyMessage } from '../../../../components/CopyMessage'
import { FieldError } from '../../../../components/FieldError'
import { FileUpload } from '../../../../components/FileUpload'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { MoneyInput } from '../../../../components/MoneyInput'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { api } from '../../../../lib/api'
import { fromVnDatetimeInput, toVnDatetimeInput } from '../../../../lib/format'
import { moneyInput, parseMoney } from '../../../../lib/money'
import { shortName } from '../../plan/plan'
import { Optional } from '../fields'
import type { EventPaperKind, EventPaperStatus } from '../types'
import { AUTO_NOTES, dueInput, type Organizer, type Paper, paperNoteLabel, PAPERS, PHASES, type Prep, type PrepTask, remindText, type TaskPhase } from './prep'

type DialogProps = { id: string; onClose: () => void; onDone: (message: string) => void }
type FormErrors = ReturnType<typeof useFormErrors>

type DialogFormProps = {
  errors: FormErrors
  /** kiểm trước khi gửi: trả lỗi theo tên ô, không có lỗi thì undefined */
  check?: () => Record<string, string[]> | undefined
  save: () => Promise<void>
  label: ReactNode
  variant?: ButtonVariant
  disabled?: boolean
  /** nút đứng riêng bên trái, vd "Bỏ việc này" */
  extra?: ReactNode
  children: ReactNode
}

/** Khung chung của các hộp: lỗi chung ở đầu, hàng nút ở đáy, bấm hai lần chỉ gửi một. */
function DialogForm({ errors, check, save, label, variant = 'primary', disabled = false, extra, children }: DialogFormProps) {
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || disabled) return
    const problems = check?.()
    if (problems) return errors.reject(problems)
    errors.reset()
    setPending(true)
    try {
      await save()
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }
  return (
    <form {...errors.form} noValidate onSubmit={submit}>
      <div className="grid gap-3.5 px-1 pb-4 sm:px-2">
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red mb-0">
            {errors.message}
          </p>
        )}
        {children}
      </div>
      <div className="admin-actions">
        {extra && <div className="mr-auto max-sm:w-full">{extra}</div>}
        <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        <Button type="submit" variant={variant} disabled={pending || disabled}>
          {pending ? 'Đang lưu…' : label}
        </Button>
      </div>
    </form>
  )
}

type People = { people: { id: string; fullName: string; department: { name: string } | null }[] }

/** Ô chọn một người trong CLB. `current` là người đang giữ, vẫn hiện tên dù bạn ấy đã rời CLB. */
function PersonSelect({ id, name, label, empty, current, exclude = [], value, onChange, errors }: { id: string; name: string; label: ReactNode; empty: string; current?: { id: string; fullName: string } | null | undefined; exclude?: string[]; value: string; onChange: (value: string) => void; errors: FormErrors }) {
  const { data, loading, error, reload } = useApi<People>(`/admin/events/${id}/prep/people`)
  const people = (data?.people ?? []).filter((person) => !exclude.includes(person.id))
  const gone = data && current && !people.some((person) => person.id === current.id) ? current : null
  return (
    <AsyncState loading={false} error={error} empty={false} onRetry={reload}>
      <label className={labelClass}>
        {label}
        <select name={name} className={inputClass} value={loading ? '' : value} aria-busy={loading} aria-invalid={!!errors.fields[name]} onChange={(event) => onChange(event.target.value)}>
          <option value="">{loading ? 'Đang tải…' : empty}</option>
          {gone && <option value={gone.id}>{gone.fullName}</option>}
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.fullName}
              {person.department && `, ${person.department.name}`}
            </option>
          ))}
        </select>
        <FieldError messages={errors.fields[name]} />
      </label>
    </AsyncState>
  )
}

function Pills<T extends string>({ label, items, value, onChange }: { label: string; items: readonly { key: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <button key={item.key} type="button" aria-pressed={value === item.key} className={pillClass(value === item.key)} onClick={() => onChange(item.key)}>
          {item.label}
        </button>
      ))}
    </div>
  )
}

export function TaskDialog({ id, prep, task, onClose, onDone, onArchive }: DialogProps & { prep: Prep; task?: PrepTask | undefined; onArchive: (task: PrepTask) => void }) {
  const errors = useFormErrors()
  const [title, setTitle] = useState(task?.title ?? '')
  const [phase, setPhase] = useState<TaskPhase>(task?.phase ?? 'BEFORE')
  const [assigneeId, setAssigneeId] = useState(task?.assignee?.id ?? '')
  const [due, setDue] = useState(() => dueInput(task?.dueAt ?? null))

  async function save() {
    const body = { title, phase, assigneeId: assigneeId || null, dueAt: due.date ? fromVnDatetimeInput(`${due.date}T${due.time || '23:59'}`) : null }
    await api(`/admin/events/${id}/tasks${task ? `/${task.id}` : ''}`, { method: task ? 'PATCH' : 'POST', body })
    onDone(task ? 'Đã lưu việc này' : `Đã thêm “${title.trim()}”`)
  }

  return (
    <AdminModal small title={task ? 'Sửa việc' : 'Thêm việc'} onClose={onClose}>
      <DialogForm
        errors={errors}
        save={save}
        label={task ? 'Lưu' : 'Thêm việc'}
        extra={
          task && (
            <Button type="button" variant="text" className="!text-apc-red-deep" onClick={() => onArchive(task)}>
              Bỏ việc này
            </Button>
          )
        }
      >
        <label className={labelClass}>
          Tên việc
          <input name="title" maxLength={200} className={inputClass} placeholder="Ví dụ: Mượn loa của Khoa" value={title} aria-invalid={!!errors.fields.title} onChange={(event) => setTitle(event.target.value)} />
          <FieldError messages={errors.fields.title} />
        </label>
        {task?.auto && <p className="-mt-2 text-[14.5px] text-muted">{AUTO_NOTES[task.auto]}.</p>}
        <Pills
          label="Làm lúc nào"
          items={PHASES}
          value={phase}
          onChange={(next) => {
            setPhase(next)
            // Việc trong buổi thường là ngay ngày diễn ra.
            if (next === 'DURING' && !due.date) setDue({ ...due, date: toVnDatetimeInput(prep.startAt).slice(0, 10) })
          }}
        />
        <PersonSelect
          id={id}
          name="assigneeId"
          label={
            <span>
              Ai phụ trách <Optional />
            </span>
          }
          empty="Chưa có ai nhận"
          current={task?.assignee}
          value={assigneeId}
          onChange={setAssigneeId}
          errors={errors}
        />
        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>
            <span>
              Hạn <Optional />
            </span>
            <input name="dueAt" type="date" className={inputClass} value={due.date} aria-invalid={!!errors.fields.dueAt} onChange={(event) => setDue({ ...due, date: event.target.value })} />
            <FieldError messages={errors.fields.dueAt} />
          </label>
          <label className={labelClass}>
            <span>
              Giờ <Optional />
            </span>
            <input type="time" className={inputClass} value={due.time} disabled={!due.date} onChange={(event) => setDue({ ...due, time: event.target.value })} />
          </label>
        </div>
      </DialogForm>
    </AdminModal>
  )
}

export function TemplateDialog({ id, prep, onClose, onDone }: DialogProps & { prep: Prep }) {
  const errors = useFormErrors()
  const [key, setKey] = useState(prep.defaultTemplate)
  /** việc bỏ tick; mặc định chép mọi việc buổi này chưa có */
  const [skipped, setSkipped] = useState<string[]>([])
  const template = prep.templates.find((item) => item.key === key)!
  const picked = template.tasks.filter((task) => !task.taken && !skipped.includes(task.key))

  async function save() {
    const { created } = await api<{ created: number }>(`/admin/events/${id}/tasks/from-template`, { body: { template: key, keys: picked.map((task) => task.key) } })
    onDone(`Đã chép ${created} việc`)
  }

  return (
    <AdminModal small title="Chép việc từ mẫu" onClose={onClose}>
      <DialogForm
        errors={errors}
        save={save}
        variant="blue"
        disabled={picked.length === 0}
        label={
          <>
            <Icon name="content_copy" className="text-[20px]" />
            Chép {picked.length} việc
          </>
        }
      >
        <Pills
          label="Chọn mẫu"
          items={prep.templates}
          value={key}
          onChange={(next) => {
            setKey(next)
            setSkipped([])
          }}
        />
        <ul className="grid gap-x-4 sm:grid-cols-2">
          {template.tasks.map((task) => (
            <li key={task.key}>
              <label className={`flex min-h-11 items-center gap-2.5 font-bold leading-snug ${task.taken ? 'text-muted' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-apc-blue"
                  checked={!task.taken && !skipped.includes(task.key)}
                  disabled={task.taken}
                  onChange={(event) => setSkipped(event.target.checked ? skipped.filter((item) => item !== task.key) : [...skipped, task.key])}
                />
                <span>
                  {task.title}
                  {task.taken && <span className="block text-[14px] font-normal">Buổi này đã có</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {template.advice && (
          <p className="whitespace-pre-line rounded-[11px] bg-apc-gold-pale px-[13px] py-2.5 [overflow-wrap:anywhere]">
            <b className="block">Lời dặn từ {template.advice.title}</b>
            {template.advice.handoverNote}
          </p>
        )}
        {picked.length === 0 && <p className="text-[15px] text-muted">Bạn chọn ít nhất một việc để chép nhé.</p>}
      </DialogForm>
    </AdminModal>
  )
}

/** Nhắc người đang giữ một việc trễ: tin soạn sẵn, có số Zalo thì mở luôn khung chat. */
export function RemindDialog({ task, eventTitle, onClose }: { task: PrepTask; eventTitle: string; onClose: () => void }) {
  const text = remindText(task, eventTitle)
  return (
    <AdminModal small title={`Nhắc ${shortName(task.assignee!.fullName)}`} onClose={onClose}>
      <div className="px-1 pb-4 sm:px-2">
        <CopyMessage to="person" text={text} />
        {!task.assignee!.phone && <p className="mt-2.5 text-[15px] text-muted">Bạn ấy chưa cho xem số Zalo, nên bạn chép tin rồi nhắn trong nhóm giúp tụi mình nhé.</p>}
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
        <ZaloButton phone={task.assignee!.phone} text={text} />
      </div>
    </AdminModal>
  )
}

const NO_PERSON = { userId: ['Bạn chọn một người giúp tụi mình nhé.'] }

export function OrganizerDialog({ id, prep, organizer, onClose, onDone, onRemove }: DialogProps & { prep: Prep; organizer?: Organizer | undefined; onRemove: (organizer: Organizer) => void }) {
  const errors = useFormErrors()
  const [userId, setUserId] = useState(organizer?.id ?? '')
  const [label, setLabel] = useState(organizer?.label ?? '')

  async function save() {
    await api(`/admin/events/${id}/organizers/${userId}`, { method: 'PUT', body: { isLead: false, label } })
    onDone(organizer ? 'Đã đổi phần việc' : 'Đã thêm vào ban tổ chức')
  }

  return (
    <AdminModal small title={organizer ? organizer.fullName : 'Thêm người vào ban tổ chức'} onClose={onClose}>
      <DialogForm
        errors={errors}
        check={() => (userId ? undefined : NO_PERSON)}
        save={save}
        label={organizer ? 'Lưu' : 'Thêm người'}
        extra={
          organizer && (
            <Button type="button" variant="text" className="!text-apc-red-deep" onClick={() => onRemove(organizer)}>
              Bỏ khỏi ban tổ chức
            </Button>
          )
        }
      >
        {!organizer && <PersonSelect id={id} name="userId" label="Ai" empty="Chọn một người" exclude={prep.organizers.map((person) => person.id)} value={userId} onChange={setUserId} errors={errors} />}
        <label className={labelClass}>
          Phụ trách phần nào
          <input name="label" list="organizer-labels" maxLength={60} className={inputClass} placeholder="Ví dụ: Chụp ảnh" value={label} aria-invalid={!!errors.fields.label} onChange={(event) => setLabel(event.target.value)} />
          <datalist id="organizer-labels">
            {['Đứng lớp', 'Hỗ trợ lớp', 'Chụp ảnh', 'Điểm danh', 'Dẫn chương trình', 'Hậu cần'].map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          <FieldError messages={errors.fields.label} />
        </label>
        <p className="text-[14.5px] text-muted">Danh sách này giúp mọi người biết ai lo việc gì, bạn ấy không có thêm quyền quản trị.</p>
      </DialogForm>
    </AdminModal>
  )
}

export function LeadDialog({ id, prep, onClose, onDone }: DialogProps & { prep: Prep }) {
  const errors = useFormErrors()
  const lead = prep.organizers.find((person) => person.isLead)
  const [userId, setUserId] = useState(lead?.id ?? '')
  return (
    <AdminModal small title={lead ? 'Đổi trưởng ban tổ chức' : 'Chọn trưởng ban tổ chức'} onClose={onClose}>
      <DialogForm
        errors={errors}
        check={() => (userId ? undefined : NO_PERSON)}
        save={async () => {
          await api(`/admin/events/${id}/organizers/${userId}`, { method: 'PUT', body: { isLead: true } })
          onDone('Đã đổi trưởng ban tổ chức')
        }}
        label="Lưu"
      >
        <PersonSelect id={id} name="userId" label="Trưởng ban tổ chức" empty="Chọn một người" current={lead} value={userId} onChange={setUserId} errors={errors} />
        {lead && <p className="text-[14.5px] text-muted">{shortName(lead.fullName)} vẫn ở lại ban tổ chức sau khi đổi.</p>}
      </DialogForm>
    </AdminModal>
  )
}

export function BudgetDialog({ id, prep, onClose, onDone }: DialogProps & { prep: Prep }) {
  const errors = useFormErrors()
  const [budget, setBudget] = useState(prep.budget === null ? '' : moneyInput(String(prep.budget)))
  return (
    <AdminModal small title="Dự trù chi" onClose={onClose}>
      <DialogForm
        errors={errors}
        save={async () => {
          await api(`/admin/events/${id}/wrap-up`, { method: 'PATCH', body: { budget: parseMoney(budget), knownBudget: prep.budget } })
          onDone('Đã lưu dự trù')
        }}
        label="Lưu"
      >
        <label className={labelClass}>
          Buổi này dự kiến chi bao nhiêu
          <MoneyInput name="budget" value={budget} onChange={setBudget} placeholder="Ví dụ: 2.600.000" aria-invalid={!!errors.fields.budget} />
          <FieldError messages={errors.fields.budget} />
        </label>
        <p className="text-[14.5px] text-muted">Khi quyết toán, Ban Chủ nhiệm sẽ so số này với chi thực tế. Nếu chưa có con số thì bạn cứ để trống nhé.</p>
      </DialogForm>
    </AdminModal>
  )
}

const PAPER_STATUS: { key: EventPaperStatus; label: string }[] = [
  { key: 'SUBMITTED', label: 'Đã nộp' },
  { key: 'RETURNED', label: 'Trả lại' },
  { key: 'APPROVED', label: 'Đã duyệt' },
]
const today = () => toVnDatetimeInput(new Date()).slice(0, 10)

export function PaperDialog({ id, kind, paper, onClose, onDone }: DialogProps & { kind: EventPaperKind; paper: Paper | undefined }) {
  const errors = useFormErrors()
  const { name } = PAPERS.find((item) => item.kind === kind)!
  const [status, setStatus] = useState<EventPaperStatus>(paper?.status ?? 'SUBMITTED')
  const [date, setDate] = useState(paper ? toVnDatetimeInput(paper.statusDate).slice(0, 10) : today())
  const [place, setPlace] = useState(paper?.place ?? '')
  const [note, setNote] = useState(paper?.note ?? '')
  const [file, setFile] = useState<{ id: string; name: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const noteLabel = paperNoteLabel(kind, status)

  function changeStatus(next: EventPaperStatus) {
    setStatus(next)
    // Ghi chú và ngày thuộc về tình trạng: đổi sang tình trạng khác thì bắt đầu lại từ hôm nay.
    setNote(next === paper?.status ? (paper.note ?? '') : '')
    setDate(next === paper?.status ? toVnDatetimeInput(paper.statusDate).slice(0, 10) : today())
  }

  return (
    <AdminModal small title={name} onClose={onClose}>
      <DialogForm
        errors={errors}
        save={async () => {
          await api(`/admin/events/${id}/papers/${kind}`, { method: 'PUT', body: { status, date, place, note: noteLabel ? note : null, ...(file && { storedFileId: file.id }) } })
          onDone(`Đã lưu ${name.toLowerCase()}`)
        }}
        variant="blue"
        disabled={uploading}
        label={
          <>
            <Icon name="check" className="text-[20px]" />
            Lưu
          </>
        }
      >
        <p className="flex items-center gap-2 rounded-[10px] bg-apc-blue-pale px-[11px] py-2 text-[15px] font-bold">
          <Icon name="upload_file" className="text-[21px] text-apc-blue" />
          Khi bạn đính tệp, trạng thái giấy tờ sẽ tự chuyển sang Đã nộp và ghi nhận ngày hôm nay.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <FileUpload
            compact
            purpose="DOCUMENT"
            onBusy={setUploading}
            label={file || paper?.fileName ? 'Đổi tệp' : 'Chọn tệp'}
            onUploaded={(fileId, uploaded) => {
              setFile({ id: fileId, name: uploaded.name })
              setStatus('SUBMITTED')
              setNote('')
              setDate(today())
              errors.edited('storedFileId')
            }}
          />
          <span className="min-w-0 flex-1 text-[15px] [overflow-wrap:anywhere]">
            {file ? (
              <b>{file.name}</b>
            ) : paper?.fileName ? (
              <a href={`/api/admin/events/${id}/papers/${kind}/file`} className="font-bold text-apc-blue underline">
                {paper.fileName}
              </a>
            ) : (
              <span className="text-muted">Chưa có tệp</span>
            )}
          </span>
        </div>
        <FieldError messages={errors.fields.storedFileId} />
        <Pills label="Tình trạng" items={PAPER_STATUS} value={status} onChange={changeStatus} />
        <label className={labelClass}>
          Ngày
          <input name="date" type="date" max={today()} className={inputClass} value={date} aria-invalid={!!errors.fields.date} onChange={(event) => setDate(event.target.value)} />
          <FieldError messages={errors.fields.date} />
        </label>
        <label className={labelClass}>
          Nơi nộp
          <input name="place" maxLength={200} className={inputClass} placeholder="Ví dụ: Văn phòng Khoa" value={place} aria-invalid={!!errors.fields.place} onChange={(event) => setPlace(event.target.value)} />
          <FieldError messages={errors.fields.place} />
        </label>
        {noteLabel && (
          <label className={labelClass}>
            {noteLabel}
            <input name="note" maxLength={500} className={inputClass} value={note} aria-invalid={!!errors.fields.note} onChange={(event) => setNote(event.target.value)} />
            <FieldError messages={errors.fields.note} />
          </label>
        )}
      </DialogForm>
    </AdminModal>
  )
}
