import { type FormEvent, useMemo, useState } from 'react'

import { ModalCloseButton } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, type Page } from '../../../../lib/api'
import { phoneText } from '../../../portal/members/types'
import type { MemberListItem } from '../members.types'
import { type ContactDetail, type ContactGroup, type ContactHelp, GROUP_LABEL, HELP_LABEL, PARTNER_LABEL, type PartnerKind } from './contactText'

type Values = {
  fullName: string
  groups: ContactGroup[]
  partnerKind: PartnerKind | null
  phoneNumber: string
  email: string
  affiliation: string
  cohort: string
  pastRole: string
  currentJob: string
  helpWith: ContactHelp[]
  keeperId: string
  note: string
}

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[]

function Pills<T extends string>({ label, name, labels, chosen, onToggle, messages, disabled }: { label: string; name: string; labels: Record<T, string>; chosen: readonly T[]; onToggle: (value: T) => void; messages?: string[] | undefined; disabled: boolean }) {
  return (
    <div role="group" aria-label={label} className={labelClass}>
      {label}
      <div className="flex flex-wrap gap-1.5">
        {keysOf(labels).map((value) => (
          <button key={value} type="button" name={name} className={pillClass(chosen.includes(value))} aria-pressed={chosen.includes(value)} aria-invalid={!!messages} disabled={disabled} onClick={() => onToggle(value)}>
            {labels[value]}
          </button>
        ))}
      </div>
      <FieldError messages={messages} />
    </div>
  )
}

type Props = {
  /** nhóm chọn sẵn khi thêm mới */
  group?: ContactGroup
  /** người đang sửa; trống là thêm mới */
  person?: ContactDetail
  onSaved: (id: string) => void
  /** nút Quay lại khi đang sửa: về lại hộp thông tin; thêm mới thì đóng hộp */
  onBack?: () => void
  onReload?: () => void
}

/** Thêm hoặc sửa một liên hệ, dùng chung cho cựu thành viên, khách quen, diễn giả và đối tác. Khi sửa chỉ gửi ô đã đổi. */
export function ContactForm({ group = 'PARTNER', person, onSaved, onBack, onReload }: Props) {
  const [initial] = useState<Values>({
    fullName: person?.fullName ?? '',
    groups: person?.groups ?? [group],
    partnerKind: person?.partnerKind ?? null,
    phoneNumber: phoneText(person?.phoneNumber ?? ''),
    email: person?.email ?? '',
    affiliation: person?.place ?? '',
    cohort: person?.cohort ?? '',
    pastRole: person?.pastRole ?? '',
    currentJob: person?.currentJob ?? '',
    helpWith: person?.helpWith ?? [],
    keeperId: person?.keeper?.id ?? '',
    note: person?.note ?? '',
  })
  const [values, setValues] = useState(initial)
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const changed = (Object.keys(values) as (keyof Values)[]).filter((name) => JSON.stringify(values[name]) !== JSON.stringify(initial[name]))
  useUnsaved(changed.length > 0 && !pending)

  const search = useMemo(() => ({ method: 'POST' as const, body: { status: 'ACTIVE', sort: 'name', pageSize: 1000 } }), [])
  const members = useApi<Page<MemberListItem>>('/admin/members/search', search)
  const keepers = [...(person?.keeper ? [person.keeper] : []), ...(members.data?.items ?? []).filter(({ id }) => id !== person?.keeper?.id)]

  const set = <K extends keyof Values>(name: K, value: Values[K]) => {
    setValues((current) => ({ ...current, [name]: value }))
    errors.edited(name)
  }
  const toggle = <T extends string>(list: readonly T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])
  const hasAccount = !!person?.userId
  const alumni = values.groups.includes('ALUMNI')
  const partner = values.groups.includes('PARTNER')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (person && changed.length === 0) return errors.reject({ form: ['Bạn chưa đổi thông tin nào.'] })
    const sent = person ? changed : (Object.keys(values) as (keyof Values)[])
    const body: Record<string, unknown> = Object.fromEntries(sent.map((name) => [name, name === 'keeperId' ? values.keeperId || null : values[name]]))
    // Đổi nhóm thì loại đối tác phải đi cùng, vì hai ô này được kiểm chung.
    if (partner && 'groups' in body) body.partnerKind = values.partnerKind
    if (!partner) delete body.partnerKind
    setPending(true)
    try {
      const path = person ? `/admin/contacts/${encodeURIComponent(person.id)}` : '/admin/contacts'
      const { id } = await api<{ id: string }>(path, person ? { method: 'PATCH', body: { ...body, updatedAt: person.updatedAt } } : { body })
      onSaved(id)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  const text = (name: 'fullName' | 'phoneNumber' | 'email' | 'affiliation' | 'cohort' | 'pastRole' | 'currentJob', label: string, type = 'text') => (
    <label className={labelClass}>
      {label}
      <input name={name} type={type} autoComplete="off" className={inputClass} value={values[name]} onChange={(event) => set(name, event.target.value)} aria-invalid={!!errors.fields[name]} readOnly={pending} />
      <FieldError messages={errors.fields[name]} />
    </label>
  )

  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate>
      {errors.message && (
        <div role="alert" className="admin-note admin-note-red flex flex-wrap items-center justify-between gap-2">
          {errors.message}
          {errors.stale && onReload && (
            <Button variant="outline" onClick={onReload}>
              Tải lại
            </Button>
          )}
        </div>
      )}
      <div className="grid gap-3.5 px-2 pb-4">
        {hasAccount ? <p className="admin-note !mb-0">Bạn ấy có tài khoản, nên tên, khóa, số Zalo và email được sửa ở hồ sơ của bạn ấy.</p> : text('fullName', 'Họ tên hoặc tên đơn vị')}
        <Pills label="Nhóm" name="groups" labels={GROUP_LABEL} chosen={values.groups} onToggle={(value) => set('groups', toggle(values.groups, value))} messages={errors.fields.groups} disabled={pending} />
        {partner && (
          <Pills label="Loại đối tác" name="partnerKind" labels={PARTNER_LABEL} chosen={values.partnerKind ? [values.partnerKind] : []} onToggle={(value) => set('partnerKind', value)} messages={errors.fields.partnerKind} disabled={pending} />
        )}
        {!hasAccount &&
          (person?.doNotContact ? (
            <p className="admin-note !mb-0">Bạn ấy đã nhờ CLB đừng liên hệ, nên số Zalo và email đang được cất đi.</p>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {text('phoneNumber', 'Số Zalo', 'tel')}
              {text('email', 'Email', 'email')}
            </div>
          ))}
        {text('affiliation', 'Hỗ trợ CLB việc gì, hoặc ở trường nào')}
        {alumni && (
          <>
            <div className="grid gap-3.5 sm:grid-cols-2">
              {!hasAccount && text('cohort', 'Khóa')}
              {text('currentJob', 'Việc hiện tại')}
            </div>
            {text('pastRole', 'Từng làm gì ở APC')}
            <Pills label="Bạn ấy sẵn sàng" name="helpWith" labels={HELP_LABEL} chosen={values.helpWith} onToggle={(value) => set('helpWith', toggle(values.helpWith, value))} messages={errors.fields.helpWith} disabled={pending} />
          </>
        )}
        <label className={labelClass}>
          Ai giữ liên lạc
          <select name="keeperId" className={inputClass} value={values.keeperId} onChange={(event) => set('keeperId', event.target.value)} aria-invalid={!!errors.fields.keeperId} disabled={pending}>
            <option value="">Chưa có, chọn một bạn</option>
            {keepers.map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName}
              </option>
            ))}
          </select>
          <FieldError messages={errors.fields.keeperId ?? (members.error && ['Tụi mình chưa tải được danh sách để chọn người giữ liên lạc.'])} />
        </label>
        <label className={labelClass}>
          <span>
            Ghi chú chung <span className="font-normal text-muted">(nếu có)</span>
          </span>
          <textarea name="note" className={`${inputClass} min-h-[104px] resize-y`} maxLength={500} value={values.note} onChange={(event) => set('note', event.target.value)} aria-invalid={!!errors.fields.note} readOnly={pending} />
          <FieldError messages={errors.fields.note} />
        </label>
      </div>
      <div className="admin-actions">
        {onBack ? (
          <Button type="button" variant="text" disabled={pending} onClick={onBack}>
            Quay lại
          </Button>
        ) : (
          <ModalCloseButton variant="text" disabled={pending}>
            Quay lại
          </ModalCloseButton>
        )}
        <Button type="submit" disabled={pending}>
          <Icon name="check" className="text-[20px]" />
          {pending ? 'Đang lưu…' : 'Lưu'}
        </Button>
      </div>
    </form>
  )
}
