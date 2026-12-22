import { type FormEvent, useRef, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { formatDateTime, toVnDatetimeInput } from '../../../lib/format'
import { copyText } from '../../../lib/zalo'
import { type blanks, type Report, type ReportField, termLabel } from './report'

type CopyReportDialogProps = { period: string; text: string; missing: ReturnType<typeof blanks>; onFill: (field: ReportField) => void; onClose: () => void; onCopied: () => Promise<void> }

/** Nhắc các ô còn trống rồi chép; trình duyệt không cho chép thì bôi đen sẵn để chép tay. */
export function CopyReportDialog({ period, text, missing, onFill, onClose, onCopied }: CopyReportDialogProps) {
  const [saving, setSaving] = useState(false)
  const [byHand, setByHand] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)

  async function copy() {
    if (saving) return
    setSaving(true)
    if (byHand || (await copyText(text))) return onCopied()
    setByHand(true)
    setSaving(false)
    setTimeout(() => area.current?.select())
  }

  return (
    <AdminModal small title="Chép báo cáo gửi Khoa, Phòng CTSV" onClose={onClose}>
      {missing.length > 0 ? (
        <>
          <p>
            {period} hiện còn <b>{missing.length} ô trống</b>, bạn bấm để điền:
          </p>
          <ul className="mt-2.5 grid gap-1.5">
            {missing.map(({ field, label, part }) => (
              <li key={field}>
                <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-[9px] bg-apc-gold-pale px-3.5 text-left font-bold hover:bg-apc-gold-soft" onClick={() => onFill(field)}>
                  <Icon name="edit_note" className="text-[22px] text-[#6b4700]" />
                  <span className="flex-1">{label}</span>
                  <span className="text-[14.5px] text-[#6b4700]">{part}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-muted">Bạn vẫn có thể chép ngay, những ô chưa điền sẽ được để trống trong báo cáo.</p>
        </>
      ) : (
        <p>{period} đã điền đủ các ô. Bạn chép rồi dán vào email hoặc văn bản gửi Khoa nhé.</p>
      )}
      {byHand && (
        <div className="copy-message mt-3">
          <p role="status" className="!mb-2 !mt-0">
            Trình duyệt chưa cho tụi mình chép tự động. Báo cáo đã được bôi đen sẵn, bạn chép tay giúp nhé.
          </p>
          <textarea ref={area} readOnly aria-label="Nội dung báo cáo" value={text} rows={8} />
        </div>
      )}
      <div className="admin-actions mt-3">
        <ModalCloseButton disabled={saving}>{missing.length > 0 ? 'Quay lại để điền' : 'Quay lại'}</ModalCloseButton>
        <Button type="button" disabled={saving} onClick={copy}>
          <Icon name={byHand ? 'check' : 'content_copy'} className="text-[20px]" />
          {byHand ? 'Mình chép xong rồi' : 'Chép báo cáo'}
        </Button>
      </div>
    </AdminModal>
  )
}

export function CopiedReportDialog({ copied, onClose }: { copied: NonNullable<Report['copied']>; onClose: () => void }) {
  return (
    <AdminModal narrow title="Bản đã chép" onClose={onClose}>
      <p className="mb-2.5 text-muted">Đây là nguyên văn bản bạn chép lúc {formatDateTime(copied.at)}, số liệu sau đó có thể đã đổi.</p>
      <p className="whitespace-pre-wrap rounded-xl bg-soft px-4 py-3 [overflow-wrap:anywhere]">{copied.text}</p>
      <div className="admin-actions mt-3">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </AdminModal>
  )
}

const TARGETS = [
  { name: 'programs', label: 'Chương trình' },
  { name: 'visits', label: 'Lượt tham gia' },
  { name: 'members', label: 'Thành viên' },
  { name: 'posts', label: 'Bài viết' },
] as const
const TERM_STARTS = [
  { name: 'semester2StartsAt', term: 2 },
  { name: 'semester3StartsAt', term: 3 },
] as const

/** Chỉ tiêu cả năm và ngày bắt đầu học kỳ 2, 3 (học kỳ 1 luôn bắt đầu cùng năm học). */
export function TargetsDialog({ report, onClose, onDone }: { report: Report; onClose: () => void; onDone: () => void }) {
  const [saving, setSaving] = useState(false)
  const errors = useFormErrors()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    setSaving(true)
    errors.reset()
    try {
      await api(`/admin/years/${report.year}/targets`, {
        method: 'PATCH',
        body: {
          ...Object.fromEntries(TARGETS.map(({ name }) => [name, text(name) === '' ? null : Number(text(name))])),
          ...Object.fromEntries(TERM_STARTS.map(({ name }) => [name, text(name) || null])),
          updatedAt: report.yearUpdatedAt,
        },
      })
      onDone()
    } catch (caught) {
      errors.fail(caught)
      setSaving(false)
    }
  }

  return (
    <AdminModal small title="Sửa chỉ tiêu" onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={handleSubmit}>
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red">
            {errors.message}
          </p>
        )}
        <p className="mb-3">Chỉ tiêu tính cho cả năm học {yearLabel(report.year)}. Chỉ tiêu nào chưa có thì bạn cứ để trống.</p>
        <div className="grid gap-3 min-[420px]:grid-cols-2">
          {TARGETS.map(({ name, label }) => (
            <label key={name} className={labelClass}>
              {label}
              <input name={name} type="number" min={0} inputMode="numeric" className={inputClass} defaultValue={report.targets[name] ?? ''} aria-invalid={!!errors.fields[name]} />
              <FieldError messages={errors.fields[name]} />
            </label>
          ))}
          {TERM_STARTS.map(({ name, term }) => (
            <label key={name} className={labelClass}>
              {termLabel(term)} bắt đầu từ
              <input name={name} type="date" className={inputClass} defaultValue={toVnDatetimeInput(report[name]).slice(0, 10)} aria-invalid={!!errors.fields[name]} />
              <FieldError messages={errors.fields[name]} />
            </label>
          ))}
        </div>
        <p className="mt-2.5 text-muted">Học kỳ 1 bắt đầu cùng năm học, từ 01/09.</p>
        <div className="admin-actions mt-3">
          <ModalCloseButton disabled={saving}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu chỉ tiêu'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
