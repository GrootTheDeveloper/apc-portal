import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import type { DataRequestType } from '../../../lib/dataRequests'

const PERSON = [
  { name: 'name', label: 'Họ và tên', type: 'text' },
  { name: 'phone', label: 'Số Zalo', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'studentId', label: 'MSSV', type: 'text' },
] as const

const TYPES: { value: DataRequestType; label: string }[] = [
  { value: 'EXPORT', label: 'Xem dữ liệu' },
  { value: 'CORRECTION', label: 'Sửa' },
  { value: 'DELETION', label: 'Xóa' },
  { value: 'STOP_CONTACT', label: 'Không liên hệ' },
  { value: 'PHOTO_REMOVAL', label: 'Gỡ ảnh' },
]

/** PAGE-MGT-DATA-04: ghi giúp yêu cầu của người nhắn từ ngoài, không có tài khoản. */
export function AdminDataRequestNewPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const errors = useFormErrors()
  const [type, setType] = useState<DataRequestType>('EXPORT')
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    setPending(true)
    try {
      await api('/admin/data-requests', { body: values })
      navigate('/admin/data-requests')
      toast(type === 'STOP_CONTACT' ? `Đã gắn nhãn đừng liên hệ cho ${values.name!.trim()}` : `Đã ghi yêu cầu của ${values.name!.trim()}`)
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa ghi được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  const { fields } = errors
  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate>
      <div className="grid gap-4 px-2 pb-4">
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red !mb-0">
            {errors.message}
          </p>
        )}
        <fieldset className="min-w-0">
          <legend className="text-[15.5px] font-extrabold">Người nhắn</legend>
          <p className="mb-2.5 text-[14.5px] text-muted">Bạn điền họ tên và ít nhất một ô còn lại, để tụi mình tìm đúng dữ liệu của bạn ấy.</p>
          <div className="admin-form">
            {PERSON.map(({ name, label, type: inputType }) => (
              <label key={name} className={labelClass}>
                {label}
                <input name={name} type={inputType} autoComplete="off" className={inputClass} aria-invalid={!!fields[name]} readOnly={pending} />
                <FieldError messages={fields[name]} />
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={pending} className="min-w-0">
          <legend className="mb-[5px] text-[15.5px] font-extrabold">Yêu cầu</legend>
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map(({ value, label }) => (
              <label
                key={value}
                className={`${pillClass(type === value)} relative cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue`}
              >
                <input type="radio" name="type" value={value} className="sr-only" checked={type === value} onChange={() => setType(value)} />
                {label}
              </label>
            ))}
          </div>
          <FieldError messages={fields.type} />
        </fieldset>
        {type === 'PHOTO_REMOVAL' && (
          <label className={labelClass}>
            Link bài có ảnh
            <span className="text-[14.5px] font-normal text-muted">Ô này chỉ hiện khi bạn chọn Gỡ ảnh.</span>
            <input name="imageUrl" inputMode="url" autoComplete="off" className={inputClass} aria-invalid={!!fields.imageUrl} readOnly={pending} />
            <FieldError messages={fields.imageUrl} />
          </label>
        )}
        <p className="admin-note admin-note-gold !mb-0 flex items-start gap-2.5">
          <Icon name="do_not_disturb_on" className="text-[20px]" />
          Nếu bạn chọn Không liên hệ, khách hoặc cựu thành viên đó sẽ được gắn nhãn ngay, không cần làm gì thêm.
        </p>
      </div>
      <div className="admin-actions">
        <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        <Button type="submit" disabled={pending}>
          <Icon name="check" className="text-[20px]" />
          {pending ? 'Đang ghi…' : 'Ghi lại'}
        </Button>
      </div>
    </form>
  )
}
