import { type FormEvent, type ReactNode, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { dayInput, fromDayInput, type InternalMember, type Keeper, type Milestone, type MissingKey, type PersonOption, type ProjectInternal, PROJECTS } from './projects'

type DialogProps = { onClose: () => void; onDone: (message: string) => void }
type Errors = ReturnType<typeof useFormErrors>

/** Khung chung của các hộp nhỏ: gửi, báo lỗi đúng ô, khóa nút khi đang gửi. `send` trả lời báo khi xong. */
function DialogForm({ title, onClose, onDone, send, children }: DialogProps & { title: string; send: (form: FormData) => Promise<string>; children: (errors: Errors) => ReactNode }) {
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    errors.reset()
    try {
      onDone(await send(form))
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }
  return (
    <AdminModal small title={title} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-4 pb-3">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red">
              {errors.message}
            </p>
          )}
          {children(errors)}
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            {pending ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

export function MilestoneDialog({ projectId, milestone, onClose, onDone }: DialogProps & { projectId: string; milestone: Milestone | undefined }) {
  const [done, setDone] = useState(!!milestone?.doneAt)
  const base = `${PROJECTS}/${projectId}/milestones`
  return (
    <DialogForm
      title={milestone ? 'Sửa mốc' : 'Thêm mốc'}
      onClose={onClose}
      onDone={onDone}
      send={async (form) => {
        const body = { title: form.get('title'), date: fromDayInput(form.get('date')) ?? '' }
        if (milestone) await api(`${base}/${milestone.id}`, { method: 'PATCH', body: { ...body, done } })
        else await api(base, { body })
        return milestone ? 'Đã lưu mốc' : 'Đã thêm mốc'
      }}
    >
      {({ fields }) => (
        <>
          <label className={labelClass}>
            Tên mốc
            <input name="title" className={inputClass} maxLength={120} defaultValue={milestone?.title} placeholder="Ví dụ: Mở cho cả CLB dùng thử" aria-invalid={!!fields.title} />
            <FieldError messages={fields.title} />
          </label>
          <label className={labelClass}>
            Ngày
            <input name="date" type="date" className={inputClass} defaultValue={dayInput(milestone?.date ?? null)} aria-invalid={!!fields.date} />
            <FieldError messages={fields.date} />
          </label>
          {milestone && <Switch label="Nhóm đã làm xong mốc này" checked={done} onChange={setDone} />}
        </>
      )}
    </DialogForm>
  )
}

const lines = (value: FormDataEntryValue | null) =>
  String(value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

export function MemberDialog({ projectId, member, onClose, onDone }: DialogProps & { projectId: string; member: InternalMember | undefined }) {
  const people = useApi<PersonOption[]>(member ? null : `${PROJECTS}/member-options`)
  const [isMentor, setIsMentor] = useState(member?.isMentor ?? false)
  const [left, setLeft] = useState(!!member?.leftAt)
  const base = `${PROJECTS}/${projectId}/members`
  return (
    <DialogForm
      title={member?.fullName ?? 'Thêm thành viên'}
      onClose={onClose}
      onDone={onDone}
      send={async (form) => {
        const body = { part: form.get('part'), since: fromDayInput(form.get('since')), isMentor }
        if (!member) {
          await api(base, { body: { ...body, userId: form.get('userId') ?? '' } })
          return 'Đã thêm vào nhóm'
        }
        await api(`${base}/${member.userId}`, {
          method: 'PATCH',
          body: { ...body, doneItems: lines(form.get('doneItems')), leftAt: left ? (fromDayInput(form.get('leftAt')) ?? '') : null },
        })
        return left && !member.leftAt ? `Đã ghi ${member.fullName} rời nhóm` : 'Đã lưu phần việc'
      }}
    >
      {({ fields }) => (
        <>
          {!member && (
            <AsyncState compact loading={people.loading} error={people.error} empty={false} onRetry={people.reload}>
              <label className={labelClass}>
                Thành viên
                <select name="userId" className={inputClass} defaultValue="" aria-invalid={!!fields.userId}>
                  <option value="">Chọn một bạn</option>
                  {people.data?.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName}
                    </option>
                  ))}
                </select>
                <FieldError messages={fields.userId} />
              </label>
            </AsyncState>
          )}
          <label className={labelClass}>
            Phần việc
            <input name="part" className={inputClass} maxLength={120} defaultValue={member?.part ?? ''} placeholder="Ví dụ: Giao diện web" aria-invalid={!!fields.part} />
            <span className="text-[14.5px] font-normal text-muted">Hiện cạnh tên ở trang dự án, nếu bạn ấy đồng ý hiện tên.</span>
            <FieldError messages={fields.part} />
          </label>
          <label className={labelClass}>
            Vào nhóm từ ngày (nếu nhớ)
            <input name="since" type="date" className={inputClass} defaultValue={dayInput(member?.since ?? null)} aria-invalid={!!fields.since} />
            <FieldError messages={fields.since} />
          </label>
          <Switch label="Hướng dẫn cả nhóm" checked={isMentor} onChange={setIsMentor} />
          {member && (
            <>
              <label className={labelClass}>
                Việc đã làm được (mỗi dòng một việc)
                <textarea name="doneItems" className={inputClass} rows={3} defaultValue={member.doneItems.join('\n')} aria-invalid={!!fields.doneItems} />
                <FieldError messages={fields.doneItems} />
              </label>
              <Switch label="Đã rời nhóm" checked={left} onChange={setLeft} />
              {left && (
                <label className={labelClass}>
                  Rời nhóm từ ngày
                  <input name="leftAt" type="date" className={inputClass} defaultValue={dayInput(member.leftAt ?? new Date().toISOString())} aria-invalid={!!fields.leftAt} />
                  <span className="text-[14.5px] font-normal text-muted">Tên bạn ấy sẽ không còn ở trang dự án trên web.</span>
                  <FieldError messages={fields.leftAt} />
                </label>
              )}
            </>
          )}
        </>
      )}
    </DialogForm>
  )
}

type OperationsField = { name: string; label: string; value: string; kind: 'link' | 'text' | 'date' | 'person'; placeholder?: string; keeper?: Keeper | null }

/** Sửa thông tin vận hành; `only` thì hộp chỉ hỏi đúng mục còn thiếu đó. */
export function OperationsDialog({ project, only, onClose, onDone }: DialogProps & { project: ProjectInternal; only: MissingKey | undefined }) {
  const { repository, host, keeper, backupKeeper, domainExpiresAt, backupNote, setupGuideUrl } = project.operations
  const all: OperationsField[] = [
    { name: 'repository', label: 'Kho mã nguồn', value: repository ?? '', kind: 'link', placeholder: 'Dán link kho mã nguồn' },
    { name: 'host', label: 'Đang chạy ở', value: host ?? '', kind: 'text', placeholder: 'Ví dụ: Máy chủ của trường' },
    { name: 'keeperId', label: 'Phụ trách máy chủ', value: keeper?.id ?? '', kind: 'person', keeper },
    { name: 'backupKeeperId', label: 'Người phụ trách dự phòng', value: backupKeeper?.id ?? '', kind: 'person', keeper: backupKeeper },
    { name: 'domainExpiresAt', label: 'Tên miền hết hạn ngày', value: dayInput(domainExpiresAt), kind: 'date' },
    { name: 'backupNote', label: 'Sao lưu', value: backupNote ?? '', kind: 'text', placeholder: 'Ví dụ: Sao lưu mỗi đêm' },
    { name: 'setupGuideUrl', label: 'Hướng dẫn cài đặt lại từ đầu', value: setupGuideUrl ?? '', kind: 'link', placeholder: 'Dán link bài hướng dẫn' },
  ]
  const shown = only ? all.filter((field) => field.name === only) : all
  const people = useApi<PersonOption[]>(shown.some((field) => field.kind === 'person') ? `${PROJECTS}/member-options` : null)

  return (
    <DialogForm
      title={only ? shown[0]!.label : 'Sửa thông tin vận hành'}
      onClose={onClose}
      onDone={onDone}
      send={async (form) => {
        const body = Object.fromEntries(shown.map(({ name, kind }) => [name, kind === 'date' ? fromDayInput(form.get(name)) : String(form.get(name) ?? '').trim() || null]))
        await api(`${PROJECTS}/${project.id}/internal`, { method: 'PATCH', body })
        return 'Đã lưu thông tin vận hành'
      }}
    >
      {({ fields }) => (
        <AsyncState compact loading={people.loading} error={people.error} empty={false} onRetry={people.reload}>
          {!only && <p className="admin-note !mb-0">Bạn đừng ghi mật khẩu ở đây nhé. Ai giữ mật khẩu thì ghi tên bạn ấy là đủ.</p>}
          {shown.map((field) => (
            <label key={field.name} className={labelClass}>
              {field.label}
              {field.kind === 'person' ? (
                <select name={field.name} className={inputClass} defaultValue={field.value} aria-invalid={!!fields[field.name]}>
                  <option value="">Chưa có ai</option>
                  {/* Người giữ đã ngừng hoạt động vẫn phải hiện đúng tên. */}
                  {field.keeper && !people.data?.some((person) => person.id === field.keeper!.id) && <option value={field.keeper.id}>{field.keeper.fullName}</option>}
                  {people.data?.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  name={field.name}
                  type={field.kind === 'date' ? 'date' : field.kind === 'link' ? 'url' : 'text'}
                  className={inputClass}
                  maxLength={field.kind === 'link' ? 500 : field.kind === 'text' ? 200 : undefined}
                  defaultValue={field.value}
                  placeholder={field.placeholder}
                  aria-invalid={!!fields[field.name]}
                />
              )}
              <FieldError messages={fields[field.name]} />
            </label>
          ))}
        </AsyncState>
      )}
    </DialogForm>
  )
}
