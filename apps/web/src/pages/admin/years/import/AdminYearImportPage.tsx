import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { CsvDropZone } from '../../../../components/CsvDropZone'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { yearLabel } from '../../../../lib/clubYear'
import { FormMessage } from '../../plan/PlanDialogs'
import type { YearRow } from '../types'
import { COLUMN_LABELS, groupRows, type ImportError, type ImportRow, pickableYears } from './yearImport'

type Table = { name: string; rows: ImportRow[]; errors: ImportError[] }
const messageOf = (caught: unknown) => (caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')

const Steps = ({ step }: { step: 1 | 2 }) => (
  <div className="grid grid-cols-2 gap-1.5" role="img" aria-label={`Bước ${step} trên 2`}>
    <span className="h-[7px] rounded-full bg-apc-blue" />
    <span className={`h-[7px] rounded-full ${step === 2 ? 'bg-apc-blue' : 'bg-[#d5dde8]'}`} />
  </div>
)

const MANUAL_FIELDS = [
  { name: 'chair', label: 'Chủ nhiệm', placeholder: 'Họ và tên', maxLength: 120, wide: true },
  { name: 'viceStanding', label: 'Phó Chủ nhiệm thường trực', placeholder: 'Họ và tên', maxLength: 120, wide: true },
  { name: 'viceAcademic', label: 'Phó Chủ nhiệm chuyên môn', placeholder: 'Họ và tên', maxLength: 120, wide: true },
  { name: 'members', label: 'Số thành viên', placeholder: 'Để trống nếu chưa rõ', maxLength: 40, wide: false },
  { name: 'visits', label: 'Lượt người tham gia', placeholder: 'Để trống nếu không nhớ', maxLength: 40, wide: false },
] as const

/** PAGE-MGT-YEAR-06: nhập một năm cũ từ tệp CSV hoặc gõ tay, mở thành hộp trên trang Các năm. */
export function AdminYearImportPage() {
  const years = useApi<{ current: number; items: YearRow[] }>('/admin/years')
  return (
    <AsyncState loading={years.loading} error={years.error} empty={false} onRetry={years.reload}>
      {years.data && <ImportSteps current={years.data.current} items={years.data.items} />}
    </AsyncState>
  )
}

function ImportSteps({ current, items }: { current: number; items: YearRow[] }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const [picks] = useState(() => pickableYears(items, current))
  const asked = Number(searchParams.get('year'))
  const [year, setYear] = useState(() => (asked >= 2000 && asked < current ? asked : (picks[0]?.year ?? current - 1)))
  const quick = picks.slice(0, 2)
  const [other, setOther] = useState(() => !quick.some((pick) => pick.year === year))
  const [manual, setManual] = useState(false)
  const [file, setFile] = useState<{ name: string; text: string }>()
  const [table, setTable] = useState<Table>()
  const [busy, setBusy] = useState<'reading' | 'checking' | 'saving' | null>(null)
  const [error, setError] = useState('')
  const errors = useFormErrors()
  const turn = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  useUnsaved(!!table && busy !== 'saving')

  const validate = (body: object) => api<{ rows: ImportRow[]; errors: ImportError[] }>('/admin/years/import/validate', { body: { year, ...body } })

  async function preview() {
    if (!file || busy) return
    setBusy('reading')
    setError('')
    try {
      setTable({ name: file.name, ...(await validate({ text: file.text })) })
    } catch (caught) {
      setError(messageOf(caught))
    }
    setBusy(null)
  }

  /** Sửa ô hoặc xóa dòng xong thì chờ ngừng gõ rồi kiểm lại cả bảng. */
  function change(rows: ImportRow[], kept: ImportError[]) {
    if (!table) return
    if (rows.length === 0) return back()
    turn.current += 1
    const now = turn.current
    setTable({ ...table, rows, errors: kept })
    setBusy('checking')
    setError('')
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      try {
        const result = await validate({ rows })
        if (now === turn.current) setTable({ ...table, rows, errors: result.errors })
      } catch (caught) {
        if (now === turn.current) setError(messageOf(caught))
      }
      if (now === turn.current) setBusy(null)
    }, 500)
  }

  function back() {
    turn.current += 1
    clearTimeout(timer.current)
    setTable(undefined)
    setFile(undefined)
    setBusy(null)
    setError('')
  }

  async function save(body: object, fail: (caught: unknown) => void) {
    setBusy('saving')
    try {
      await api('/admin/years/import/commit', { body: { year, ...body } })
      toast(`Đã nhập năm ${yearLabel(year)}`)
      navigate(`/admin/years/${year}`)
    } catch (caught) {
      setBusy(null)
      fail(caught)
    }
  }

  function submitManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    errors.reset()
    void save({ manual: Object.fromEntries(MANUAL_FIELDS.map(({ name }) => [name, form.get(name)])) }, errors.fail)
  }

  const yearField: ReactNode = (
    <fieldset>
      <legend className="mb-1.5 font-extrabold">Năm học</legend>
      <div className="flex flex-wrap gap-2">
        {quick.map((pick) => (
          <button
            key={pick.year}
            type="button"
            aria-pressed={!other && year === pick.year}
            className={pillClass(!other && year === pick.year)}
            onClick={() => {
              setYear(pick.year)
              setOther(false)
            }}
          >
            {yearLabel(pick.year)} ({pick.state === 'MISSING' ? 'còn thiếu' : 'đã có'})
          </button>
        ))}
        <button type="button" aria-pressed={other} className={pillClass(other)} onClick={() => setOther(true)}>
          Năm khác
        </button>
      </div>
      {other && (
        <label className={`${labelClass} mt-3`}>
          Chọn năm khác
          <select className={inputClass} value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {Array.from({ length: Math.min(current - 2000, 20) }, (_, index) => current - 1 - index)
              .filter((option) => option === year || !items.some((item) => item.year === option && !item.isManual))
              .map((option) => (
                <option key={option} value={option}>
                  {yearLabel(option)}
                </option>
              ))}
          </select>
        </label>
      )}
    </fieldset>
  )
  const alert = error && (
    <p role="alert" className="admin-note admin-note-red !mb-0">
      {error}
    </p>
  )

  if (table) {
    const groups = groupRows(table.rows, table.errors)
    const wrong = [...new Set(table.errors.map(({ row }) => row + 1))].sort((a, b) => a - b)
    const fix = (index: number, row: ImportRow | null) =>
      row ? change(table.rows.map((old, at) => (at === index ? row : old)), table.errors) : change(table.rows.filter((_, at) => at !== index), table.errors.filter((item) => item.row !== index).map((item) => ({ ...item, row: item.row > index ? item.row - 1 : item.row })))
    return (
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || wrong.length > 0) return
          setError('')
          void save({ rows: table.rows }, (caught) => {
            setError(messageOf(caught))
            if (caught instanceof ApiError && caught.status === 422) change(table.rows, table.errors)
          })
        }}
      >
        <ModalTitle note={`Năm học ${yearLabel(year)}`}>Xem trước khi nhập</ModalTitle>
        <div className="grid gap-3 pb-4">
          <Steps step={2} />
          {alert}
          <div className="flex items-center gap-3 rounded-[10px] bg-soft px-4 py-2.5">
            <Icon name="table_view" className="text-[24px] text-apc-blue" />
            <b className="min-w-0 flex-1 [overflow-wrap:anywhere]">{table.name}</b>
            <button type="button" className="min-h-11 font-extrabold text-apc-blue hover:underline" disabled={busy === 'saving'} onClick={back}>
              Đổi tệp
            </button>
          </div>
          <Group icon="group" title="Thành viên cũ" note={groups.members.count > 0 ? 'Tụi mình chỉ lưu tên các bạn có chức danh, các bạn còn lại tính vào số thành viên' : 'Tệp này chưa có bạn nào'} count={`${groups.members.count} người`} errors={groups.members.errors} rows={table.rows} disabled={busy === 'saving'} onFix={fix} />
          <Group icon="event" title="Buổi đã tổ chức" note={groups.events.names.slice(0, 4).join(', ') + (groups.events.names.length > 4 ? ` và ${groups.events.names.length - 4} buổi nữa` : '') || 'Tệp này chưa có buổi nào'} count={`${groups.events.count} buổi`} errors={groups.events.errors} rows={table.rows} disabled={busy === 'saving'} onFix={fix} />
          <p role="status" className={`flex items-start gap-2 font-bold ${wrong.length > 0 ? 'text-apc-red-deep' : 'text-muted'}`}>
            {wrong.length > 0 && <Icon name="error" className="text-[21px]" />}
            {busy === 'checking' ? 'Tụi mình đang kiểm lại…' : wrong.length > 0 ? `Sau khi bạn sửa hoặc xóa dòng ${wrong.join(', ')}, nút Nhập sẽ sáng lên.` : 'Bạn xem lại một lượt, đúng hết rồi thì bấm Nhập nhé.'}
          </p>
        </div>
        <div className="admin-actions">
          <Button type="button" variant="outline" disabled={busy === 'saving'} onClick={back}>
            Quay lại
          </Button>
          <Button type="submit" disabled={busy !== null || wrong.length > 0}>
            <Icon name="upload" className="text-[20px]" />
            {busy === 'saving' ? 'Đang nhập…' : 'Nhập'}
          </Button>
        </div>
      </form>
    )
  }

  if (manual) {
    return (
      <form {...errors.form} noValidate onSubmit={submitManual}>
        <ModalTitle>Thêm năm cũ</ModalTitle>
        <div className="grid gap-3.5 pb-4">
          <Steps step={1} />
          <FormMessage errors={errors} />
          {yearField}
          <div className="grid gap-3.5 sm:grid-cols-2">
            {MANUAL_FIELDS.map((field) => (
              <label key={field.name} className={`${labelClass} ${field.wide ? 'sm:col-span-2' : ''}`}>
                {field.label}
                <input name={field.name} className={inputClass} placeholder={field.placeholder} maxLength={field.maxLength} aria-invalid={!!errors.fields[field.name]} />
                <FieldError messages={errors.fields[field.name]} />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-[10px] bg-apc-gold-pale px-3.5 py-3">
            <Icon name="lightbulb" className="text-[22px] text-[#6b4700]" />
            <p className="min-w-0 flex-1 basis-[200px] font-bold">Mục nào còn thiếu bạn cứ để trống. Trong tệp, ngày chỉ nhớ tháng hoặc năm thì web vẫn nhận.</p>
            <button type="button" className="min-h-11 font-extrabold text-apc-blue underline" onClick={() => setManual(false)}>
              Nhập từ tệp CSV
            </button>
          </div>
        </div>
        <div className="admin-actions">
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setManual(false)}>
            Quay lại
          </Button>
          <Button type="submit" disabled={busy !== null}>
            <Icon name="upload" className="text-[20px]" />
            {busy === 'saving' ? 'Đang nhập…' : 'Nhập'}
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div>
      <ModalTitle>Thêm năm cũ</ModalTitle>
      <div className="grid gap-3.5 pb-4">
        <Steps step={1} />
        {alert}
        {yearField}
        <CsvDropZone
          busy={busy === 'reading'}
          icon="upload_file"
          onError={(message) => {
            setFile(undefined)
            setError(message)
          }}
          onText={(name, text) => {
            setError('')
            setFile({ name, text })
          }}
        >
          <a href="/api/admin/years/import/template" download className="inline-flex min-h-11 items-center gap-2 font-extrabold text-apc-blue hover:underline">
            <Icon name="download" className="text-[20px]" />
            Tải tệp mẫu
          </a>
        </CsvDropZone>
        <p className="text-center">
          Chưa có tệp?{' '}
          <button type="button" className="min-h-11 font-extrabold text-apc-blue underline" onClick={() => setManual(true)}>
            Nhập tay
          </button>
        </p>
        <p role="status" className="flex items-center gap-2 text-[15px] text-muted">
          <Icon name={file ? 'check_circle' : 'info'} className={`text-[20px] ${file ? 'text-apc-blue' : ''}`} />
          {file ? `Đã có tệp ${file.name}, bạn bấm Tiếp để xem trước nhé.` : 'Khi bạn đã thêm tệp, nút Tiếp sẽ sáng lên.'}
        </p>
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
        <Button disabled={!file || busy !== null} onClick={preview}>
          {busy === 'reading' ? 'Đang đọc…' : 'Tiếp'}
          <Icon name="arrow_forward" className="text-[20px]" />
        </Button>
      </div>
    </div>
  )
}

type GroupProps = { icon: string; title: string; note: string; count: string; errors: ImportError[]; rows: ImportRow[]; disabled: boolean; onFix: (index: number, row: ImportRow | null) => void }

/** Một nhóm của bước xem trước; dòng sai hiện ngay bên dưới với ô để sửa. */
function Group({ icon, title, note, count, errors, rows, disabled, onFix }: GroupProps) {
  return (
    <section className={`rounded-[10px] px-3.5 py-3 ${errors.length > 0 ? 'border-2 border-apc-red' : 'border border-[#d5dde8]'}`}>
      <div className="flex items-center gap-3">
        <Icon name={icon} className="text-[24px] text-apc-blue" />
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="font-extrabold">{title}</h2>
          <p className="text-[14.5px] text-muted [overflow-wrap:anywhere]">{note}</p>
        </div>
        <span className="admin-badge admin-badge-blue gap-1">
          {errors.length === 0 && <Icon name="check" className="text-[16px]" />}
          {count}
        </span>
      </div>
      {errors.map((error) => {
        const row = rows[error.row]!
        const label = `Dòng ${error.row + 1}, ${COLUMN_LABELS[error.column]}`
        return (
          <div key={`${error.row}-${error.column}`} className="mt-2.5 rounded-[9px] bg-apc-red-pale px-3 py-2.5">
            <p className="mb-2 font-bold text-apc-red-deep [overflow-wrap:anywhere]">
              Dòng {error.row + 1}
              {row.name && error.column !== 'name' && ` (${row.name})`}: {error.message}
            </p>
            <div className="flex flex-wrap gap-2">
              <input aria-label={label} aria-invalid className={`${inputClass} !w-auto min-w-0 flex-1 basis-[130px] sm:max-w-[240px]`} value={row[error.column]} disabled={disabled} onChange={(event) => onFix(error.row, { ...row, [error.column]: event.target.value })} />
              <Button type="button" variant="outline" disabled={disabled} onClick={() => onFix(error.row, null)}>
                <Icon name="delete" className="text-[20px]" />
                Xóa dòng<span className="sr-only"> {error.row + 1}</span>
              </Button>
            </div>
          </div>
        )
      })}
    </section>
  )
}
