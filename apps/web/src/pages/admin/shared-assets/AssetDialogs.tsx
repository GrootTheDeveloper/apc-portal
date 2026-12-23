import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { formatDate } from '../../../lib/format'
import { type FormErrors, FormMessage } from '../plan/PlanDialogs'
import type { SharedAsset, SharedAssets } from './assets'

type Common = { people: SharedAssets['people']; onClose: () => void; onDone: (message: string) => void; onReload: () => void }

export const PasswordNote = () => (
  <p className="flex items-center gap-2 font-bold">
    <Icon name="lock" className="text-[20px] text-apc-blue" />
    Bạn tránh ghi mật khẩu ở đây hay trong Drive nhé.
  </p>
)

function PersonField({ name, label, people, value, empty, errors }: { name: string; label: string; people: Common['people']; value: SharedAsset['holder']; empty: string; errors: FormErrors }) {
  // Người đã nghỉ sinh hoạt vẫn hiện đúng tên cho tới khi chọn người khác.
  const missing = value && !people.some(({ id }) => id === value.id) ? value : null
  return (
    <label className={labelClass}>
      {label}
      <select name={name} className={inputClass} defaultValue={value?.id ?? ''} aria-invalid={!!errors.fields[name]}>
        <option value="">{empty}</option>
        {missing && <option value={missing.id}>{missing.fullName}</option>}
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.fullName}
            {person.department && `, ${person.department}`}
          </option>
        ))}
      </select>
      <FieldError messages={errors.fields[name]} />
    </label>
  )
}

/** Thêm, sửa một món; chọn người dự phòng và gia hạn là cùng việc nhưng chỉ hỏi một ô. */
export function AssetDialog({ mode, asset, people, onClose, onDone, onReload, onArchive }: Common & { mode: 'new' | 'edit' | 'backup' | 'renew'; asset?: SharedAsset; onArchive?: () => void }) {
  const [saving, setSaving] = useState(false)
  const [expires, setExpires] = useState(mode === 'renew' || !!asset?.expiresOn)
  const errors = useFormErrors()
  const full = mode === 'new' || mode === 'edit'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim() || null
    const body = {
      ...(full && { name: text('name') ?? '', purpose: text('purpose'), address: text('address'), recovery: text('recovery'), holderId: text('holderId') }),
      ...(mode !== 'renew' && { backupId: text('backupId') }),
      ...(mode !== 'backup' && { expiresOn: expires ? (text('expiresOn') ?? '') : null }),
    }
    if (mode === 'backup' && !body.backupId) return errors.reject({ backupId: ['Bạn chọn một người giúp nhé.'] })
    setSaving(true)
    errors.reset()
    try {
      if (asset) await api(`/admin/shared-assets/${asset.id}`, { method: 'PATCH', body: { ...body, updatedAt: asset.updatedAt } })
      else await api('/admin/shared-assets', { body })
      const name = asset && !full ? asset.name : body.name
      onDone({ new: `Đã thêm “${name}”`, edit: `Đã lưu “${name}”`, backup: `Đã có người dự phòng cho “${name}”`, renew: `Đã ghi hạn mới của “${name}”` }[mode])
    } catch (caught) {
      errors.fail(caught)
      setSaving(false)
    }
  }

  const title = { new: 'Thêm đồ chung', edit: asset?.name ?? '', backup: `Người dự phòng cho ${asset?.name}`, renew: `Gia hạn ${asset?.name}` }[mode]
  return (
    <AdminModal small={!full} narrow={full} title={title} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={handleSubmit}>
        <div className="grid gap-4 pb-4">
          <FormMessage errors={errors} onReload={onReload} />
          {mode === 'backup' && <p className="text-muted">Khi người giữ bận hoặc rời CLB, bạn dự phòng sẽ vào thay được ngay.</p>}
          {mode === 'renew' && <p className="text-muted">Hạn đang ghi là {formatDate(asset!.expiresOn!)}. Bạn gia hạn xong rồi thì ghi ngày hết hạn mới ở đây nhé.</p>}
          {full && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>
                Tên
                <input name="name" className={inputClass} maxLength={120} defaultValue={asset?.name} placeholder="Ví dụ: Google Drive" aria-invalid={!!errors.fields.name} />
                <FieldError messages={errors.fields.name} />
              </label>
              <label className={labelClass}>
                Dùng để làm gì
                <input name="purpose" className={inputClass} maxLength={200} defaultValue={asset?.purpose ?? ''} placeholder="Ví dụ: Nơi lưu tệp chung" aria-invalid={!!errors.fields.purpose} />
                <FieldError messages={errors.fields.purpose} />
              </label>
              <PersonField name="holderId" label="Người giữ" people={people} value={asset?.holder ?? null} empty="Chưa có ai giữ" errors={errors} />
              <PersonField name="backupId" label="Dự phòng" people={people} value={asset?.backup ?? null} empty="Chưa có" errors={errors} />
            </div>
          )}
          {mode === 'backup' && <PersonField name="backupId" label="Dự phòng" people={people.filter(({ id }) => id !== asset?.holder?.id)} value={null} empty="Bạn chọn một người nhé" errors={errors} />}
          {full && (
            <>
              <label className={labelClass}>
                Địa chỉ
                <input name="address" className={inputClass} maxLength={500} defaultValue={asset?.address ?? ''} placeholder="Đường dẫn, hoặc chỗ cất" aria-invalid={!!errors.fields.address} />
                <FieldError messages={errors.fields.address} />
              </label>
              <label className={labelClass}>
                Cách lấy lại khi bị mất
                <textarea name="recovery" className={inputClass} rows={3} maxLength={2000} defaultValue={asset?.recovery ?? ''} aria-invalid={!!errors.fields.recovery} />
                <FieldError messages={errors.fields.recovery} />
              </label>
              <label className="flex min-h-11 items-center gap-2.5 font-bold">
                <input type="checkbox" checked={expires} onChange={(event) => setExpires(event.target.checked)} className="h-[21px] w-[21px] accent-apc-blue" />
                Món này có ngày hết hạn
              </label>
            </>
          )}
          {mode !== 'backup' && expires && (
            <label className={labelClass}>
              {mode === 'renew' ? 'Ngày hết hạn mới' : 'Ngày hết hạn'}
              <input type="date" name="expiresOn" className={inputClass} defaultValue={mode === 'renew' ? '' : (asset?.expiresOn ?? '')} aria-invalid={!!errors.fields.expiresOn} />
              <FieldError messages={errors.fields.expiresOn} />
            </label>
          )}
          {full && <PasswordNote />}
        </div>
        <div className="admin-actions items-center">
          {onArchive && (
            <Button type="button" variant="text" className="mr-auto" disabled={saving} onClick={onArchive}>
              Không dùng nữa
            </Button>
          )}
          <ModalCloseButton variant="text" disabled={saving}>
            Quay lại
          </ModalCloseButton>
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
