import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'

import { ApiError } from '../lib/api'
import { fieldErrors } from '../lib/formErrors'
import { Button } from './Button'
import { FieldError } from './FieldError'
import { inputClass, labelClass } from './formClass'
import { Icon } from './Icon'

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
  /** hộp của khách: nút đỏ đặc là giữ nguyên, việc khó gỡ nằm dưới; điện thoại thì hộp trồi từ đáy màn */
  keep?: boolean
  /** icon của nút xác nhận */
  confirmIcon?: string
  /** lối ra thứ ba, vd "Bỏ đi" cạnh "Lưu nháp" */
  other?: { label: string; onClick: () => void } | undefined
  /** lý do: bắt buộc (mặc định), không bắt buộc, hoặc không hỏi */
  reason?: 'required' | 'optional' | 'none'
  /** nhãn ô lý do khi cần hỏi cụ thể hơn (mặc định "Lý do") */
  reasonLabel?: string
  /** lý do điền sẵn cho việc hay gặp, người dùng sửa được */
  defaultReason?: string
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
 * khóa nút xác nhận và hiện nút "Tải lại" (`onReload`). Đang gửi thì Esc không đóng hộp, vì việc đã chạy và không dừng được. Mỗi lần mở hộp, lý do và lỗi cũ được xóa.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, title, description, confirmLabel, cancelLabel = 'Quay lại', danger = false, keep = false, confirmIcon, other, reason = 'required', reasonLabel = 'Lý do', defaultReason = '', incident, onConfirm, onClose, onReload } = props
  const ref = useRef<HTMLDialogElement>(null)
  const describeId = useId()
  const [values, setValues] = useState<ConfirmValues>({ reason: defaultReason })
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
      setValues({ reason: defaultReason })
      setError(null)
      dialog.showModal()
    }
    if (!open) closeDialog()
  }, [open, defaultReason])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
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
  /** hộp của khách và hộp ba lối ra chỉ có các nút ở dưới */
  const closable = !keep && !other
  return (
    <dialog
      ref={ref}
      role={danger || keep ? 'alertdialog' : undefined}
      aria-label={title}
      aria-describedby={describeId}
      onClose={() => {
        if (ownCloses.current > 0) ownCloses.current -= 1
        // Đang gửi mà trình duyệt tự đóng hộp (Esc hai lần, cử chỉ Lùi): mở lại, để người dùng không tưởng là đã hủy được.
        else if (pending) ref.current?.showModal()
        else onClose()
      }}
      onCancel={(event) => pending && event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
        event.preventDefault()
        if (!pending) dismiss()
      }}
      className={`confirm-dialog rounded-[14px] bg-paper p-0 text-ink backdrop:bg-ink/60 ${keep ? 'confirm-sheet w-[min(440px,calc(100vw-32px))]' : 'w-[min(560px,calc(100vw-32px))]'}`}
    >
      <form method="dialog" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 p-5">
        <h2 className={`text-balance font-display ${keep ? 'text-[29px] font-extrabold leading-[1.05]' : 'text-[24px] font-bold leading-tight'} ${closable ? 'confirm-title' : ''}`}>{title}</h2>
        <div id={describeId} className="text-[16px] leading-normal">{description}</div>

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
            <FieldError messages={fields.incidentId} />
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
            <FieldError messages={fields.reason} />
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

        {keep ? (
          <div className="grid gap-3">
            <Button type="button" onClick={dismiss} disabled={pending}>
              {cancelLabel}
            </Button>
            <Button type="submit" variant="danger" disabled={pending || !!error?.stale}>
              {confirmIcon && <Icon name={confirmIcon} />}
              {pending ? 'Đang xử lý…' : confirmLabel}
            </Button>
          </div>
        ) : (
          // Điện thoại: nút rộng hết hàng; phải xuống dòng thì nút chính nằm trên.
          <div className={`flex flex-wrap justify-end gap-2 max-sm:[&>button]:grow ${reason === 'required' ? '' : 'max-sm:flex-wrap-reverse'}`}>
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
              {confirmIcon && <Icon name={confirmIcon} className="text-[20px]" />}
              {pending ? 'Đang xử lý…' : confirmLabel}
            </Button>
          </div>
        )}
      </form>
      {/* Đứng cuối để con trỏ lúc mở hộp vẫn vào ô hoặc nút đầu tiên của nội dung. */}
      {closable && (
        <button type="button" onClick={dismiss} disabled={pending} aria-label="Đóng" className="confirm-close absolute right-2.5 top-2.5 grid size-11 place-items-center rounded-[9px] bg-soft text-ink hover:bg-apc-blue-pale">
          <Icon name="close" className="text-[24px]" />
        </button>
      )}
    </dialog>
  )
}
