import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { Icon } from '../../../components/Icon'
import { inputClass } from '../../../components/formClass'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { safeHttpUrl } from '../../../lib/content'
import { awardYears, type ShowcaseItem } from './showcase'

const MAX_PHOTOS = 5
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1)
type Photo = { fileId: string; src: string }
type Props = { item: ShowcaseItem | null; onClose: () => void; onSaved: () => void }

/** Thêm hoặc sửa một giải tự thêm; gửi xong thì chờ Ban Chủ nhiệm xác nhận. */
export function AchievementDialog({ item, onClose, onSaved }: Props) {
  const errors = useFormErrors()
  const toast = useToast()
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const approved = item?.status === 'APPROVED'
  const [before] = useState<Photo[]>(() => (item?.proofs ?? []).map((proof) => ({ fileId: proof.fileId, src: `/api/portal/me/achievements/${item?.id}/proofs/${proof.id}?w=200` })))
  const [photos, setPhotos] = useState(before)
  const full = photos.length >= MAX_PHOTOS
  const years = awardYears()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()
    const [title, organizer, proofUrl] = [text('title'), text('organizer'), text('proofUrl')]
    const missing = {
      ...(!title && { title: ['Bạn điền tên giải giúp tụi mình nhé.'] }),
      ...(!organizer && { organizer: ['Bạn điền nơi tổ chức nhé.'] }),
      ...(proofUrl && !safeHttpUrl(proofUrl) && { proofUrl: ['Link cần bắt đầu bằng http:// hoặc https:// nhé.'] }),
    }
    if (Object.keys(missing).length > 0) return errors.reject(missing)
    setSending(true)
    errors.reset()
    try {
      const saved = await api<{ status: ShowcaseItem['status'] }>(item ? `/portal/me/achievements/${item.id}` : '/portal/me/achievements', {
        method: item ? 'PATCH' : 'POST',
        body: { title, organizer, year: Number(form.get('year')), month: Number(form.get('month')) || null, proofUrl: proofUrl || undefined, ...(photos !== before && { proofFileIds: photos.map((photo) => photo.fileId) }) },
      })
      toast(saved.status === 'APPROVED' ? 'Đã lưu thành tích' : 'Đã gửi để Ban Chủ nhiệm xác nhận')
      onSaved()
      onClose()
    } catch (caught) {
      errors.fail(caught)
      setSending(false)
    }
  }

  return (
    <AdminModal small title={item ? 'Sửa thành tích' : 'Thêm thành tích'} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-3.5 p-1 pb-4">
          {item?.reviewNote && <p className="admin-note admin-note-gold !mb-0">Lời nhắn của Ban Chủ nhiệm: {item.reviewNote}</p>}
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red !mb-0">
              {errors.message}
            </p>
          )}
          <label className="field-label flex flex-col">
            Tên giải
            <input name="title" className={inputClass} defaultValue={item?.title} maxLength={200} placeholder="Ví dụ: Giải Ba Olympic Tin học" aria-invalid={!!errors.fields.title} />
            <FieldError messages={errors.fields.title} />
          </label>
          <div className="grid grid-cols-2 items-start gap-3">
            <label className="field-label flex flex-col">
              Tháng
              <select name="month" className={inputClass} defaultValue={item?.month ?? ''} aria-invalid={!!errors.fields.month}>
                <option value="">Không nhớ</option>
                {MONTHS.map((month) => (
                  <option key={month} value={month}>
                    Tháng {month}
                  </option>
                ))}
              </select>
              <FieldError messages={errors.fields.month} />
            </label>
            <label className="field-label flex flex-col">
              Năm
              <select name="year" className={inputClass} defaultValue={item?.year ?? years[0]} aria-invalid={!!errors.fields.year}>
                {years.map((year) => (
                  <option key={year}>{year}</option>
                ))}
              </select>
              <FieldError messages={errors.fields.year} />
            </label>
          </div>
          <label className="field-label flex flex-col">
            Nơi tổ chức
            <input name="organizer" className={inputClass} defaultValue={item?.detail} maxLength={200} placeholder="Trường, CLB hoặc đơn vị" aria-invalid={!!errors.fields.organizer} />
            <FieldError messages={errors.fields.organizer} />
          </label>
          <div>
            <label htmlFor="proofUrl" className="field-label">
              Minh chứng <span className="font-semibold text-muted">(không bắt buộc)</span>
            </label>
            {/* Ô link và nút tải ảnh cạnh nhau; lỗi tải ảnh xuống dòng riêng, rộng cả hàng. */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 [&>div]:contents [&_[aria-live]]:col-span-2">
              <input id="proofUrl" name="proofUrl" type="url" className={inputClass} defaultValue={item?.proofUrl ?? ''} maxLength={500} placeholder="Dán link" aria-invalid={!!errors.fields.proofUrl} />
              <FileUpload
                compact
                purpose="ACHIEVEMENT_PROOF"
                label="Tải ảnh"
                max={MAX_PHOTOS - photos.length}
                disabled={sending || full}
                onBusy={setUploading}
                onUploaded={(fileId, file) => setPhotos((list) => [...list, { fileId, src: URL.createObjectURL(file) }].slice(0, MAX_PHOTOS))}
              />
            </div>
            <FieldError messages={errors.fields.proofUrl} />
            {photos.length > 0 && (
              <ul className="mt-2.5 flex flex-wrap gap-2.5">
                {photos.map((photo, index) => (
                  <li key={photo.fileId} className="relative">
                    <img src={photo.src} alt={`Ảnh minh chứng ${index + 1}`} className="h-20 w-20 rounded-[9px] bg-soft object-cover" />
                    <button
                      type="button"
                      aria-label={`Bỏ ảnh ${index + 1}`}
                      onClick={() => setPhotos((list) => list.filter((kept) => kept.fileId !== photo.fileId))}
                      className="absolute right-0 top-0 grid h-9 w-9 place-items-center rounded-bl-[9px] rounded-tr-[9px] bg-ink text-paper"
                    >
                      <Icon name="close" className="text-[19px]" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {full && <p className="mt-1.5 text-[15px] text-muted">Bạn đã tải đủ {MAX_PHOTOS} ảnh, muốn đổi thì bỏ bớt một ảnh nhé.</p>}
            {/* Lỗi nằm theo từng ảnh (proofFileIds.0) hoặc cả danh sách. */}
            <FieldError messages={Object.entries(errors.fields).find(([field]) => field.startsWith('proofFileIds'))?.[1]} />
          </div>
          <p className="admin-note !mb-0 !font-semibold">{approved
              ? 'Giải này đã được xác nhận. Nếu bạn chỉ thêm hay đổi tháng thì giải vẫn hiện như cũ. Nếu bạn đổi phần khác thì giải tạm ẩn cho tới khi Ban Chủ nhiệm xác nhận lại.'
              : 'Giải sẽ hiện trên trang công khai sau khi Ban Chủ nhiệm xác nhận.'}</p>
        </div>
        <div className="admin-actions">
          <ModalCloseButton>Hủy</ModalCloseButton>
          <Button type="submit" disabled={sending || uploading}>
            {sending ? 'Đang gửi…' : approved ? 'Lưu' : 'Gửi để xác nhận'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
