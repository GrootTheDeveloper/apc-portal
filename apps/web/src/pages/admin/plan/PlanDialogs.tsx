import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { formatDate, fromVnDatetimeInput } from '../../../lib/format'
import { EVENT_TYPES } from '../../events/types'
import { monthLabel, type Plan, planMonths, type PlanProgram } from './plan'

type DialogProps = { onClose: () => void; onDone: (message: string) => void }
export type FormErrors = ReturnType<typeof useFormErrors>

/** Dòng báo chung của form; dữ liệu vừa bị người khác đổi thì kèm nút tải lại. */
export function FormMessage({ errors, onReload }: { errors: FormErrors; onReload?: () => void }) {
  if (!errors.message) return null
  return (
    <div role="alert" className="admin-note admin-note-red">
      <p>{errors.message}</p>
      {errors.stale && onReload && (
        <Button type="button" variant="outline" className="mt-2" onClick={onReload}>
          Tải lại
        </Button>
      )}
    </div>
  )
}

type Options = {
  people: { id: string; fullName: string; department: { name: string } | null }[]
  events: { id: string; title: string; startAt: string }[]
  projects: { id: string; title: string }[]
  rounds: { id: string; title: string }[]
}

const LINK_KEYS = { event: 'eventId', project: 'projectId', round: 'recruitmentRoundId' } as const

/** Thứ đang gắn với việc, dạng "event:<id>" của ô chọn. */
const linkOf = (program: PlanProgram | undefined) =>
  program?.event ? `event:${program.event.id}` : program?.project ? `project:${program.project.id}` : program?.round ? `round:${program.round.id}` : ''

export type ProgramDialogMode = 'create' | 'edit' | 'owner' | 'month'
const TITLES: Record<ProgramDialogMode, string> = { create: 'Thêm việc', edit: 'Sửa việc', owner: 'Đổi người phụ trách', month: 'Dời tháng' }

/** Thêm, sửa một việc; đổi người và dời tháng là cùng form nhưng chỉ có một ô. */
export function ProgramDialog({ mode, year, program, onClose, onDone, onReload }: DialogProps & { mode: ProgramDialogMode; year: number; program?: PlanProgram; onReload: () => void }) {
  const options = useApi<Options>(mode === 'month' ? null : `/admin/years/${year}/programs/options`)
  const [marker, setMarker] = useState(program?.kind === 'MARKER')
  const [saving, setSaving] = useState(false)
  const errors = useFormErrors()
  const full = mode === 'create' || mode === 'edit'
  const link = linkOf(program)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    const body: Record<string, unknown> = {}
    if (full) {
      body.title = form.get('title')
      body.description = form.get('description') || null
    }
    if (form.has('month')) body.month = form.get('month')
    if (form.has('ownerId')) body.ownerId = form.get('ownerId') || null
    if (form.has('link') && form.get('link') !== link) {
      const [kind, id] = String(form.get('link')).split(':')
      for (const [key, field] of Object.entries(LINK_KEYS)) body[field] = key === kind ? id : null
    }
    setSaving(true)
    errors.reset()
    try {
      if (program) await api(`/admin/year-programs/${program.id}`, { method: 'PATCH', body: { ...body, updatedAt: program.updatedAt } })
      else await api(`/admin/years/${year}/programs`, { body: { ...body, kind: marker ? 'MARKER' : 'PROGRAM' } })
      onDone(program ? `Đã lưu “${full ? body.title : program.title}”` : `Đã thêm “${body.title}”`)
    } catch (caught) {
      errors.fail(caught)
      setSaving(false)
    }
  }

  const { people = [], events = [], projects = [], rounds = [] } = options.data ?? {}
  // Người đã rời CLB vẫn phải hiện đúng tên khi mở lại việc cũ.
  const owner = program?.owner
  const missingOwner = owner && !people.some(({ id }) => id === owner.id) ? owner : null
  // Dự án đã cất cũng vậy: ô chọn không có dòng này thì lưu là mất phần gắn.
  const missingProject = program?.project && !projects.some(({ id }) => id === program.project!.id) ? program.project : null

  return (
    <AdminModal narrow title={full ? TITLES[mode] : `${TITLES[mode]}: ${program?.title}`} onClose={onClose}>
      <AsyncState loading={options.loading} error={options.error} empty={false} onRetry={options.reload}>
        <form {...errors.form} noValidate onSubmit={handleSubmit}>
          <div className="grid gap-4 pb-3">
            <FormMessage errors={errors} onReload={onReload} />
            {mode === 'create' && (
              <fieldset className="flex flex-wrap gap-x-5 gap-y-1">
                <legend className="sr-only">Loại</legend>
                {[
                  { value: false, label: 'Việc của CLB' },
                  { value: true, label: 'Mốc nghỉ hoặc thi' },
                ].map((option) => (
                  <label key={option.label} className="flex min-h-11 items-center gap-2 font-bold">
                    <input type="radio" name="marker" checked={marker === option.value} onChange={() => setMarker(option.value)} className="h-5 w-5 accent-apc-blue" />
                    {option.label}
                  </label>
                ))}
              </fieldset>
            )}
            {full && (
              <label className={labelClass}>
                Tên
                <input name="title" className={inputClass} maxLength={160} defaultValue={program?.title} placeholder={marker ? 'Ví dụ: Nghỉ Tết' : 'Ví dụ: Hội xuân'} aria-invalid={!!errors.fields.title} />
                <FieldError messages={errors.fields.title} />
              </label>
            )}
            {full && !marker && (
              <label className={labelClass}>
                Mô tả ngắn (nếu có)
                <textarea name="description" className={inputClass} rows={2} maxLength={500} defaultValue={program?.description ?? ''} aria-invalid={!!errors.fields.description} />
                <FieldError messages={errors.fields.description} />
              </label>
            )}
            {mode !== 'owner' && (
              <label className={labelClass}>
                Tháng
                <select name="month" className={inputClass} defaultValue={program?.month ?? defaultMonth(year)} aria-invalid={!!errors.fields.month}>
                  {planMonths(year).map((month) => (
                    <option key={month} value={month}>
                      {monthLabel(month)}
                    </option>
                  ))}
                </select>
                <FieldError messages={errors.fields.month} />
              </label>
            )}
            {mode !== 'month' && !marker && (
              <label className={labelClass}>
                Người phụ trách
                <select name="ownerId" className={inputClass} defaultValue={owner?.id ?? ''} aria-invalid={!!errors.fields.ownerId}>
                  <option value="">Chưa chọn</option>
                  {missingOwner && <option value={missingOwner.id}>{missingOwner.fullName}, đã ngừng hoạt động</option>}
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName}
                      {person.department && `, ${person.department.name}`}
                    </option>
                  ))}
                </select>
                <FieldError messages={errors.fields.ownerId} />
              </label>
            )}
            {full && !marker && (
              <label className={labelClass}>
                Gắn với (nếu có)
                <select name="link" className={inputClass} defaultValue={link} aria-invalid={!!errors.fields.link}>
                  <option value="">Chưa gắn với gì</option>
                  <optgroup label="Buổi trong năm">
                    {program?.event && <option value={link}>{program.eventTitle}</option>}
                    {events.map((event) => (
                      <option key={event.id} value={`event:${event.id}`}>
                        {event.title}, {formatDate(event.startAt)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Dự án">
                    {missingProject && <option value={link}>{missingProject.title}</option>}
                    {projects.map((project) => (
                      <option key={project.id} value={`project:${project.id}`}>
                        {project.title}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Đợt tuyển">
                    {rounds.map((round) => (
                      <option key={round.id} value={`round:${round.id}`}>
                        {round.title}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <FieldError messages={errors.fields.link} />
              </label>
            )}
          </div>
          <div className="admin-actions">
            <ModalCloseButton disabled={saving}>Quay lại</ModalCloseButton>
            <Button type="submit" disabled={saving}>
              {saving ? 'Đang lưu…' : mode === 'create' ? 'Thêm việc' : 'Lưu'}
            </Button>
          </div>
        </form>
      </AsyncState>
    </AdminModal>
  )
}

/** Tháng này nếu nằm trong kế hoạch, không thì tháng đầu năm học. */
function defaultMonth(year: number) {
  const months = planMonths(year)
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7)
  return months.includes(now) ? now : months[0]
}

/** Tạo buổi nháp từ một việc rồi mở trang của buổi để điền tiếp. */
export function EventFromProgramDialog({ program, onClose, onReload }: { program: PlanProgram; onClose: () => void; onReload: () => void }) {
  const navigate = useNavigate()
  const [saving, setSaving] = useState(false)
  const errors = useFormErrors()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    setSaving(true)
    errors.reset()
    try {
      const created = await api<{ id: string }>(`/admin/year-programs/${program.id}/event`, {
        body: {
          updatedAt: program.updatedAt,
          title: form.get('title'),
          eventType: form.get('eventType'),
          startAt: fromVnDatetimeInput(String(form.get('startAt'))),
          endAt: fromVnDatetimeInput(String(form.get('endAt'))),
        },
      })
      navigate(`/admin/events/${created.id}`)
    } catch (caught) {
      errors.fail(caught)
      setSaving(false)
    }
  }

  return (
    <AdminModal narrow title={`Tạo buổi: ${program.title}`} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={handleSubmit}>
        <div className="grid gap-4 pb-3">
          <FormMessage errors={errors} onReload={onReload} />
          <p>Tụi mình tạo một buổi nháp gắn với việc này, rồi mở trang của buổi để bạn điền tiếp địa điểm và nội dung.</p>
          <label className={labelClass}>
            Tên buổi
            <input name="title" className={inputClass} maxLength={200} defaultValue={program.title} aria-invalid={!!errors.fields.title} />
            <FieldError messages={errors.fields.title} />
          </label>
          <label className={labelClass}>
            Loại
            <select name="eventType" className={inputClass}>
              {EVENT_TYPES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { name: 'startAt', label: 'Bắt đầu' },
              { name: 'endAt', label: 'Kết thúc' },
            ].map(({ name, label }) => (
              <label key={name} className={labelClass}>
                {label}
                <input type="datetime-local" name={name} className={inputClass} aria-invalid={!!errors.fields[name]} />
                <FieldError messages={errors.fields[name]} />
              </label>
            ))}
          </div>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={saving}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang tạo…' : 'Tạo buổi nháp'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

/** Chép việc của năm trước. Việc trong kế hoạch được chọn sẵn, buổi tổ chức thêm thì để người dùng tự chọn. */
export function CopyDialog({ year, onClose, onDone }: DialogProps & { year: number }) {
  const from = year - 1
  const source = useApi<Plan>(`/admin/years/${from}/programs`)
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const errors = useFormErrors()

  const items = [
    ...(source.data?.programs ?? []).filter((program) => program.status !== 'CANCELLED').map((program) => ({ ...program, field: 'programIds' as const, preset: program.inPlan })),
    ...(source.data?.outside ?? []).map((event) => ({ ...event, field: 'eventIds' as const, preset: false })),
  ].sort((a, b) => a.month.localeCompare(b.month))
  const chosen = items.filter((item) => item.preset !== toggled.has(item.id))
  const idsOf = (field: 'programIds' | 'eventIds') => chosen.filter((item) => item.field === field).map(({ id }) => id)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving || chosen.length === 0) return
    setSaving(true)
    errors.reset()
    try {
      const { copied } = await api<{ copied: number }>(`/admin/years/${year}/programs/copy`, { body: { programIds: idsOf('programIds'), eventIds: idsOf('eventIds') } })
      onDone(copied > 0 ? `Đã chép ${copied} việc sang ${yearLabel(year)}` : 'Các việc này đã có trong kế hoạch rồi')
    } catch (caught) {
      errors.fail(caught)
      setSaving(false)
    }
  }

  return (
    <AdminModal small title={`Chép từ ${yearLabel(from)}`} onClose={onClose}>
      <AsyncState loading={source.loading} error={source.error} empty={items.length === 0} emptyText={`Năm học ${yearLabel(from)} cũng chưa có việc nào`} emptyNote="Bạn đóng hộp này rồi bấm Thêm việc để tự viết mới nhé." onRetry={source.reload}>
        <form {...errors.form} noValidate onSubmit={handleSubmit}>
          <FormMessage errors={errors} onReload={source.reload} />
          <p className="mb-2">Bạn chọn những việc cần chép sang nhé. Web chỉ chép tên, mô tả và tháng, còn người phụ trách sẽ để trống.</p>
          <ul className="divide-y divide-[#d5dde8] border-t border-[#d5dde8]">
            {items.map((item) => (
              <li key={item.id}>
                <label className="flex min-h-[52px] cursor-pointer items-center gap-3 py-1.5">
                  <input
                    type="checkbox"
                    className="h-[21px] w-[21px] shrink-0 accent-apc-blue"
                    checked={chosen.includes(item)}
                    onChange={() => {
                      const next = new Set(toggled)
                      if (!next.delete(item.id)) next.add(item.id)
                      setToggled(next)
                    }}
                  />
                  <span className="min-w-0 leading-snug">
                    <b className="block [overflow-wrap:anywhere]">{item.title}</b>
                    <span className="text-muted">Tháng {Number(item.month.slice(5))}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="admin-actions">
            {chosen.length === 0 && <p className="mr-auto self-center text-muted">Bạn chọn ít nhất một việc nhé.</p>}
            <ModalCloseButton disabled={saving}>Quay lại</ModalCloseButton>
            <Button type="submit" disabled={saving || chosen.length === 0}>
              <Icon name="event_repeat" className="text-[20px]" />
              {saving ? 'Đang chép…' : `Chép ${chosen.length} việc`}
            </Button>
          </div>
        </form>
      </AsyncState>
    </AdminModal>
  )
}

type YearFileDialogProps = DialogProps & {
  title: string
  note: string
  /** lời báo khi xong */
  success: string
  /** cất vào mục Tài liệu với loại, người được xem và lý do này */
  document: { category: string; allowedRoles: readonly string[]; reason: string }
  attach: (documentId: string) => Promise<unknown>
}

/** Tải một tệp lên, lưu thành tài liệu của CLB rồi gắn vào năm hoặc báo cáo. */
export function YearFileDialog({ title, note, success, document, attach, onClose, onDone }: YearFileDialogProps) {
  const [file, setFile] = useState<{ id: string; name: string }>()
  /** tài liệu đã tạo: gắn bị lỗi thì lần thử sau không tạo thêm bản nữa */
  const [documentId, setDocumentId] = useState<string>()
  const [saving, setSaving] = useState(false)
  const errors = useFormErrors()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !file) return
    setSaving(true)
    errors.reset()
    try {
      let id = documentId
      if (!id) {
        const created = await api<{ id: string }>('/admin/documents', { body: { title: file.name, scope: 'CLUB', storedFileId: file.id, ...document } })
        id = created.id
        setDocumentId(id)
      }
      await attach(id)
      onDone(success)
    } catch (caught) {
      errors.fail(caught)
      setSaving(false)
    }
  }

  return (
    <AdminModal narrow title={title} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={handleSubmit}>
        <FormMessage errors={errors} />
        <p className="mb-3">{note}</p>
        <FileUpload
          purpose="DOCUMENT"
          disabled={saving}
          onUploaded={(id, uploaded) => {
            setFile({ id, name: uploaded.name.slice(0, 160) })
            setDocumentId(undefined)
          }}
        />
        <div className="admin-actions mt-3">
          {!file && <p className="mr-auto self-center text-muted">Bạn chọn tệp trước nhé.</p>}
          <ModalCloseButton disabled={saving}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={saving || !file}>
            {saving ? 'Đang lưu…' : 'Thêm tệp'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

export function PlanFileDialog({ year, ...props }: DialogProps & { year: number }) {
  return (
    <YearFileDialog
      {...props}
      title="Thêm tệp kế hoạch"
      note="Tệp được cất ở mục Tài liệu, trưởng ban và Ban Chủ nhiệm mở được. Khi có bản mới, bạn cập nhật ở đó nhé."
      success="Đã thêm tệp kế hoạch"
      document={{ category: 'Biên bản và văn bản', allowedRoles: ['DEPARTMENT_MANAGER', 'BOARD'], reason: `Kế hoạch năm học ${yearLabel(year)}` }}
      attach={(planDocumentId) => api(`/admin/years/${year}`, { method: 'PATCH', body: { planDocumentId } })}
    />
  )
}
