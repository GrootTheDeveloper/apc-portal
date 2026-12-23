import { type FormEvent, useMemo, useState } from 'react'

import { ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api, type Page } from '../../../lib/api'
import { departmentLabel, shortName } from '../../portal/feed/text'
import { vnDate } from '../accounts/accountTypes'
import { phoneText } from '../../portal/members/types'
import { DepartmentPills } from './DepartmentPills'
import type { MemberDetail, MemberListItem } from './members.types'

type Values = Record<'fullName' | 'studentId' | 'faculty' | 'major' | 'className' | 'cohort' | 'phoneNumber' | 'email' | 'joinedAt' | 'mentorId' | 'departmentId', string>

const TEXT_FIELDS = [
  { name: 'fullName', label: 'Họ và tên', type: 'text' },
  { name: 'studentId', label: 'MSSV', type: 'text' },
  { name: 'faculty', label: 'Khoa', type: 'text' },
  { name: 'major', label: 'Ngành', type: 'text' },
  { name: 'className', label: 'Lớp', type: 'text' },
  { name: 'cohort', label: 'Khóa', type: 'text' },
  { name: 'phoneNumber', label: 'Số Zalo', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'joinedAt', label: 'Ngày vào CLB', type: 'date' },
] as const

type Props = {
  detail: MemberDetail
  departments: readonly { id: string; name: string }[]
  onSaved: () => void
  /** 409: có người vừa sửa, tải lại bản mới */
  onReload: () => void
}

/** Sửa hồ sơ một bạn; chỉ gửi những ô đã đổi. Tạm nghỉ, rời CLB là việc khác, nằm ở nút Thao tác của hồ sơ. */
export function MemberEditForm({ detail: { profile, organization }, departments, onSaved, onReload }: Props) {
  const [initial] = useState<Values>({
    fullName: profile.fullName,
    studentId: profile.studentId ?? '',
    faculty: profile.faculty ?? '',
    major: profile.major ?? '',
    className: profile.className ?? '',
    cohort: profile.cohort ?? '',
    phoneNumber: phoneText(profile.phoneNumber ?? ''),
    email: profile.email ?? '',
    joinedAt: profile.joinedAt ? vnDate(profile.joinedAt) : '',
    mentorId: profile.mentor?.id ?? '',
    departmentId: organization.department?.id ?? '',
  })
  const [values, setValues] = useState(initial)
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const set = (name: keyof Values, value: string) => setValues((current) => ({ ...current, [name]: value }))
  const changed = (Object.keys(values) as (keyof Values)[]).filter((name) => values[name].trim() !== initial[name])
  useUnsaved((changed.length > 0 || reason !== '') && !pending)

  const search = useMemo(() => ({ method: 'POST' as const, body: { status: 'ACTIVE', sort: 'name', pageSize: 1000 } }), [])
  const members = useApi<Page<MemberListItem>>('/admin/members/search', search)
  // Người kèm đang có luôn nằm trong ô chọn, kể cả khi bạn ấy vừa tạm nghỉ.
  const mentors = [...(profile.mentor ? [profile.mentor] : []), ...(members.data?.items ?? []).filter(({ id }) => id !== profile.id && id !== profile.mentor?.id)]
  const managed = organization.roles.find((role) => role.role === 'DEPARTMENT_MANAGER' && role.status === 'ACTIVE' && role.departmentId === initial.departmentId)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (changed.length === 0) return errors.reject({ form: ['Bạn chưa đổi thông tin nào.'] })
    // Ô chọn và ô ngày để trống là bỏ; ô chữ thì gửi chuỗi trống để API báo nếu ô đó bắt buộc.
    const changes = Object.fromEntries(changed.map((field) => [field, values[field].trim() || (['mentorId', 'departmentId', 'joinedAt'].includes(field) ? null : '')]))
    setPending(true)
    try {
      await api(`/admin/members/${profile.id}`, { method: 'PATCH', body: { ...changes, reason, updatedAt: profile.updatedAt } })
      onSaved()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate>
      {errors.message && (
        <div role="alert" className="admin-note admin-note-red flex flex-wrap items-center gap-y-2">
          {errors.message}
          {errors.stale && (
            <Button variant="outline" className="ml-auto" onClick={onReload}>
              Tải lại
            </Button>
          )}
        </div>
      )}
      <div className="admin-form px-2 pb-4">
        {TEXT_FIELDS.filter(({ name: field }) => field !== 'email' || profile.email !== null).map(({ name: field, label, type }) => (
          <label key={field} className={labelClass}>
            {label}
            <input name={field} type={type} autoComplete="off" className={inputClass} value={values[field]} onChange={(event) => set(field, event.target.value)} aria-invalid={!!errors.fields[field]} readOnly={pending} />
            <FieldError messages={errors.fields[field]} />
          </label>
        ))}
        <label className={`${labelClass} admin-wide`}>
          Người kèm
          <span className="text-[14.5px] font-normal text-muted">Người kèm bạn chọn sẽ hiển thị ở khu của người mới.</span>
          <select name="mentorId" className={inputClass} value={values.mentorId} onChange={(event) => set('mentorId', event.target.value)} aria-invalid={!!errors.fields.mentorId} disabled={pending}>
            <option value="">Chưa có, chọn một bạn</option>
            {mentors.map((mentor) => (
              <option key={mentor.id} value={mentor.id}>
                {mentor.fullName}
              </option>
            ))}
          </select>
          <FieldError messages={errors.fields.mentorId ?? (members.error && ['Tụi mình chưa tải được danh sách để chọn người kèm.'])} />
        </label>
        <DepartmentPills departments={departments} value={values.departmentId} onChange={(id) => set('departmentId', id)} messages={errors.fields.departmentId} disabled={pending} />
        {managed && (
          <p className="admin-wide -mt-1.5 flex items-center gap-2 font-bold text-[#6B4700]">
            <Icon name="info" className="text-[20px]" />
            {shortName(profile.fullName)} đang là trưởng {managed.department ? departmentLabel(managed.department.name) : 'ban'}, nếu bạn đổi ban thì bạn ấy sẽ thôi vai trò này.
          </p>
        )}
        <p className="admin-wide flex items-center gap-2 font-bold text-muted">
          <Icon name="info" className="text-[20px]" />
          Khi cần cập nhật tạm nghỉ, ra trường hay rời CLB, bạn vào Thao tác ở trang của bạn ấy.
        </p>
        <label className={`${labelClass} admin-wide`}>
          Lý do sửa
          <input name="reason" className={inputClass} maxLength={500} autoComplete="off" value={reason} onChange={(event) => setReason(event.target.value)} aria-invalid={!!errors.fields.reason} readOnly={pending} />
          <FieldError messages={errors.fields.reason} />
        </label>
      </div>
      <div className="admin-actions">
        <ModalCloseButton variant="text" disabled={pending}>
          Quay lại
        </ModalCloseButton>
        <Button type="submit" disabled={pending}>
          {pending ? 'Đang lưu…' : 'Lưu'}
        </Button>
      </div>
    </form>
  )
}
