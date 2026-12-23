import { type FormEvent, useRef, useState } from 'react'

import { ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { MoneyInput } from '../../../components/MoneyInput'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api } from '../../../lib/api'
import { formatDayMonth, toVnDatetimeInput } from '../../../lib/format'
import { moneyInput, parseMoney } from '../../../lib/money'
import { FormMessage } from '../plan/PlanDialogs'
import type { LedgerEntry, LedgerEvent, LedgerKind } from './ledger'

const KINDS: { key: LedgerKind; label: string }[] = [
  { key: 'EXPENSE', label: 'Chi' },
  { key: 'INCOME', label: 'Thu' },
]
const today = () => toVnDatetimeInput(new Date()).slice(0, 10)

type EntryFormProps = {
  /** khoản đang sửa; trống là ghi khoản mới */
  entry?: LedgerEntry
  /** trống là đang tải hoặc tải lỗi */
  events: LedgerEvent[] | undefined
  /** gọi lại khi danh sách buổi tải lỗi */
  onRetryEvents?: (() => void) | undefined
  /** trong hộp thoại thì có hàng nút ở đáy; ngoài ra là ô ghi nhanh bên phải trang, ghi xong thì trống lại để ghi tiếp */
  modal?: boolean
  onSaved: (entry: LedgerEntry) => void
  onReload: () => void
  onArchive?: () => void
}

/** Ghi hoặc sửa một khoản thu, chi. */
export function EntryForm({ entry, events, onRetryEvents, modal = false, onSaved, onReload, onArchive }: EntryFormProps) {
  const errors = useFormErrors()
  const topRef = useRef<HTMLDivElement>(null)
  const [kind, setKind] = useState<LedgerKind>(entry?.kind ?? 'EXPENSE')
  const [amount, setAmount] = useState(entry ? moneyInput(String(entry.amount)) : '')
  const [title, setTitle] = useState(entry?.title ?? '')
  const [date, setDate] = useState(entry?.date ?? today)
  const [eventId, setEventId] = useState(entry?.event?.id ?? '')
  const [receiptId, setReceiptId] = useState<string>()
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  /** đổi số này thì ô ảnh trở lại trống */
  const [round, setRound] = useState(0)

  const dirty = entry
    ? kind !== entry.kind || parseMoney(amount) !== entry.amount || title !== entry.title || date !== entry.date || eventId !== (entry.event?.id ?? '') || !!receiptId
    : !!(amount || title || receiptId)
  useUnsaved(dirty && !saving)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || uploading) return
    setSaving(true)
    errors.reset()
    const body = { kind, amount: parseMoney(amount), title, date, eventId: eventId || null, ...(receiptId && kind === 'EXPENSE' && { receiptId }) }
    try {
      const saved = entry
        ? await api<LedgerEntry>(`/admin/ledger/${entry.id}`, { method: 'PATCH', body: { ...body, updatedAt: entry.updatedAt } })
        : await api<LedgerEntry>('/admin/ledger', { body })
      if (!modal) {
        // Giữ loại, ngày và buổi, vì thường ghi liền mấy hóa đơn của cùng một buổi.
        setAmount('')
        setTitle('')
        setReceiptId(undefined)
        setRound((count) => count + 1)
        topRef.current?.querySelector('input')?.focus()
      }
      onSaved(saved)
    } catch (caught) {
      errors.fail(caught)
    } finally {
      setSaving(false)
    }
  }

  // Buổi đã gắn mà nằm ngoài danh sách chọn thì vẫn hiện đúng tên.
  const missing = entry?.event && !events?.some(({ id }) => id === entry.event!.id) ? entry.event : null
  const submit = (
    <Button type="submit" className={modal ? '' : 'w-full'} disabled={saving || uploading}>
      <Icon name="check" className="text-[20px]" />
      {saving ? 'Đang ghi…' : entry ? 'Lưu' : 'Ghi vào sổ'}
    </Button>
  )
  return (
    <form {...errors.form} noValidate onSubmit={handleSubmit} className={modal ? '' : 'grid gap-[13px]'}>
      <div ref={topRef} className={`grid gap-[13px] ${modal ? 'pb-4' : ''}`}>
        <FormMessage errors={errors} onReload={onReload} />
        <div role="group" aria-label="Loại khoản" className="flex flex-wrap gap-1.5">
          {KINDS.map((item) => (
            <button key={item.key} type="button" aria-pressed={kind === item.key} className={pillClass(kind === item.key)} onClick={() => setKind(item.key)}>
              {item.label}
            </button>
          ))}
        </div>
        <label className={labelClass}>
          Số tiền
          <MoneyInput name="amount" value={amount} onChange={setAmount} placeholder="Ví dụ: 500.000" aria-invalid={!!errors.fields.amount} />
          <FieldError messages={errors.fields.amount} />
        </label>
        <label className={labelClass}>
          Tên khoản
          <input
            name="title"
            className={inputClass}
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={kind === 'EXPENSE' ? 'Ví dụ: Nước và bánh' : 'Ví dụ: Quỹ thành viên học kỳ 1'}
            aria-invalid={!!errors.fields.title}
          />
          <FieldError messages={errors.fields.title} />
        </label>
        <label className={labelClass}>
          {kind === 'EXPENSE' ? 'Ngày chi' : 'Ngày thu'}
          <input type="date" name="date" className={inputClass} max={today()} value={date} onChange={(event) => setDate(event.target.value)} aria-invalid={!!errors.fields.date} />
          <FieldError messages={errors.fields.date} />
        </label>
        <label className={labelClass}>
          <span>
            Sự kiện liên quan <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>
          </span>
          <select name="eventId" className={inputClass} value={eventId} onChange={(event) => setEventId(event.target.value)} aria-invalid={!!errors.fields.eventId}>
            <option value="">{events || onRetryEvents ? 'Không gắn với buổi nào' : 'Đang tải…'}</option>
            {missing && <option value={missing.id}>{missing.title}</option>}
            {events?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}, {formatDayMonth(item.startAt)}
              </option>
            ))}
          </select>
          <FieldError messages={errors.fields.eventId} />
        </label>
        {onRetryEvents && (
          <p role="alert" className="-mt-2 text-[15px] font-bold text-apc-red-deep">
            Tụi mình chưa tải được danh sách sự kiện.{' '}
            <button type="button" className="tap underline" onClick={onRetryEvents}>
              Thử lại
            </button>
          </p>
        )}
        {kind === 'EXPENSE' && (
          <div role="group" aria-label="Ảnh hóa đơn">
            <p className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 font-extrabold">
              Ảnh hóa đơn
              {entry?.hasReceipt && (
                <a href={`/api/admin/ledger/${entry.id}/receipt`} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center gap-1.5 text-apc-blue-deep underline underline-offset-4">
                  <Icon name="image" className="text-[19px]" />
                  Xem ảnh đang có
                </a>
              )}
            </p>
            <FileUpload
              key={round}
              purpose="RECEIPT"
              label={entry?.hasReceipt ? 'Thay bằng ảnh khác' : 'Chụp hoặc tải ảnh lên'}
              onUploaded={(id) => {
                setReceiptId(id)
                errors.edited('receiptId')
              }}
              onBusy={setUploading}
              disabled={saving}
            />
            <FieldError messages={errors.fields.receiptId} />
          </div>
        )}
      </div>
      {modal ? (
        <div className="admin-actions items-center">
          {onArchive && (
            <Button type="button" variant="text" className="mr-auto !text-apc-red-deep" disabled={saving} onClick={onArchive}>
              Bỏ khoản này
            </Button>
          )}
          <ModalCloseButton disabled={saving}>Quay lại</ModalCloseButton>
          {submit}
        </div>
      ) : (
        submit
      )}
    </form>
  )
}
