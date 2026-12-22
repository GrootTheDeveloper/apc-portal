import { type FormEvent, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { AdminPanel } from '../../../../components/AdminPanel'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api } from '../../../../lib/api'
import { fromVnDatetimeInput, toVnDatetimeInput } from '../../../../lib/format'
import type { OfficialLink, OrganizationProfile } from '../types'

export function AdminOrganizationProfilePage() {
  const { data, loading, error, reload } = useApi<OrganizationProfile>('/admin/organization/profile')

  return (
    <div >
      <h1 className="sr-only">Thông tin APC</h1>

      <div >
        <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
          {data && <ProfileForm initial={data} />}
        </AsyncState>
      </div>
    </div>
  )
}

type ProfileValues = Omit<OrganizationProfile, 'termEndsAt'> & { termEndsAtDate: string }

const toValues = ({ termEndsAt, ...profile }: OrganizationProfile): ProfileValues => ({
  ...profile,
  officialLinks: profile.officialLinks ?? [],
  termEndsAtDate: toVnDatetimeInput(termEndsAt).slice(0, 10),
})

function ProfileForm({ initial }: { initial: OrganizationProfile }) {
  const navigate = useNavigate()
  const location = useLocation()
  // Quay lại từ trang xem trước thì gõ tiếp đúng bản đang dở.
  const draft = (location.state as { draft?: ProfileValues } | null)?.draft

  const [saved, setSaved] = useState(() => toValues(initial))
  const [values, setValues] = useState(draft ?? saved)
  const { name, description, mission, contactEmail, fanpage, officialLinks, termEndsAtDate } = values
  const set = (patch: Partial<ProfileValues>) => setValues((current) => ({ ...current, ...patch }))

  const [saving, setSaving] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [done, setDone] = useState(false)
  const errors = useFormErrors()
  useUnsaved(!saving && !previewing && JSON.stringify(values) !== JSON.stringify(saved))

  function handleUpdateLink(index: number, patch: Partial<OfficialLink>) {
    set({ officialLinks: officialLinks.map((link, i) => (i === index ? { ...link, ...patch } : link)) })
  }

  function handleRemoveLink(index: number) {
    set({ officialLinks: officialLinks.filter((_, i) => i !== index) })
    errors.edited('officialLinks')
  }

  async function handlePreview() {
    setPreviewing(true)
    // Ghi bản đang gõ vào chính trang này trước khi đi, để cả nút Quay lại chỉnh sửa lẫn nút Lùi đều thấy lại.
    await navigate(location.pathname, { replace: true, state: { draft: values } })
    const { termEndsAtDate: _term, ...preview } = values
    await navigate('/about', { state: { draft: values, preview: { ...preview, officialLinks: officialLinks.filter((l) => l.label && l.url) } } })
    // Bấm Lùi thật nhanh thì trang này chưa kịp gỡ: trả lại để vẫn hỏi khi rời trang.
    setPreviewing(false)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Dòng liên kết bỏ trống cả hai ô thì bỏ; điền một nửa thì API báo thiếu ngay ở ô đó.
    const sending = { ...values, officialLinks: officialLinks.filter((l) => l.label.trim() || l.url.trim()) }
    setValues(sending)
    setSaving(true)
    setDone(false)

    try {
      const { termEndsAtDate: term, ...profile } = sending
      await api('/admin/organization/profile', {
        method: 'PUT',
        body: { ...profile, termEndsAt: term ? fromVnDatetimeInput(`${term}T23:59`) : null },
      })
      setSaved(sending)
      setDone(true)
      errors.reset()
      if (draft) await navigate(location.pathname, { replace: true, state: null })
    } catch (caught) {
      errors.fail(caught, 'Không thể lưu thông tin. Vui lòng kiểm tra lại.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminPanel><form {...errors.form} onSubmit={handleSubmit} noValidate>
      {errors.message && (
        <p role="alert" className="admin-note admin-note-red">
          {errors.message}
        </p>
      )}
      {done && !errors.message && (
        <p role="status" className="admin-note">
          Cập nhật thông tin APC thành công.
        </p>
      )}

      <div className="admin-body admin-form">
        <label className={labelClass}>
          <span>
            Tên câu lạc bộ <span className="text-apc-red">*</span>
          </span>
          <input
            className={inputClass}
            required
            name="name"
            aria-invalid={!!errors.fields.name}
            value={name}
            onChange={(e) => set({ name: e.target.value })}
          />
          <FieldError messages={errors.fields.name} />
        </label>

        <label className={labelClass}>
          <span>
            Mô tả giới thiệu <span className="text-apc-red">*</span>
          </span>
          <textarea
            className={`${inputClass} min-h-[100px]`}
            required
            rows={3}
            name="description"
            aria-invalid={!!errors.fields.description}
            value={description}
            onChange={(e) => set({ description: e.target.value })}
          />
          <FieldError messages={errors.fields.description} />
        </label>

        <label className={labelClass}>
          <span>
            Sứ mệnh <span className="text-apc-red">*</span>
          </span>
          <textarea
            className={`${inputClass} min-h-[100px]`}
            required
            rows={3}
            name="mission"
            aria-invalid={!!errors.fields.mission}
            value={mission}
            onChange={(e) => set({ mission: e.target.value })}
          />
          <FieldError messages={errors.fields.mission} />
        </label>

        <div className="admin-wide admin-form">
          <label className={labelClass}>
            <span>
              Email liên hệ công khai <span className="text-apc-red">*</span>
            </span>
            <input
              className={inputClass}
              required
              type="email"
              name="contactEmail"
              aria-invalid={!!errors.fields.contactEmail}
              value={contactEmail}
              onChange={(e) => set({ contactEmail: e.target.value })}
            />
            <FieldError messages={errors.fields.contactEmail} />
          </label>

          <label className={labelClass}>
            <span>
              Fanpage chính thức <span className="text-apc-red">*</span>
            </span>
            <input
              className={inputClass}
              placeholder="https://facebook.com/..."
              required
              type="url"
              name="fanpage"
              aria-invalid={!!errors.fields.fanpage}
              value={fanpage}
              onChange={(e) => set({ fanpage: e.target.value })}
            />
            <FieldError messages={errors.fields.fanpage} />
          </label>
        </div>

        <div className="admin-wide">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">Liên kết chính thức</h3>
              <p className="font-code text-sm text-ink/70">
                Các liên kết như UMTOJ, website trường (chỉ nhận URL http/https).
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => set({ officialLinks: [...officialLinks, { label: '', url: '' }] })}>
              + Thêm liên kết
            </Button>
          </div>

          {officialLinks.length === 0 ? (
            <p className="admin-note">
              Chưa có liên kết nào. Bấm &quot;Thêm liên kết&quot; để bổ sung.
            </p>
          ) : (
            <div className="space-y-3">
              {officialLinks.map((link, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-3">
                  <div className="min-w-[160px] flex-1">
                    <input
                      className={inputClass}
                      name={`officialLinks.${idx}.label`}
                      aria-label={`Tên liên kết ${idx + 1}`}
                      aria-invalid={!!errors.paths[`officialLinks.${idx}.label`]}
                      aria-describedby={`link-${idx}-label-error`}
                      placeholder="Tên liên kết (vd: UMT Online Judge)"
                      value={link.label}
                      onChange={(e) => handleUpdateLink(idx, { label: e.target.value })}
                    />
                    <FieldError id={`link-${idx}-label-error`} messages={errors.paths[`officialLinks.${idx}.label`]} />
                  </div>
                  <div className="min-w-[240px] flex-[2]">
                    <input
                      className={inputClass}
                      name={`officialLinks.${idx}.url`}
                      aria-label={`Đường dẫn của liên kết ${idx + 1}`}
                      aria-invalid={!!errors.paths[`officialLinks.${idx}.url`]}
                      aria-describedby={`link-${idx}-url-error`}
                      placeholder="https://..."
                      type="url"
                      value={link.url}
                      onChange={(e) => handleUpdateLink(idx, { url: e.target.value })}
                    />
                    <FieldError id={`link-${idx}-url-error`} messages={errors.paths[`officialLinks.${idx}.url`]} />
                  </div>
                  <button
                    className="btn btn-outline text-apc-red"
                    type="button"
                    onClick={() => handleRemoveLink(idx)}
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-wide">
          <label className={labelClass}>
            <span>Ngày kết thúc nhiệm kỳ Ban Chủ nhiệm</span>
            <p className="font-sans text-sm font-normal text-ink/75">
              Vai trò Ban Chủ nhiệm và Quản trị viên kỹ thuật không được dài hơn ngày này.
            </p>
            <input
              className={`${inputClass} max-w-xs`}
              type="date"
              value={termEndsAtDate}
              onChange={(e) => set({ termEndsAtDate: e.target.value })}
            />
          </label>
        </div>
      </div>

      <div className="admin-actions">
        <button
          className={buttonClass('outline')}
          type="button"
          onClick={() => void handlePreview()}
        >
          Xem trước trang Về APC
        </button>
        <Button disabled={saving} type="submit" variant="primary">
          {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
        </Button>
      </div>
    </form></AdminPanel>
  )
}
