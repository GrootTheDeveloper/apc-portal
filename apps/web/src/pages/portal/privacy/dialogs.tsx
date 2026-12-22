import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PasswordField } from '../../../components/PasswordField'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'

const FormMessage = ({ message }: { message: string | undefined }) =>
  message ? (
    <p role="alert" className="admin-note admin-note-red">
      {message}
    </p>
  ) : null

/** Hỏi lại mật khẩu rồi tải tệp dữ liệu của chính mình về máy. */
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const toast = useToast()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!password) return errors.reject({ password: ['Bạn nhập mật khẩu giúp tụi mình nhé.'] })
    setPending(true)
    try {
      const { filename, csv } = await api<{ filename: string; csv: string }>('/portal/me/data-export', { body: { password } })
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
      onClose()
      toast('Đã tải dữ liệu của bạn, bạn cất tệp cẩn thận nhé')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa tạo được tệp, bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal small title="Tải dữ liệu của tôi" onClose={onClose}>
      <form {...errors.form} onSubmit={submit} noValidate>
        <div className="grid gap-3.5 pb-3.5">
          <FormMessage message={errors.message} />
          <p>Bạn sẽ nhận một tệp CSV, mở được bằng Excel, gồm hồ sơ, các buổi đã tham gia, dự án, đơn tuyển và những lần bạn đồng ý. Mỗi ngày bạn tải được 3 lần.</p>
          <PasswordField label="Mật khẩu của bạn" name="password" autoComplete="current-password" value={password} onChange={setPassword} errors={errors.fields.password} />
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            <Icon name="download" className="text-[20px]" />
            {pending ? 'Đang tạo tệp' : 'Tải về'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

/** Báo một ảnh có mình mà mình muốn gỡ khỏi web hay fanpage. */
export function PhotoRemovalDialog({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { user } = useAuth()
  const [imageUrl, setImageUrl] = useState('')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const toast = useToast()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    try {
      await api('/portal/data-requests', { body: { type: 'PHOTO_REMOVAL', imageUrl, reason } })
      onClose()
      onSent()
      toast(user?.alumni ? 'Đã gửi, bạn theo dõi ở trang này nhé' : 'Đã gửi yêu cầu. Khi gỡ ảnh xong, tụi mình sẽ báo ở chuông thông báo')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa gửi được, bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal small title="Báo ảnh cần gỡ" onClose={onClose}>
      <form {...errors.form} onSubmit={submit} noValidate>
        <div className="grid gap-3.5 pb-3.5">
          <FormMessage message={errors.message} />
          <p>Bạn thấy ảnh có mình trên web hay fanpage mà không muốn để đó thì báo ở đây nhé, tụi mình gỡ trong vòng 15 ngày.</p>
          <label className={labelClass}>
            Link ảnh hoặc link bài đăng
            <input name="imageUrl" inputMode="url" autoComplete="off" placeholder="facebook.com/…" aria-invalid={!!errors.fields.imageUrl} value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} className={inputClass} />
            <FieldError messages={errors.fields.imageUrl} />
          </label>
          <label className={labelClass}>
            Bạn là ai trong ảnh
            <textarea name="reason" rows={3} maxLength={500} placeholder="Ví dụ: mình mặc áo vàng, đứng ngoài cùng bên trái" aria-invalid={!!errors.fields.reason} value={reason} onChange={(event) => setReason(event.target.value)} className={inputClass} />
            <FieldError messages={errors.fields.reason} />
          </label>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            {pending ? 'Đang gửi' : 'Gửi'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
