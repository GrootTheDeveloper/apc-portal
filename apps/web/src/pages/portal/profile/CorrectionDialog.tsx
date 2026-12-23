import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'

const TARGETS = ['Họ tên', 'MSSV', 'Khóa', 'Ban', 'Thông tin khác'] as const

/** Hộp gửi yêu cầu sửa phần hồ sơ mà mình không tự sửa được (MEM-02); Ban Chủ nhiệm nhận ở mục yêu cầu dữ liệu. */
export function CorrectionDialog({ onClose }: { onClose: () => void }) {
  const [target, setTarget] = useState<string>(TARGETS[0])
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const errors = useFormErrors()
  const toast = useToast()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    if (!value.trim()) return errors.reject({ value: ['Bạn ghi giúp tụi mình thông tin đúng nhé.'] })
    setSending(true)
    try {
      const reason = [`Mục cần sửa: ${target}`, `Thông tin đúng: ${value.trim()}`, ...(note.trim() ? [`Ghi chú: ${note.trim()}`] : [])].join('\n')
      await api('/portal/data-requests', { method: 'POST', body: { type: 'CORRECTION', scopes: ['PROFILE'], reason } })
      onClose()
      toast('Đã gửi yêu cầu, tụi mình sẽ sửa và báo lại cho bạn')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa gửi được yêu cầu, bạn thử lại nhé.')
      setSending(false)
    }
  }

  return (
    <AdminModal small title="Yêu cầu sửa thông tin" onClose={onClose}>
      <form {...errors.form} onSubmit={submit} noValidate>
        <div className="grid gap-3.5 pb-3.5">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red">
              {errors.message}
            </p>
          )}
          <p className="text-muted">Ban Chủ nhiệm sẽ xác minh rồi sửa giúp bạn, thường trong vài ngày.</p>
          <label className={labelClass}>
            Mục cần sửa
            <select name="target" value={target} onChange={(event) => setTarget(event.target.value)} className={inputClass}>
              {TARGETS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Thông tin đúng
            <input name="value" maxLength={200} autoComplete="off" aria-invalid={!!errors.fields.value} value={value} onChange={(event) => setValue(event.target.value)} className={inputClass} />
            <FieldError messages={errors.fields.value} />
          </label>
          <label className={labelClass}>
            <span>
              Ghi chú <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>
            </span>
            <input name="note" autoComplete="off" maxLength={500} placeholder="Ví dụ: mình nhập nhầm lúc đăng ký" value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} />
          </label>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={sending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={sending}>
            {sending ? 'Đang gửi' : 'Gửi'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
