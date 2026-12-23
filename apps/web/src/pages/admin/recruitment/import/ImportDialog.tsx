import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'

import { AdminModal, ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { FilterSelect } from '../../../../components/FilterSelect'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { TableCard, TableDrop } from '../../../../components/TableDrop'
import { useApi } from '../../../../hooks/useApi'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { formatDayMonth, formatTime } from '../../../../lib/format'
import { columnLinkClass } from '../board'
import { COLUMN_LABELS, type ImportColumn, missingFields, pickColumn } from './importColumns'

type Table = { name: string; text: string; headers: string[]; rowCount: number; columns: ImportColumn[] }
type DateOrder = 'DMY' | 'MDY'
type Preview = {
  total: number
  ready: number
  duplicates: number
  missingPhone: number
  skipped: number
  /** `error`: đơn này không được nhập; `check`: vẫn ổn nhưng nên xem lại */
  notes: { name: string; note: string; result: string; tone: 'error' | 'check' }[]
  dates: { order: DateOrder; /** chắc chắn đọc đúng ngày và tháng */ sure: boolean; from: string | null; to: string | null }
}
type ImportState = { importedAt: string | null; cleaned: { at: string; by: string | null } | null }

const messageOf = (caught: unknown) => (caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')

type Props = { roundId: string; onImported: () => void; onClose: () => void }

/** Nhập đơn từ tệp của biểu mẫu ngoài: ghép cột, xem trước, rồi nhập. Chưa bấm Nhập thì chưa ghi gì. */
export function ImportDialog({ roundId, onImported, onClose }: Props) {
  return (
    <AdminModal narrow title="Nhập đơn từ Forms" onClose={onClose}>
      <ImportSteps roundId={roundId} onImported={onImported} />
    </AdminModal>
  )
}

function ImportSteps({ roundId, onImported }: Omit<Props, 'onClose'>) {
  const path = `/admin/recruitment/${roundId}/import`
  const state = useApi<ImportState>(path)
  const [table, setTable] = useState<Table | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [imported, setImported] = useState<number | null>(null)
  const [busy, setBusy] = useState<'reading' | 'checking' | 'saving' | null>(null)
  const [error, setError] = useState('')
  useUnsaved(table !== null && imported === null && busy !== 'saving')

  const step = imported !== null ? 3 : preview ? 2 : 1
  const missing = table ? missingFields(table.columns) : []

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    if (busy) return
    setBusy(kind)
    setError('')
    try {
      await action()
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(null)
    }
  }

  const read = (name: string, text: string) => run('reading', async () => setTable({ name, text, ...(await api<Omit<Table, 'name' | 'text'>>(`${path}/validate`, { body: { text } })) }))

  const check = async (dateOrder?: DateOrder) =>
    setPreview(await api<Preview>(`${path}/validate`, { body: { text: table!.text, columns: table!.columns, ...(dateOrder ? { dateOrder } : {}) } }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!table || missing.length > 0) return
    if (!preview) return run('checking', () => check())
    if (preview.ready === 0) return
    await run('saving', async () => {
      const dateOrder = preview.dates.order
      try {
        const result = await api<{ imported: number }>(`${path}/commit`, { body: { text: table.text, columns: table.columns, dateOrder, expected: preview.ready } })
        setImported(result.imported)
        onImported()
      } catch (caught) {
        // Vừa có bạn nộp đơn trên web, nên số đơn đã xem trước không còn đúng.
        if (caught instanceof ApiError && caught.status === 409) await check(dateOrder)
        throw caught
      }
    })
  }

  if (imported !== null) return <Done count={imported} path={path} />
  return (
    <form noValidate aria-busy={busy !== null} onSubmit={submit}>
      <ModalTitle>{preview ? 'Kiểm tra trước khi nhập' : 'Nhập đơn từ Forms'}</ModalTitle>
      <div className="px-2 pb-4">
        <StepBar step={step} />
        {error && (
          <p role="alert" className="admin-note admin-note-red">
            {error}
          </p>
        )}
        {!table ? (
          <div className="grid gap-3.5">
            {state.data?.importedAt && !state.data.cleaned && (
              <div>
                <p className="mb-2 font-bold">Đợt này đã nhập đơn từ tệp ngày {formatDayMonth(state.data.importedAt)}.</p>
                <CleanupBox path={path} />
              </div>
            )}
            <TableDrop
              busy={busy === 'reading'}
              hint="Bạn chép luôn dòng tên cột. Bảng cần có họ tên, email trường, MSSV, ngày nộp và lời đồng ý của từng bạn."
              onTable={(name, text) => void read(name, text)}
              onError={setError}
            />
          </div>
        ) : preview ? (
          <Check preview={preview} busy={busy !== null} onOrder={(order) => void run('checking', () => check(order))} />
        ) : (
          <>
            <TableCard name={table.name} note={`Tải từ Microsoft Forms, gồm ${table.rowCount} đơn`} disabled={busy !== null} onChange={() => setTable(null)} />
            <Columns table={table} disabled={busy !== null} onChange={(columns) => setTable({ ...table, columns })} />
            {missing.length > 0 && (
              <p id="import-missing" role="status" className="mt-3 font-bold text-[#6b4700]">
                Bạn chọn thêm cột cho ô {missing.join(', ')} rồi xem trước nhé.
              </p>
            )}
          </>
        )}
      </div>
      <div className="admin-actions">
        {preview ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => {
                setPreview(null)
                setError('')
              }}
            >
              Ghép lại cột
            </Button>
            <Button type="submit" disabled={busy !== null || preview.ready === 0}>
              <Icon name="upload_file" className="text-[20px]" />
              {busy === 'saving' ? 'Đang nhập…' : preview.ready === 0 ? 'Chưa có đơn để nhập' : `Nhập ${preview.ready} đơn`}
            </Button>
          </>
        ) : (
          <>
            <ModalCloseButton>Quay lại</ModalCloseButton>
            {table && (
              <Button type="submit" disabled={busy !== null || missing.length > 0} aria-describedby={missing.length > 0 ? 'import-missing' : undefined}>
                {busy === 'checking' ? 'Đang kiểm tra…' : 'Xem trước'}
                <Icon name="arrow_forward" className="text-[20px]" />
              </Button>
            )}
          </>
        )}
      </div>
    </form>
  )
}

/** Thanh ba bước. Sang bước mới thì con trỏ về đây, vì nút vừa bấm đã biến mất. */
function StepBar({ step }: { step: 1 | 2 | 3 }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const seen = useRef(step === 3 ? 0 : step)
  useEffect(() => {
    if (seen.current !== step) ref.current?.focus()
    seen.current = step
  }, [step])
  return (
    <p ref={ref} tabIndex={-1} className="mb-3.5 flex gap-1.5 outline-none">
      <span className="sr-only">Bước {step} trên 3</span>
      {[1, 2, 3].map((item) => (
        <span key={item} aria-hidden className={`h-[7px] flex-1 rounded-full ${item <= step ? 'bg-apc-blue' : 'bg-[#dde4ee]'}`} />
      ))}
    </p>
  )
}

const COLUMN_TONES: Partial<Record<ImportColumn, string>> = {
  extra: '!bg-apc-gold-pale !text-ink shadow-[inset_0_0_0_2px_#F0A202]',
  skip: '!bg-soft !text-muted',
}

function Columns({ table, disabled, onChange }: { table: Table; disabled: boolean; onChange: (columns: ImportColumn[]) => void }) {
  return (
    <>
      <div aria-hidden className="mt-3 flex justify-between pb-1.5 text-[14.5px] font-extrabold uppercase text-muted">
        <span>Cột trong tệp</span>
        <span className="w-[190px] sm:w-[250px]">Ghép vào ô</span>
      </div>
      <ul>
        {table.headers.map((header, index) => {
          const name = header || `Cột ${index + 1}`
          const column = table.columns[index]!
          return (
            <li key={index} className="flex items-center gap-3 border-t border-[var(--line)] py-1">
              <span className="line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
              <Icon name="arrow_forward" className="text-[20px] text-[#9fb0c6]" />
              <span className="w-[190px] shrink-0 sm:w-[250px] [&_select]:flex-1">
                <FilterSelect label={`Ghép cột “${name}” vào ô`} value={column} disabled={disabled} className={`w-full ${COLUMN_TONES[column] ?? ''}`} onChange={(next) => onChange(pickColumn(table.columns, index, next as ImportColumn))}>
                  {Object.entries(COLUMN_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </FilterSelect>
              </span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

const FIRST_NOTES = 6
const ORDERS: Record<DateOrder, { label: string; other: DateOrder }> = {
  DMY: { label: 'ngày đứng trước tháng', other: 'MDY' },
  MDY: { label: 'tháng đứng trước ngày', other: 'DMY' },
}

function Check({ preview, busy, onOrder }: { preview: Preview; busy: boolean; onOrder: (order: DateOrder) => void }) {
  const [open, setOpen] = useState(false)
  const { notes, dates } = preview
  const counts = [
    { value: preview.duplicates, label: 'đơn trùng', tone: 'bg-apc-gold-pale' },
    { value: preview.missingPhone, label: 'thiếu số Zalo', tone: 'bg-apc-gold-pale' },
    { value: preview.skipped, label: 'không nhập được', tone: 'bg-apc-red-pale text-apc-red-deep' },
  ].filter(({ value }) => value > 0)
  return (
    <>
      <ul className="flex gap-2 max-sm:flex-wrap">
        <Count value={preview.ready} label="đơn sẽ được nhập" className="bg-apc-blue text-paper max-sm:basis-full" />
        {counts.map(({ value, label, tone }) => (
          <Count key={label} value={value} label={label} className={tone} />
        ))}
      </ul>
      {dates.from && dates.to && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3">
          <span>
            Ngày nộp từ <b>{formatDayMonth(dates.from)}</b> tới <b>{formatDayMonth(dates.to)}</b>
            {!dates.sure && `, tụi mình đang đọc ${ORDERS[dates.order].label}. Bạn xem có đúng không nhé.`}
          </span>
          {!dates.sure && (
            <button type="button" disabled={busy} className="min-h-11 font-extrabold text-apc-blue underline" onClick={() => onOrder(ORDERS[dates.order].other)}>
              Đổi sang {ORDERS[ORDERS[dates.order].other].label}
            </button>
          )}
        </p>
      )}
      {notes.length > 0 && (
        <>
          <h2 className="mb-2 mt-3.5 font-extrabold">Xem lại các đơn sau</h2>
          <ul>
            {(open ? notes : notes.slice(0, FIRST_NOTES)).map(({ name, note, result, tone }, index) => (
              <li key={index} className="flex items-center gap-2.5 border-t border-[var(--line)] py-2">
                <PersonAvatar name={name} size={36} />
                <span className="min-w-0 flex-1 leading-snug">
                  <b className="block [overflow-wrap:anywhere]">{name}</b>
                  <span className="text-[14.5px] text-muted [overflow-wrap:anywhere]">{note}</span>
                </span>
                <span className={`admin-badge !text-[14px] ${tone === 'error' ? 'admin-badge-red' : 'admin-badge-gold'}`}>{result}</span>
              </li>
            ))}
          </ul>
          {!open && notes.length > FIRST_NOTES && (
            <button type="button" className={columnLinkClass} onClick={() => setOpen(true)}>
              Xem {notes.length - FIRST_NOTES} đơn nữa
            </button>
          )}
        </>
      )}
      <p className="mt-3.5 flex gap-3 rounded-[10px] bg-soft px-3.5 py-3">
        <Icon name="verified_user" className="text-[20px] text-apc-blue" />
        <span>
          <b>Web giữ nguyên ngày nộp và lời đồng ý gốc</b> của từng bạn, đồng thời ghi nguồn là Microsoft Forms.
        </span>
      </p>
    </>
  )
}

function Count({ value, label, className }: { value: number; label: ReactNode; className: string }) {
  return (
    <li className={`min-w-0 flex-1 rounded-[10px] px-3 py-2.5 leading-tight ${className}`}>
      <b className="block font-display text-[30px] font-extrabold leading-none">{value}</b>
      <span className="text-[14.5px] font-extrabold">{label}</span>
    </li>
  )
}

function Done({ count, path }: { count: number; path: string }) {
  return (
    <div>
      <ModalTitle>Đã nhập xong</ModalTitle>
      <div className="px-2 pb-4">
        <StepBar step={3} />
        <div className="mb-4 text-center">
          <img src="/assets/mascot/song_ok.webp" alt="" width={387} height={420} className="mx-auto h-[170px] w-auto" />
          <h2 className="text-balance font-display text-[28px] font-extrabold leading-tight">Đã nhập {count} đơn thành công</h2>
          <p>Các đơn vừa nhập đang ở cột Đơn mới trong mục Xét đơn.</p>
        </div>
        <CleanupBox path={path} />
      </div>
      <div className="admin-actions">
        <ModalCloseButton variant="primary">
          Mở mục Xét đơn
          <Icon name="arrow_forward" className="text-[20px]" />
        </ModalCloseButton>
      </div>
    </div>
  )
}

/** Người nhập xác nhận đã xóa bản ở ngoài; web ghi lại ai đánh dấu, lúc nào. */
function CleanupBox({ path }: { path: string }) {
  const [cleaned, setCleaned] = useState<ImportState['cleaned']>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function mark() {
    if (sending || cleaned) return
    setSending(true)
    setError('')
    try {
      setCleaned((await api<ImportState>(`${path}/cleanup`, { body: {} })).cleaned)
    } catch (caught) {
      setError(messageOf(caught))
    }
    setSending(false)
  }

  return (
    <>
      <label className={`flex items-start gap-3 rounded-xl px-3.5 py-3 shadow-[inset_0_0_0_2px_#1568C9] ${cleaned ? '' : 'cursor-pointer'}`}>
        <input type="checkbox" checked={!!cleaned || sending} aria-disabled={!!cleaned} onChange={() => void mark()} className="mt-0.5 h-[22px] w-[22px] shrink-0 accent-apc-blue" />
        <span>
          <b className="block">Đã xóa biểu mẫu và tệp lưu bên ngoài</b>
          <span role="status" className="block text-[14.5px] text-muted">
            {cleaned ? `${cleaned.by ?? 'Bạn'} đã đánh dấu vào ${formatDayMonth(cleaned.at)} lúc ${formatTime(cleaned.at)}` : 'Bạn đánh dấu sau khi xóa xong nhé.'}
          </span>
        </span>
      </label>
      {error && (
        <p role="alert" className="mt-2 font-bold text-apc-red-deep">
          {error}
        </p>
      )}
      <p className="mt-2.5 text-[14.5px] text-muted">Vì đơn có số điện thoại và MSSV, tụi mình không nên lưu ở hai nơi. Bạn nhớ xóa cả tệp trong máy nhé.</p>
    </>
  )
}
