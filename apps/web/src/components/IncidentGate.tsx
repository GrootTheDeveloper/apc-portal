import { type FormEvent, type ReactNode, useState } from 'react'

import { Button } from './Button'
import { inputClass, labelClass } from './formClass'

/** Mã sự cố + lý do của quyền INCIDENT; chỉ gửi trong body, không đặt trên URL. */
export type IncidentAccess = { incidentId: string; reason: string }

/**
 * Form của quyền INCIDENT (README kế hoạch §7.2): nhập mã sự cố và lý do trước khi tải dữ liệu.
 * Mỗi lần tải ghi nhật ký bảo mật; sai dạng mã thì API trả 422 và trang gọi hiện lại form kèm lỗi (`error`).
 */
export function IncidentGate({ onSubmit, error, submitLabel, children }: {
  onSubmit: (access: IncidentAccess) => void
  error?: string
  submitLabel: string
  /** giải thích xem được gì và khi nào */
  children: ReactNode
}) {
  const [incidentId, setIncidentId] = useState('')
  const [reason, setReason] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit({ incidentId: incidentId.trim(), reason: reason.trim() })
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 flex max-w-xl flex-col gap-5 rounded-2xl bg-soft p-6">
      <p className="text-[16px] leading-relaxed text-muted">
        {children}
      </p>
      <label className={labelClass}>
        mã sự cố
        <input className={inputClass} placeholder="INC-20261027-01" pattern="\s*INC-\d{8}-\d{2}\s*" title="Mã sự cố có dạng INC-YYYYMMDD-NN." value={incidentId} onChange={(event) => setIncidentId(event.target.value)} required />
      </label>
      <label className={labelClass}>
        lý do
        <textarea className={`${inputClass} min-h-24 resize-y`} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} required />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-apc-red/10 px-4 py-3 text-[15px] font-bold text-apc-red">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={incidentId.trim() === '' || reason.trim().length < 3}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
