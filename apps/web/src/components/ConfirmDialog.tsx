import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'

import { ApiError } from '../lib/api'
import { fieldErrors } from '../lib/formErrors'
import { Button } from './Button'
import { inputClass, labelClass } from './formClass'

export type ConfirmValues = { reason: string; incidentId?: string }

type ConfirmDialogProps = {
  open: boolean
  title: string
  /** nêu rõ đối tượng và ảnh hưởng của hành động (STATE-07) */
  description: ReactNode
  confirmLabel: string
  /** nhãn nút thôi không làm, khi "Quay lại" không hợp nghĩa ("Giữ lại", hoặc "Để sau" khi việc còn được nhắc lại) */
  cancelLabel?: string
  /** việc khó gỡ: nút xác nhận viền đỏ, trình đọc màn hình đọc hộp như một cảnh báo */
  danger?: boolean
  /** lối ra thứ ba, vd "Bỏ đi" cạnh "Lưu nháp" */
  other?: { label: string; onClick: () => void } | undefined
  /** lý do: bắt buộc (mặc định), không bắt buộc, hoặc không hỏi */
  reason?: 'required' | 'optional' | 'none'
  /** nhãn ô lý do khi cần hỏi cụ thể hơn (mặc định "Lý do") */
  reasonLabel?: string
  /** mã sự cố INC-YYYYMMDD-NN cho quyền INCIDENT */
  incident?: 'required' | 'optional'
  onConfirm: (values: ConfirmValues) => Promise<void>
  onClose: () => void
  /** 409 — dữ liệu vừa bị người khác sửa (STATE-09): hộp hiện nút "Tải lại", bấm thì đóng hộp rồi gọi hàm này */
  onReload?: () => void
}

/**
 * Hộp xác nhận cho hành động nhạy cảm (khóa, hủy, lưu trữ, chốt…): nêu đối tượng, ảnh hưởng, hỏi lý do.
 * `onConfirm` xong không lỗi thì hộp tự đóng và gọi `onClose`, nơi dùng không phải tự đóng.
 * KHÔNG đặt bên trong một <form> khác: trình duyệt bỏ form lồng nhau nên nút xác nhận sẽ không gửi gì.
 * Lỗi API (422 theo ô, 403) hiện ngay trong hộp, giữ nguyên dữ liệu đã nhập. 409 (dữ liệu đã đổi, STATE-09) thì
 * khóa nút xác nhận và hiện nút "Tải lại" (`onReload`). Mỗi lần mở hộp, lý do và lỗi cũ được xóa.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, title, description, confirmLabel, cancelLabel = 'Quay lại', danger = false, other, reason = 'required', reasonLabel = 'Lý do', incident, onConfirm, onClose, onReload } = props
  const ref = useRef<HTMLDialogElement>(null)
  const [values, setValues] = useState<ConfirmValues>({ reason: '' })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ message: string; fields: Record<string, string[]>; stale: boolean } | null>(null)
  // Sự kiện `close` của trình duyệt tới trễ một nhịp. Tự đóng thì báo nơi dùng ngay và bỏ qua sự kiện đó, nếu không nó sẽ
  // tắt nhầm hộp vừa được mở lại (bấm Esc, Lùi liên tiếp).
  const ownCloses = useRef(0)

  function closeDialog() {
    if (!ref.current?.open) return
    ownCloses.current += 1
    ref.current.close()
  }

  function dismiss() {
    closeDialog()
    onClose()
  }

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      // Mở lại sau khi bấm Quay lại: không giữ lý do, mã sự cố và lỗi của lần trước.
      setValues({ reason: '' })
      setError(null)
      dialog.showModal()
    }
    if (!open) closeDialog()
  }, [open])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      await onConfirm({ reason: values.reason.trim(), ...(values.incidentId ? { incidentId: values.incidentId.trim() } : {}) })
      dismiss()
    } catch (caught) {
      const fields = fieldErrors(caught)
      // Lỗi của ô nằm ngoài hộp (vd chọn ban trong phần mô tả) gộp vào dòng thông báo chung.
      const others = Object.entries(fields)
        .filter(([field]) => field !== 'reason' && field !== 'incidentId')
        .flatMap(([, messages]) => messages)
      const stale = caught instanceof ApiError && caught.status === 409
      const message =
        caught instanceof ApiError && caught.status !== 422
          ? caught.message
          : others.length > 0
            ? others.join(' ')
            : 'Bạn kiểm tra lại các ô được đánh dấu giúp tụi mình nhé.'
      setError({ message, fields, stale })
    } finally {
      setPending(false)
    }
  }

  const fields = error?.fields ?? {}
  return (
    <dialog
      ref={ref}
      role={danger ? 'alertdialog' : undefined}
      aria-label={title}
      onClose={() => {
        if (ownCloses.current > 0) ownCloses.current -= 1
        else onClose()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
        event.preventDefault()
        dismiss()
      }}
      className="confirm-dialog w-[min(560px,calc(100vw-32px))] rounded-[14px] bg-paper p-0 text-ink backdrop:bg-ink/60"
    >
      <form method="dialog" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 p-5">
        <h2 className="font-display text-[24px] font-bold leading-tight">{title}</h2>
        <div className="text-[16px] leading-normal">{description}</div>

        {incident && (
          <label className={labelClass}>
            Mã sự cố {incident === 'optional' && '(nếu có)'}
            <input
              className={inputClass}
              placeholder="INC-20261027-01"
              value={values.incidentId ?? ''}
              onChange={(event) => setValues((current) => ({ ...current, incidentId: event.target.value }))}
              aria-invalid={!!fields.incidentId}
              required={incident === 'required'}
            />
            {fields.incidentId?.map((message) => (
              <span key={message} className="font-body text-[15px] text-apc-red">
                {message}
              </span>
            ))}
          </label>
        )}

        {reason !== 'none' && (
          <label className={labelClass}>
            {reasonLabel} {reason === 'optional' && '(nếu có)'}
            <textarea
              className={`${inputClass} min-h-24 resize-y`}
              value={values.reason}
              maxLength={500}
              onChange={(event) => setValues((current) => ({ ...current, reason: event.target.value }))}
              aria-invalid={!!fields.reason}
              required={reason === 'required'}
            />
            {fields.reason?.map((message) => (
              <span key={message} className="font-body text-[15px] text-apc-red">
                {message}
              </span>
            ))}
          </label>
        )}

        {error && (
          <div role="alert" className="flex flex-col gap-3 rounded-xl bg-apc-red/10 px-4 py-3 text-[15px] font-bold text-apc-red">
            <p>{error.message}</p>
            {error.stale && onReload && (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    dismiss()
                    onReload()
                  }}
                >
                  Tải lại
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          {other && (
            <Button type="button" variant="text" onClick={other.onClick} disabled={pending}>
              {other.label}
            </Button>
          )}
          {/* Nút xám thì nói vì sao. */}
          {reason === 'required' && values.reason.trim() === '' && <p className="mr-auto self-center text-[15px] text-muted max-sm:w-full">Bạn điền lý do để tiếp tục nhé.</p>}
          <Button type="button" variant="outline" onClick={dismiss} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={danger ? 'danger' : 'primary'}
            disabled={pending || !!error?.stale || (reason === 'required' && values.reason.trim().length === 0)}
          >
            {pending ? 'Đang xử lý…' : confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
