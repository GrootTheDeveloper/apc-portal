import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { formatDate, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import type { OrganizationProfile } from '../organization/types'

const API = '/admin/organization/profile'

/** Ngày hết nhiệm kỳ: vai Ban Chủ nhiệm và kỹ thuật không được sống quá ngày này. Lưu là có hiệu lực ngay, không qua bản nháp. */
export function TermCard({ onSaved }: { onSaved: () => Promise<void> }) {
  const profile = useApi<OrganizationProfile>(API)
  const [editing, setEditing] = useState(false)
  if (!profile.data) return null
  const { termEndsAt } = profile.data
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--line)] px-[18px] py-3.5">
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="font-display text-[21px] font-bold leading-tight">Hết nhiệm kỳ</h2>
        <p className="mt-1 text-[15px] text-muted">{termEndsAt ? `Vai Ban Chủ nhiệm và kỹ thuật dừng ngày ${formatDate(termEndsAt)}. Khách không thấy phần này.` : 'Bạn đặt ngày này thì mới giao vai Ban Chủ nhiệm và kỹ thuật được.'}</p>
      </div>
      <Button type="button" variant="outline" onClick={() => setEditing(true)}>
        {termEndsAt ? 'Đổi ngày' : 'Đặt ngày'}
      </Button>
      {editing && (
        <TermDialog
          termEndsAt={termEndsAt}
          onClose={() => setEditing(false)}
          onSaved={() => {
            profile.reload()
            return onSaved()
          }}
        />
      )}
    </section>
  )
}

function TermDialog({ termEndsAt, onClose, onSaved }: { termEndsAt: string | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [day, setDay] = useState(toVnDatetimeInput(termEndsAt).slice(0, 10))
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const toast = useToast()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    try {
      // Tên, liên hệ có thể vừa được đưa lên web ngay trên trang này: lấy bản mới nhất rồi chỉ đổi ngày.
      const profile = await api<OrganizationProfile>(API)
      await api(API, { method: 'PUT', body: { ...profile, termEndsAt: day ? fromVnDatetimeInput(`${day}T23:59`) : null } })
      await onSaved()
      onClose()
      toast('Đã lưu ngày hết nhiệm kỳ')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được, bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <AdminModal small title="Hết nhiệm kỳ" onClose={onClose}>
      <form {...errors.form} onSubmit={submit} noValidate>
        <div className="grid gap-3.5 pb-4">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red">
              {errors.message}
            </p>
          )}
          <label className={labelClass}>
            Ngày cuối của nhiệm kỳ
            <input type="date" name="termEndsAt" value={day} aria-invalid={!!errors.fields.termEndsAt} onChange={(event) => setDay(event.target.value)} className={inputClass} />
            <FieldError messages={errors.fields.termEndsAt} />
          </label>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            {pending ? 'Đang lưu' : 'Lưu'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
