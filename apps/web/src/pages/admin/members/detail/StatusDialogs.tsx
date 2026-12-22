import { type FormEvent, type ReactNode, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import type { ButtonVariant } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { api } from '../../../../lib/api'
import { formatDate, formatDayMonth } from '../../../../lib/format'
import { departmentLabel, shortName } from '../../../portal/feed/text'
import { bareDepartment, vnDate } from '../../accounts/accountTypes'
import type { MemberDetail, RoleName } from '../members.types'
import { PillChoice } from '../PillChoice'
import { LEAVE_REASONS, PAUSE_REASONS } from './memberText'

// Các hộp của nhóm "Tạm nghỉ hoặc rời": chuyển tạm nghỉ, tạm nghỉ thêm, ra trường, rời CLB, xóa tư cách thành viên.

type DialogProps = { detail: MemberDetail; onClose: () => void; onChanged: () => void }
type FormErrors = ReturnType<typeof useFormErrors>
type HeldItem = { key: string; kind: 'ROLE' | 'TASKS' | 'EVENTS' | 'ASSET' | 'CONTACTS'; label: string; role: RoleName | null }
type Handover = { items: HeldItem[]; people: { id: string; fullName: string; avatarUrl: string | null; privilegedRole: RoleName | null }[]; onWeb: boolean }

/** Gửi một lần đổi tình trạng: xong thì đóng hộp, báo và tải lại hồ sơ; lỗi thì gắn vào ô. */
function useStatusChange({ detail, onClose, onChanged }: DialogProps, done: string) {
  const toast = useToast()
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  async function send(body: Record<string, unknown>) {
    if (pending) return
    setPending(true)
    try {
      const { applied, effectiveAt } = await api<{ applied: boolean; effectiveAt: string }>(`/admin/members/${detail.profile.id}/status`, { body: { ...body, updatedAt: detail.profile.updatedAt } })
      onClose()
      toast(applied ? done : `Đã hẹn ngày ${formatDate(effectiveAt)}, tới ngày đó web tự chuyển`)
      onChanged()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }
  return { errors, pending, send }
}

type StatusFormProps = DialogProps & {
  title: string
  size?: 'small' | 'narrow'
  errors: FormErrors
  pending: boolean
  submit: { icon: string; label: string; variant?: ButtonVariant; disabled?: boolean }
  /** nút còn mờ thì nói vì sao */
  hint?: string | undefined
  onSubmit: () => void
  children: ReactNode
}

function StatusForm({ title, size = 'small', errors, pending, submit, hint, onSubmit, onClose, onChanged, children }: StatusFormProps) {
  return (
    <AdminModal title={title} small={size === 'small'} narrow={size === 'narrow'} onClose={onClose}>
      <form
        {...errors.form}
        noValidate
        className="status-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        {errors.message && (
          <div role="alert" className="admin-note admin-note-red !mb-0 flex flex-wrap items-center gap-y-2">
            {errors.message}
            {errors.stale && (
              <Button
                variant="outline"
                className="ml-auto"
                onClick={() => {
                  onClose()
                  onChanged()
                }}
              >
                Tải lại
              </Button>
            )}
          </div>
        )}
        {children}
        <div className="admin-actions items-center">
          {hint && <p className="w-full text-right text-[15px] text-muted max-sm:text-left">{hint}</p>}
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" variant={submit.variant ?? 'primary'} disabled={pending || !!submit.disabled || errors.stale}>
            <Icon name={submit.icon} className="text-[20px]" />
            {pending ? 'Đang lưu…' : submit.label}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

/** Bạn mà hộp này nói tới: "Trưởng ban Chuyên môn, Khóa 1". */
function Person({ detail: { profile, organization } }: { detail: MemberDetail }) {
  const { department, memberStatus, roles } = organization
  const manages = roles.find((role) => role.role === 'DEPARTMENT_MANAGER' && role.status === 'ACTIVE')?.department
  const place = manages ? `Trưởng ban ${bareDepartment(manages.name)}` : department ? departmentLabel(department.name) : 'Chưa vào ban'
  return (
    <div className="status-soft flex items-center gap-3">
      <PersonAvatar name={profile.fullName} src={profile.avatarUrl} size={46} />
      <p className="min-w-0">
        <b className="block [overflow-wrap:anywhere]">{profile.fullName}</b>
        <span className="text-[15px] text-muted">{[place, memberStatus === 'PAUSED' ? 'đang tạm nghỉ' : profile.cohort].filter(Boolean).join(', ')}</span>
      </p>
    </div>
  )
}

function DateField({ label, name, value, min, onChange, errors, disabled }: { label: string; name: string; value: string; min?: string; onChange: (value: string) => void; errors: FormErrors; disabled: boolean }) {
  return (
    <label className={labelClass}>
      {label}
      <input type="date" name={name} className={inputClass} value={value} min={min} onChange={(event) => onChange(event.target.value)} aria-invalid={!!errors.fields[name]} disabled={disabled} />
      <FieldError messages={errors.fields[name]} />
    </label>
  )
}

function NoteField({ label, optional = false, value, placeholder, onChange, errors, disabled }: { label: string; optional?: boolean; value: string; placeholder?: string; onChange: (value: string) => void; errors: FormErrors; disabled: boolean }) {
  return (
    <label className={labelClass}>
      <span>
        {label} {optional && <span className="font-normal text-muted">(nếu có)</span>}
      </span>
      <textarea name="note" className={`${inputClass} !min-h-[104px] resize-y`} maxLength={500} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} aria-invalid={!!errors.fields.note} disabled={disabled} />
      <FieldError messages={errors.fields.note} />
    </label>
  )
}

/** Những điều sẽ xảy ra; `red` là việc có hiệu lực ngay và khó gỡ. */
function Effects({ items }: { items: readonly { icon: string; title: string; note?: string; red?: boolean }[] }) {
  return (
    <ul className="grid gap-2.5">
      {items.map(({ icon, title, note, red }) => (
        <li key={title} className="flex items-center gap-[11px]">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[9px] ${red ? 'bg-apc-red-pale text-apc-red-deep' : 'bg-apc-blue-pale text-apc-blue'}`}>
            <Icon name={icon} className="text-[21px]" />
          </span>
          <span className="min-w-0 leading-snug">
            <b className="block">{title}</b>
            {note && <span className="text-[15px] text-muted">{note}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

type HandoverFieldsProps = { data: Handover; to: Record<string, string>; onChange: (to: Record<string, string>) => void; errors: FormErrors; disabled: boolean }

/** "Giao việc đang giữ cho ai": mỗi việc, vai, món đồ chung một dòng chọn người nhận. */
function HandoverFields({ data, to, onChange, errors, disabled }: HandoverFieldsProps) {
  const { user } = useAuth()
  const contacts = data.items.find((item) => item.kind === 'CONTACTS')
  const things = data.items.filter((item) => item.kind !== 'CONTACTS')

  const row = (item: HeldItem, label = item.label) => {
    // Không ai tự nhận vai cho mình; Ban Chủ nhiệm và quyền kỹ thuật không về cùng một người.
    const clash = item.role === 'BOARD' ? 'TECH_ADMIN' : item.role === 'TECH_ADMIN' ? 'BOARD' : null
    const people = data.people.filter((person) => !item.role || (person.id !== user?.id && (!clash || person.privilegedRole !== clash)))
    const person = people.find(({ id }) => id === to[item.key])
    const messages = errors.paths[`handover.${item.key}`]
    const errorId = `handover-${item.key}-error`
    return (
      <li key={item.key} className="handover-row">
        <span className="min-w-0 font-bold [overflow-wrap:anywhere]">{label}</span>
        <Icon name="arrow_forward" className="text-[19px] text-muted" />
        <span className="person-select">
          {person && <PersonAvatar name={person.fullName} src={person.avatarUrl} size={28} />}
          <select
            aria-label={`Giao ${label} cho`}
            aria-describedby={errorId}
            className={inputClass}
            value={person?.id ?? ''}
            aria-invalid={!!messages}
            disabled={disabled}
            onChange={(event) => {
              onChange({ ...to, [item.key]: event.target.value })
              errors.edited(`handover.${item.key}`)
            }}
          >
            <option value="">Chọn một bạn</option>
            {people.map(({ id, fullName }) => (
              <option key={id} value={id}>
                {fullName}
              </option>
            ))}
          </select>
        </span>
        <span className="col-span-full empty:hidden">
          <FieldError id={errorId} messages={messages} />
        </span>
      </li>
    )
  }

  return (
    <section aria-label="Giao việc đang giữ cho ai" className="grid min-w-0 content-start gap-2">
      <h3 className="text-[15.5px] font-extrabold">Giao việc đang giữ cho ai</h3>
      {things.length === 0 && <p className="status-soft font-bold">Không giữ việc nào</p>}
      <ul className="grid gap-2">
        {things.map((item) => row(item))}
        {contacts && row(contacts, `Mối liên hệ đang giữ (${contacts.label})`)}
      </ul>
      {!contacts && (
        <p className="flex flex-wrap justify-between gap-x-3">
          <b>Mối liên hệ đang giữ</b>
          <span className="text-muted">Không giữ mối liên hệ nào</span>
        </p>
      )}
      {things.some((item) => item.role === 'TECH_ADMIN') && <p className="text-[15px] text-muted">Quyền kỹ thuật cần thêm một bạn đang giữ quyền này duyệt, duyệt xong thì người nhận mới dùng được.</p>}
    </section>
  )
}

const useHandover = (detail: MemberDetail) => useApi<Handover>(`/admin/members/${detail.profile.id}/handover`)
const today = () => vnDate(new Date())

function PauseNote({ returnOn }: { returnOn: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-apc-blue-pale px-3.5 py-2.5">
      <Icon name="event_available" className="text-[26px] text-apc-blue" />
      <p className="leading-snug">
        <b className="block">Các buổi diễn ra trong thời gian tạm nghỉ sẽ không tính là vắng.</b>
        <span className="text-[15px] text-muted">
          Thời gian tạm nghỉ tối đa là một học kỳ. {returnOn ? `Đến ngày ${formatDayMonth(returnOn)}` : 'Đến ngày dự kiến quay lại'}, web sẽ nhắc bạn hỏi lại bạn ấy.
        </span>
      </p>
    </div>
  )
}

export function PauseDialog(props: DialogProps) {
  const { errors, pending, send } = useStatusChange(props, `Đã chuyển ${shortName(props.detail.profile.fullName)} sang tạm nghỉ`)
  const [reasonKind, setReasonKind] = useState<(typeof PAUSE_REASONS)[number]['value'] | ''>('')
  const [effectiveOn, setEffectiveOn] = useState(today)
  const [returnOn, setReturnOn] = useState('')
  return (
    <StatusForm {...props} title="Chuyển tạm nghỉ" errors={errors} pending={pending} submit={{ icon: 'pause_circle', label: 'Chuyển tạm nghỉ' }} onSubmit={() => send({ action: 'PAUSE', reasonKind, effectiveOn, returnOn })}>
      <Person detail={props.detail} />
      <PillChoice legend="Lý do tạm nghỉ" name="reasonKind" options={PAUSE_REASONS} value={reasonKind} onChange={setReasonKind} messages={errors.fields.reasonKind} disabled={pending} />
      <div className="grid grid-cols-2 gap-2.5 max-[359px]:grid-cols-1">
        <DateField label="Nghỉ từ ngày" name="effectiveOn" value={effectiveOn} onChange={setEffectiveOn} errors={errors} disabled={pending} />
        <DateField label="Dự kiến quay lại" name="returnOn" value={returnOn} min={effectiveOn} onChange={setReturnOn} errors={errors} disabled={pending} />
      </div>
      <PauseNote returnOn={returnOn} />
    </StatusForm>
  )
}

export function ExtendDialog(props: DialogProps) {
  const { errors, pending, send } = useStatusChange(props, `Đã dời ngày quay lại của ${shortName(props.detail.profile.fullName)}`)
  const [returnOn, setReturnOn] = useState('')
  const current = props.detail.status.pause?.returnAt
  return (
    <StatusForm {...props} title="Tạm nghỉ thêm" errors={errors} pending={pending} submit={{ icon: 'pause_circle', label: 'Tạm nghỉ thêm' }} onSubmit={() => send({ action: 'EXTEND', returnOn })}>
      <Person detail={props.detail} />
      {current && <p>Trước đó bạn ấy dự kiến quay lại ngày {formatDate(current)}.</p>}
      <DateField label="Dự kiến quay lại" name="returnOn" value={returnOn} min={today()} onChange={setReturnOn} errors={errors} disabled={pending} />
      <PauseNote returnOn={returnOn} />
    </StatusForm>
  )
}

export function GraduateDialog(props: DialogProps) {
  const { detail } = props
  const { errors, pending, send } = useStatusChange(props, `${shortName(detail.profile.fullName)} đã trở thành cựu thành viên`)
  const held = useHandover(detail)
  const [effectiveOn, setEffectiveOn] = useState(today)
  const [to, setTo] = useState<Record<string, string>>({})
  const [publicProfile, setPublicProfile] = useState<'KEEP' | 'REMOVE' | 'NOT_ASKED'>('NOT_ASKED')
  const [keepContact, setKeepContact] = useState<'YES' | 'NO' | 'NOT_ASKED'>('NOT_ASKED')
  const roles = (held.data?.items ?? []).filter((item) => item.kind === 'ROLE')
  return (
    <StatusForm
      {...props}
      title="Ra trường"
      size="narrow"
      errors={errors}
      pending={pending}
      submit={{ icon: 'school', label: 'Chuyển thành cựu thành viên', disabled: !held.data }}
      onSubmit={() => send({ action: 'GRADUATE', effectiveOn, handover: chosen(to), publicProfile, keepContact })}
    >
      <Person detail={detail} />
      <AsyncState loading={held.loading} error={held.error} empty={false} skeleton="record" onRetry={held.reload}>
        {held.data && (
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-[17fr_19fr]">
            <div className="grid content-start gap-4">
              <DateField label="Chuyển thành cựu thành viên từ ngày" name="effectiveOn" value={effectiveOn} onChange={setEffectiveOn} errors={errors} disabled={pending} />
              <div className="grid gap-2.5">
                <h3 className="text-[15.5px] font-extrabold">Từ ngày đó</h3>
                <Effects
                  items={[
                    ...(roles.length > 0 ? [{ icon: 'badge', title: `Kết thúc vai ${roles.map((item) => item.label).join(', ')}` }] : []),
                    { icon: 'lock', title: 'Không còn xem được tài liệu nội bộ' },
                    { icon: 'workspace_premium', title: 'Vẫn xem lại được buổi cũ và giấy' },
                  ]}
                />
              </div>
            </div>
            <div className="grid min-w-0 content-start gap-4">
              <HandoverFields data={held.data} to={to} onChange={setTo} errors={errors} disabled={pending} />
              <div className="status-soft status-soft-pills grid gap-3">
                <PillChoice
                  legend="Bạn ấy có muốn giữ lại trang Gương mặt không?"
                  name="publicProfile"
                  options={[
                    { value: 'KEEP', label: 'Có', disabled: !held.data.onWeb },
                    { value: 'REMOVE', label: 'Không' },
                    { value: 'NOT_ASKED', label: 'Chưa hỏi' },
                  ]}
                  value={publicProfile}
                  onChange={setPublicProfile}
                  messages={errors.fields.publicProfile}
                  disabled={pending}
                />
                {!held.data.onWeb && <p className="-mt-1.5 text-[15px] text-muted">Hiện bạn ấy chưa bật trang này. Khi muốn hiện, bạn ấy tự bật ở trang của mình.</p>}
                <PillChoice
                  legend="Cho phép CLB giữ liên hệ?"
                  name="keepContact"
                  options={[
                    { value: 'YES', label: 'Có' },
                    { value: 'NO', label: 'Không' },
                    { value: 'NOT_ASKED', label: 'Chưa hỏi' },
                  ]}
                  value={keepContact}
                  onChange={setKeepContact}
                  messages={errors.fields.keepContact}
                  disabled={pending}
                />
              </div>
            </div>
          </div>
        )}
      </AsyncState>
    </StatusForm>
  )
}

/** Bỏ các dòng chưa chọn, để API báo đúng dòng còn thiếu. */
const chosen = (to: Record<string, string>) => Object.fromEntries(Object.entries(to).filter(([, id]) => id))

function inTwelveMonths() {
  const [year, ...rest] = today().split('-')
  return formatDate(`${Number(year) + 1}-${rest.join('-').replace('02-29', '02-28')}`)
}

export function LeaveDialog(props: DialogProps) {
  const { detail } = props
  const { errors, pending, send } = useStatusChange(props, `${shortName(detail.profile.fullName)} đã rời CLB`)
  const held = useHandover(detail)
  const [reasonKind, setReasonKind] = useState<(typeof LEAVE_REASONS)[number]['value'] | ''>('')
  const [note, setNote] = useState('')
  const [to, setTo] = useState<Record<string, string>>({})
  const [publicProfile, setPublicProfile] = useState<'KEEP' | 'REMOVE'>('REMOVE')
  return (
    <StatusForm
      {...props}
      title="Rời CLB"
      errors={errors}
      pending={pending}
      submit={{ icon: 'logout', label: 'Xác nhận 1 bạn rời CLB', variant: 'danger', disabled: !held.data }}
      onSubmit={() => send({ action: 'LEAVE', reasonKind, note, handover: chosen(to), publicProfile })}
    >
      <Person detail={detail} />
      <PillChoice legend="Lý do rời CLB" name="reasonKind" options={LEAVE_REASONS} value={reasonKind} onChange={setReasonKind} messages={errors.fields.reasonKind} disabled={pending} />
      <NoteField label="Ghi chú thêm" optional value={note} onChange={setNote} errors={errors} disabled={pending} />
      <AsyncState loading={held.loading} error={held.error} empty={false} skeleton="record" onRetry={held.reload}>
        {held.data && (
          <>
            <HandoverFields data={held.data} to={to} onChange={setTo} errors={errors} disabled={pending} />
            {held.data.onWeb && (
              <div className="status-soft status-soft-pills">
                <PillChoice
                  legend="Hiện trang Gương mặt đang có thông tin của bạn ấy."
                  name="publicProfile"
                  options={[
                    { value: 'REMOVE', label: 'Gỡ khỏi web ngay' },
                    { value: 'KEEP', label: 'Bạn ấy đồng ý giữ' },
                  ]}
                  value={publicProfile}
                  onChange={setPublicProfile}
                  messages={errors.fields.publicProfile}
                  disabled={pending}
                />
              </div>
            )}
          </>
        )}
      </AsyncState>
      <Effects
        items={[
          { icon: 'lock', title: 'Khóa tài khoản, bạn ấy không đăng nhập được nữa', note: 'Áp dụng ngay khi bấm', red: true },
          { icon: 'badge', title: 'Thôi vai, không còn xem được tài liệu nội bộ', note: 'Áp dụng ngay khi bấm', red: true },
          { icon: 'auto_delete', title: 'Thông tin liên hệ sẽ được xóa sau 12 tháng', note: `Ngày ${inTwelveMonths()}` },
          { icon: 'history', title: 'Tên và lịch sử hoạt động vẫn được giữ' },
        ]}
      />
    </StatusForm>
  )
}

const MIN_EXPEL_REASON = 10

export function ExpelDialog(props: DialogProps) {
  const { errors, pending, send } = useStatusChange(props, `Đã xóa tư cách thành viên của ${shortName(props.detail.profile.fullName)}`)
  const held = useHandover(props.detail)
  const [note, setNote] = useState('')
  const [to, setTo] = useState<Record<string, string>>({})
  const missing = note.trim().length < MIN_EXPEL_REASON
  return (
    <StatusForm
      {...props}
      title="Ban Chủ nhiệm xóa tư cách thành viên"
      errors={errors}
      pending={pending}
      submit={{ icon: 'person_off', label: 'Xóa tư cách của 1 bạn', variant: 'danger', disabled: missing || !held.data }}
      hint={missing ? `Bạn ghi lý do, ít nhất ${MIN_EXPEL_REASON} ký tự, để tiếp tục nhé.` : undefined}
      onSubmit={() => send({ action: 'EXPEL', note, handover: chosen(to) })}
    >
      <p>Mục này dùng khi Ban Chủ nhiệm đã họp với Trưởng ban và ra quyết định. Nếu bạn ấy tự xin thôi, bạn hãy chọn Rời CLB.</p>
      <Person detail={props.detail} />
      <NoteField label="Lý do (cần điền)" placeholder="Ghi rõ sự việc và ngày đã họp" value={note} onChange={setNote} errors={errors} disabled={pending} />
      <AsyncState loading={held.loading} error={held.error} empty={false} skeleton="record" onRetry={held.reload}>
        {held.data && held.data.items.length > 0 && <HandoverFields data={held.data} to={to} onChange={setTo} errors={errors} disabled={pending} />}
      </AsyncState>
      <Effects
        items={[
          { icon: 'lock', title: 'Khóa tài khoản', note: 'Áp dụng ngay khi bấm', red: true },
          { icon: 'person_off', title: 'Không chuyển thành cựu thành viên', red: true },
          { icon: 'forum', title: 'Nhớ xóa bạn ấy khỏi các nhóm Zalo', note: 'Phần này bạn cần làm tay, web chưa làm thay được' },
        ]}
      />
    </StatusForm>
  )
}
