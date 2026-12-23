import { type FormEvent, useMemo, useRef, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { CopyMessage } from '../../../../components/CopyMessage'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { api } from '../../../../lib/api'
import { copyText } from '../../../../lib/zalo'
import { needsNoSeat } from '../eventForm'
import { inviteText } from '../eventText'
import type { AdminEvent } from '../types'

// Các hộp mở từ nút ba chấm của tab Giữ chỗ.

type CapacityProps = { event: AdminEvent; registered: number; onClose: () => void; onDone: (capacity: number) => void; onReload: () => void }

export function CapacityDialog({ event, registered, onClose, onDone, onReload }: CapacityProps) {
  const errors = useFormErrors()
  const [value, setValue] = useState(String(event.capacity ?? ''))
  const [pending, setPending] = useState(false)

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    const capacity = Number(value)
    if (!Number.isInteger(capacity) || capacity < Math.max(1, registered)) {
      return errors.reject({ capacity: [registered > 0 ? `Đã có ${registered} bạn giữ chỗ, nên cần ít nhất ${registered} chỗ.` : 'Bạn điền một số từ 1 trở lên nhé.'] })
    }
    errors.reset()
    setPending(true)
    try {
      await api(`/admin/events/${event.id}`, { method: 'PATCH', body: { capacity, updatedAt: event.updatedAt } })
      onDone(capacity)
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <AdminModal small title="Tăng số chỗ" onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-3 px-1 pb-4 sm:px-2">
          {errors.message && (
            <div role="alert" className="admin-note admin-note-red mb-0 flex flex-wrap items-center gap-2">
              {errors.message}
              {errors.stale && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    errors.reset()
                    onReload()
                  }}
                >
                  Tải lại
                </Button>
              )}
            </div>
          )}
          <label className={labelClass}>
            Số chỗ
            <input name="capacity" type="number" inputMode="numeric" min={1} max={1_000_000} className={inputClass} aria-invalid={!!errors.fields.capacity} value={value} onChange={(changed) => setValue(changed.target.value)} />
            <FieldError messages={errors.fields.capacity} />
          </label>
          <p className="text-muted">Hiện có {registered} bạn đã giữ chỗ. Bạn xem phòng có đủ ghế trước khi tăng nhé.</p>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending || errors.stale}>
            {pending ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

export function GroupMessageDialog({ event, left, onClose }: { event: AdminEvent; left: number | null; onClose: () => void }) {
  const path = event.audience === 'PUBLIC' ? `/events/${event.slug}` : `/portal/events/${event.id}`
  const invite = inviteText(event, window.location.origin + path, !needsNoSeat(event))
  return (
    <AdminModal sheet title="Chép tin cho nhóm" onClose={onClose}>
      <div className="px-1 pb-4 sm:px-2">
        <CopyMessage text={left !== null && left > 0 ? `${invite}\nBuổi này còn ${left} chỗ nhé.` : invite} />
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </AdminModal>
  )
}

/** Email của danh sách đang lọc, chép một lần để dán vào ô Bcc. */
export function EmailsDialog({ eventId, filters, onClose }: { eventId: string; filters: Record<string, string>; onClose: () => void }) {
  const options = useMemo(() => ({ method: 'POST' as const, body: filters }), [filters])
  const { data, loading, error, reload } = useApi<{ emails: string[] }>(`/admin/events/${eventId}/registrations/emails`, options)
  const area = useRef<HTMLTextAreaElement>(null)
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  const emails = data?.emails ?? []

  async function copy() {
    const copied = await copyText(emails.join(', '))
    setResult(copied ? 'copied' : 'failed')
    if (!copied) area.current?.select()
  }

  return (
    <AdminModal sheet title="Chép email để dán vào Bcc" onClose={onClose}>
      <div className="px-1 pb-4 sm:px-2">
        <AsyncState loading={loading} error={error} empty={emails.length === 0} emptyText="Chưa có email nào trong danh sách này" onRetry={reload}>
          <div className="copy-message">
            <div>
              <b>{emails.length} email</b>
              <Button type="button" variant="blue" onClick={() => void copy()}>
                <Icon name={result === 'copied' ? 'check' : 'content_copy'} className="text-[20px]" />
                {result === 'copied' ? 'Đã chép' : 'Chép email'}
              </Button>
            </div>
            <textarea ref={area} readOnly aria-label="Danh sách email" rows={5} value={emails.join(', ')} />
            <p role="status">{result === 'failed' && 'Trình duyệt chưa cho tụi mình chép tự động. Danh sách đã được bôi đen sẵn, bạn chép tay giúp nhé.'}</p>
          </div>
          <p className="mt-3 text-muted">Bạn dán vào ô Bcc, đừng dán vào ô Tới, để mọi người không thấy email của nhau nhé.</p>
        </AsyncState>
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </AdminModal>
  )
}
