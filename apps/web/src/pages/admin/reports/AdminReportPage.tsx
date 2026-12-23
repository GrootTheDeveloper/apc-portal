import { type ReactNode, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { MascotState } from '../../../components/MascotState'
import { SaveNote } from '../../../components/PublishBar'
import { YearSelect } from '../../../components/YearSelect'
import { useApi } from '../../../hooks/useApi'
import { useAutoSave } from '../../../hooks/useAutoSave'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { safeHttpUrl } from '../../../lib/content'
import { eventIcon } from '../../../lib/eventVisual'
import { formatDate, formatDayMonth } from '../../../lib/format'
import { canSave } from '../../../lib/saveFile'
import { YearFileDialog } from '../plan/PlanDialogs'
import { documentHref, type StatValue, yearOptions } from '../years/types'
import { attendeesText, blanks, livePosts, parseTerm, programsNote, ratingText, type Report, type ReportField, type ReportForm, type ReportRow, type Term, termLabel, toBody, toForm } from './report'
import { CopiedReportDialog, CopyReportDialog, TargetsDialog } from './ReportDialogs'

const TERMS: readonly Term[] = [1, 2, 3, 0]
const FAILED = 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.'

type Period = { year?: number; term?: Term }
type HeadProps = { year?: number | undefined; term: Term | null; years?: Report['years'] | undefined; onPick: (period: Period) => void; extra?: ReactNode; action?: ReactNode }

function ReportHead({ year, term, years, onPick, extra, action }: HeadProps) {
  return (
    <div className="no-print">
      <ListHead
        tabs={
          <div role="group" aria-label="Học kỳ" className="flex flex-wrap gap-2 max-sm:gap-1 max-sm:[&>.pill]:!px-3">
            {TERMS.map((item) => (
              <button key={item} type="button" className={pillClass(item === term)} aria-pressed={item === term} onClick={() => onPick({ term: item })}>
                {termLabel(item)}
              </button>
            ))}
          </div>
        }
        extra={
          <>
            <YearSelect {...(year && { value: year })} {...(years && { options: yearOptions(years) })} onChange={(picked) => onPick({ year: picked })} />
            {extra}
          </>
        }
        action={action}
      />
    </div>
  )
}

type StatCardProps = { label: string; value: StatValue; target: number | null; note?: string | undefined; tone: string; bar: string }

function StatCard({ label, value, target, note, tone, bar }: StatCardProps) {
  const reached = typeof value === 'number' && target !== null && target > 0 ? value / target : null
  return (
    <li className={`grid content-start gap-1 rounded-2xl px-[18px] pb-[18px] pt-4 ${tone}`}>
      <p className="flex min-h-[25px] items-center gap-2 font-extrabold">
        {label}
        {reached !== null && reached >= 1 && <span className="ml-auto whitespace-nowrap rounded-[7px] bg-[#DDF3E4] px-2 py-0.5 text-[14px] text-[#14693A]">Đạt chỉ tiêu</span>}
      </p>
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        <b className={`font-display font-extrabold leading-[1.05] [overflow-wrap:anywhere] ${typeof value === 'number' ? 'text-[44px] sm:text-[54px]' : 'text-[30px]'}`}>{value ?? 'Chưa ghi'}</b>
        {target !== null && <span className="text-[19px] font-extrabold opacity-75">trên {target}</span>}
      </p>
      {target !== null && (
        <span aria-hidden className="block h-[9px] overflow-hidden rounded-full bg-ink/[0.12]">
          <span className={`block h-full rounded-full ${bar}`} style={{ width: `${Math.min(reached ?? 0, 1) * 100}%` }} />
        </span>
      )}
      <p className="mt-[3px] text-[15px]">{note ?? (target === null ? 'Chưa đặt chỉ tiêu' : 'Chỉ tiêu cả năm')}</p>
    </li>
  )
}

function Section({ title, note, children, flush = false }: { title: string; note?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className={`report-section overflow-hidden rounded-[14px] border border-[#d5dde8] ${flush ? '' : 'pb-4'}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 px-[18px] pb-2.5 pt-3.5">
        <h2 className="font-display text-[22px] font-bold leading-tight">{title}</h2>
        {note}
      </div>
      {flush ? children : <div className="px-[18px]">{children}</div>}
    </section>
  )
}

type FieldProps = { field: ReportField; label: string; placeholder: string; form: ReportForm; onChange: (field: ReportField, value: string) => void; readOnly: boolean; maxLength: number; digits?: boolean; multiline?: boolean; className?: string }

/** Ô tự nhập. Lúc in thì hiện chữ thay cho ô, để đoạn dài không bị cắt. */
function Field({ field, label, placeholder, form, onChange, readOnly, maxLength, digits = false, multiline = false, className = '' }: FieldProps) {
  const shared = { id: `report-${field}`, className: `${inputClass} ${readOnly ? '!bg-soft' : ''}`, value: form[field], placeholder: readOnly ? 'Chưa ghi' : placeholder, readOnly, maxLength }
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={shared.id} className="mb-1.5 block font-extrabold">
        {label}
      </label>
      <div className="no-print">
        {multiline ? (
          <textarea {...shared} className={`${shared.className} block`} rows={4} onChange={(event) => onChange(field, event.target.value)} />
        ) : (
          <input {...shared} {...(digits && { inputMode: 'numeric' as const })} onChange={(event) => onChange(field, digits ? event.target.value.replace(/\D/g, '') : event.target.value)} />
        )}
      </div>
      <p className="print-only whitespace-pre-wrap [overflow-wrap:anywhere]">{form[field] || 'Chưa ghi'}</p>
    </div>
  )
}

function ProgramRow({ row }: { row: ReportRow }) {
  const isEvent = row.kind === 'EVENT'
  const dossier = safeHttpUrl(row.dossierUrl)
  const badge = row.type && row.kind !== 'PROJECT' ? (eventIcon(row.type).tone.includes('gold') ? 'admin-badge-gold' : 'admin-badge-blue') : '!text-ink'
  return (
    <tr>
      <td className="text-muted">{row.dateLabel ?? (row.date && <span title={formatDate(row.date)}>{formatDayMonth(row.date)}</span>)}</td>
      <td className="report-title font-bold">{isEvent ? <Link to={`/admin/events/${row.id}`}>{row.title}</Link> : row.title}</td>
      <td>{(row.type ?? row.kind === 'PROJECT') && <span className={`admin-badge ${badge}`}>{row.type ?? 'Dự án'}</span>}</td>
      {row.counted ? (
        <>
          <td className="font-bold">{attendeesText(row)}</td>
          <td>
            {row.rating === null ? (
              <span className="text-muted">Chưa có góp ý</span>
            ) : (
              <span className="flex items-center gap-1 md:gap-2.5">
                <b className="md:w-7">{ratingText(row.rating)}</b>
                <span aria-hidden className="h-2 min-w-[60px] flex-1 overflow-hidden rounded-full bg-soft max-md:hidden">
                  <span className="block h-full rounded-full bg-apc-blue" style={{ width: `${(row.rating / 5) * 100}%` }} />
                </span>
                <span className="text-muted md:hidden">trên 5</span>
              </span>
            )}
          </td>
          <td>
            {dossier ? (
              <a href={dossier} target="_blank" rel="noreferrer" className="!underline">
                Hồ sơ buổi
              </a>
            ) : (
              isEvent && <span className="font-bold text-[#6b4700]">Chưa có link</span>
            )}
          </td>
        </>
      ) : (
        <td colSpan={3} className="font-bold text-muted">
          Chưa bàn giao nên chưa tính
        </td>
      )}
    </tr>
  )
}

type Dialog = { type: 'copy'; text: string } | { type: 'copied' | 'targets' | 'file' }

function ReportContent({ data, onPick, reload }: { data: Report; onPick: (period: Period) => void; reload: () => void }) {
  const toast = useToast()
  const { year, term, locked, targets, recruitment } = data
  const [form, setForm] = useState(() => toForm(data))
  const [dialog, setDialog] = useState<Dialog>()
  const [busy, setBusy] = useState(false)
  const version = useRef(data.report.updatedAt)
  const path = `/admin/years/${year}/reports/${term}`
  const period = term === 0 ? `Cả năm học ${yearLabel(year)}` : `${termLabel(term)}, năm học ${yearLabel(year)}`
  const save = useAutoSave(form, async (value) => {
    const saved = await api<{ updatedAt: string }>(path, { method: 'PATCH', body: { ...toBody(value), updatedAt: version.current } })
    version.current = saved.updatedAt
  })
  const stats = { ...data.stats, ...livePosts(data, form.fanpagePosts) }
  const close = () => setDialog(undefined)

  /** Phần vừa gõ phải lưu xong thì bản chép, tệp tải về và trang kế mới đủ. */
  async function afterSave(work: () => Promise<unknown> | void) {
    if (busy) return
    setBusy(true)
    try {
      if (save.dirty) await save.flush()
      await work()
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : FAILED)
    } finally {
      setBusy(false)
    }
  }
  const openCopy = () => afterSave(async () => setDialog({ type: 'copy', text: (await api<Report>(path)).text }))
  const download = () =>
    afterSave(async () => {
      const { id } = await api<{ id: string }>(`${path}/export`, { method: 'POST' })
      window.location.assign(`/api/portal/exports/${encodeURIComponent(id)}/download`)
    })

  async function recordCopy(text: string) {
    let message = 'Đã chép báo cáo, bạn dán vào nơi cần gửi nhé'
    // Năm đã chốt thì không ghi thêm gì.
    if (!locked) {
      try {
        const saved = await api<{ updatedAt: string }>(`${path}/copy`, { body: { text } })
        version.current = saved.updatedAt
        reload()
      } catch {
        message = 'Đã chép báo cáo, nhưng tụi mình chưa giữ lại được bản này'
      }
    }
    close()
    toast(message)
  }

  function fill(field: ReportField) {
    close()
    // Chờ hộp đóng hẳn, vì lúc đóng trình duyệt trả con trỏ về nút vừa bấm.
    requestAnimationFrame(() => document.getElementById(`report-${field}`)?.focus())
  }

  const change = (field: ReportField, value: string) => setForm((current) => ({ ...current, [field]: value }))
  const field = { form, onChange: change, readOnly: locked }
  const note = !locked && <SaveNote save={save} since={data.report.updatedAt} />
  const head = (extra?: ReactNode, action?: ReactNode) => (
    <ReportHead year={year} term={term} years={data.years} onPick={(next) => void afterSave(() => onPick(next))} extra={extra} action={action} />
  )
  const dialogs = (
    <>
      {dialog?.type === 'copy' && (
        <CopyReportDialog period={period} text={dialog.text} missing={locked ? [] : blanks(form, data.fallback)} onFill={fill} onClose={close} onCopied={() => recordCopy(dialog.text)} />
      )}
      {dialog?.type === 'copied' && data.copied && <CopiedReportDialog copied={data.copied} onClose={close} />}
      {dialog?.type === 'targets' && (
        <TargetsDialog
          report={data}
          onClose={close}
          onDone={() => {
            close()
            reload()
            toast('Đã lưu chỉ tiêu')
          }}
        />
      )}
      {dialog?.type === 'file' && (
        <YearFileDialog
          title="Đính kèm tệp đã nộp"
          note="Đây là bản báo cáo bạn đã nộp cho Khoa. Tệp được cất ở mục Tài liệu, chỉ Ban Chủ nhiệm mở được."
          success="Đã đính kèm tệp đã nộp"
          document={{ category: 'Biên bản và văn bản', allowedRoles: ['BOARD'], reason: `Báo cáo đã nộp, ${period}` }}
          attach={async (submittedDocumentId) => {
            const saved = await api<{ updatedAt: string }>(path, { method: 'PATCH', body: { submittedDocumentId, updatedAt: version.current } })
            version.current = saved.updatedAt
          }}
          onClose={close}
          onDone={(message) => {
            close()
            reload()
            toast(message)
          }}
        />
      )}
    </>
  )

  if (!data.ready) {
    return (
      <>
        {head()}
        <MascotState
          kind="empty"
          title={`${termLabel(term)} chưa có ngày bắt đầu`}
          text="Bạn đặt ngày bắt đầu để tụi mình xếp các buổi vào đúng học kỳ nhé."
          action={
            !locked && (
              <Button type="button" onClick={() => setDialog({ type: 'targets' })}>
                Đặt ngày bắt đầu
              </Button>
            )
          }
        />
        {dialogs}
      </>
    )
  }

  const link = data.submittedDocument && documentHref(data.submittedDocument)
  return (
    <>
      <h1 className="sr-only print:hidden">Báo cáo của CLB</h1>
      {head(
        <Button type="button" variant="outline" disabled={busy} onClick={download}>
          <Icon name="download" className="text-[20px]" />
          Tải CSV
        </Button>,
        <Button type="button" disabled={busy} onClick={openCopy}>
          <Icon name="content_copy" className="text-[20px]" />
          Chép báo cáo
        </Button>,
      )}
      <h1 className="print-only font-display text-[26px] font-bold">Báo cáo của CLB APC, {period.charAt(0).toLowerCase() + period.slice(1)}</h1>
      {locked && (
        <p className="admin-note admin-note-gold no-print flex items-center gap-2.5">
          <Icon name="lock_clock" />
          Năm học này đã chốt nên bạn chỉ có thể xem lại.
        </p>
      )}
      <ul className="report-cards grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Chương trình" value={stats.programs} target={targets.programs} note={programsNote(stats)} tone="bg-apc-blue text-paper" bar="bg-apc-gold" />
        <StatCard label="Lượt tham gia" value={stats.visits} target={targets.visits} tone="bg-soft text-ink" bar="bg-apc-blue" />
        <StatCard label="Thành viên" value={stats.members} target={targets.members} tone="bg-apc-gold-pale text-[#6B4700]" bar="bg-apc-gold" />
        <StatCard label="Bài viết" value={stats.posts} target={targets.posts} note={`${stats.webPosts} bài web, ${stats.fanpagePosts ?? 0} bài fanpage đã ghi`} tone="bg-soft text-ink" bar="bg-apc-red" />
      </ul>
      <p className="no-print mb-3.5 mt-2.5 text-muted">{!locked && 'Bốn chỉ số trên tự động cộng từ dữ liệu điểm danh và bài đã đăng. Hai phần cần nhập tay nằm ngay bên dưới.'}</p>

      <div className="report-sections grid gap-3.5">
        <Section title="Truyền thông" note={note}>
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_2fr]">
            <Field {...field} field="fanpageFollowers" label="Người theo dõi fanpage" placeholder={data.fallback.fanpageFollowers === null ? 'Nhập số' : `Kỳ gần nhất: ${data.fallback.fanpageFollowers}`} digits maxLength={8} />
            <Field {...field} field="fanpagePosts" label="Số bài fanpage" placeholder={data.fallback.fanpagePosts === null ? 'Nhập số' : `Cộng các kỳ: ${data.fallback.fanpagePosts}`} digits maxLength={8} />
            <Field {...field} field="topPost" label="Bài nổi nhất" placeholder="Dán link và số tương tác" maxLength={500} />
          </div>
        </Section>

        <Section title="Nhận xét kỳ này" note={note}>
          <div className="grid gap-3 md:grid-cols-3">
            <Field {...field} field="strengths" label="Điểm mạnh" placeholder="Viết vài dòng" multiline maxLength={4000} />
            <Field {...field} field="weaknesses" label="Điểm yếu" placeholder="Viết vài dòng" multiline maxLength={4000} />
            <Field {...field} field="proposals" label="Đề xuất" placeholder="Gửi đến Khoa, Trường" multiline maxLength={4000} />
          </div>
        </Section>

        <Section title="Tuyển thành viên" note={!locked && <p className="no-print ml-auto text-[14.5px] text-muted">Web tự đếm các số liệu này, riêng ô màu vàng thì bạn nhập tay.</p>}>
          <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            {[
              { value: recruitment.rounds, label: 'đợt tuyển' },
              { value: recruitment.applications, label: year === data.current ? 'hồ sơ, tính tới hôm nay' : 'hồ sơ' },
              { value: recruitment.accepted, label: 'đã nhận' },
            ].map(({ value, label }) => (
              <li key={label} className="rounded-xl bg-soft px-3.5 py-2.5">
                <p className="font-display text-[28px] font-extrabold leading-tight">{value}</p>
                <p className="text-[15px] font-bold">{label}</p>
              </li>
            ))}
            <li className="rounded-xl bg-apc-gold-pale px-3.5 py-2.5">
              <input
                id="report-retentionText"
                aria-labelledby="report-retention-label"
                className="block min-h-11 w-full min-w-0 rounded-md bg-transparent font-display text-[28px] font-extrabold leading-tight placeholder:text-ink placeholder:opacity-100 max-sm:text-[19px]"
                placeholder={locked ? 'Chưa ghi' : recruitment.retentionDue ? 'Bạn điền nhé' : 'Chưa đến mốc'}
                value={form.retentionText}
                maxLength={60}
                readOnly={locked}
                onChange={(event) => change('retentionText', event.target.value)}
              />
              <p id="report-retention-label" className="text-[15px] font-bold">
                còn lại sau 3 tới 6 tháng
              </p>
            </li>
          </ul>
        </Section>

        <Section title="Từng chương trình" flush note={!locked && <p className="no-print ml-auto text-[14.5px] text-muted">Các buổi sau khi kết thúc sẽ tự động cập nhật vào đây.</p>}>
          {data.rows.length === 0 ? (
            <p className="border-t border-[#d5dde8] px-[18px] py-4 text-muted">Chưa có chương trình nào trong thời gian này.</p>
          ) : (
            <table className="admin-table report-table">
              <thead>
                <tr>
                  <th>Ngày</th>
                  <th>Tên chương trình</th>
                  <th>Loại</th>
                  <th>Người tham gia</th>
                  <th>Mức hài lòng (trên 5)</th>
                  <th>Minh chứng</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <ProgramRow key={row.id} row={row} />
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>

      <div className="no-print mt-3.5 flex flex-wrap items-center gap-x-4">
        {data.copied && (
          <p className="flex min-h-11 items-center gap-2 font-bold">
            <Icon name="history" className="text-[20px] text-apc-blue" />
            Bản đã chép: {formatDate(data.copied.at)}
            <button type="button" className="min-h-11 px-2 text-apc-blue underline" onClick={() => setDialog({ type: 'copied' })}>
              Xem
            </button>
          </p>
        )}
        {data.submittedDocument && (
          <p className="flex min-h-11 min-w-0 items-center gap-2 font-bold">
            <Icon name="task" className="text-[20px] text-apc-blue" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              Tệp đã nộp:{' '}
              {link ? (
                <a href={link} target="_blank" rel="noreferrer" className="text-apc-blue underline">
                  {data.submittedDocument.title}
                </a>
              ) : (
                data.submittedDocument.title
              )}
            </span>
          </p>
        )}
        {!locked && (
          <Button type="button" variant="text" disabled={busy} onClick={() => afterSave(() => setDialog({ type: 'file' }))}>
            <Icon name="attach_file" className="text-[20px]" />
            {data.submittedDocument ? 'Đính kèm bản khác' : 'Đính kèm tệp đã nộp'}
          </Button>
        )}
        <button type="button" className={buttonClass('text', 'sm:ml-auto')} onClick={() => canSave() && window.print()}>
          <Icon name="print" className="text-[20px]" />
          In báo cáo
        </button>
        {!locked && (
          <Button type="button" variant="text" onClick={() => setDialog({ type: 'targets' })}>
            <Icon name="tune" className="text-[20px]" />
            Sửa chỉ tiêu
          </Button>
        )}
      </div>
      {dialogs}
    </>
  )
}

/** PAGE-MGT-YEAR-02: báo cáo của một học kỳ hoặc cả năm, phần lớn tự đếm từ dữ liệu có sẵn. */
export function AdminReportPage() {
  const [params, setParams] = useSearchParams()
  const picked = params.get('year')
  const year = /^20\d{2}$/.test(picked ?? '') ? Number(picked) : undefined
  const term = parseTerm(params.get('term'))
  const { data, loading, refreshing, error, reload } = useApi<Report>(`/admin/years/${year ?? 'current'}/reports/${term ?? 'current'}`, undefined, { keepPrevious: true })

  function pick(period: Period) {
    const next = new URLSearchParams(params)
    if (period.year !== undefined) {
      next.set('year', String(period.year))
      // Năm khác thì mở lại từ kỳ hợp nhất của năm đó.
      next.delete('term')
    }
    if (period.term !== undefined) {
      next.set('term', String(period.term))
      if (data) next.set('year', String(data.year))
    }
    setParams(next)
  }

  return (
    <main>
      {!data && <ReportHead year={year} term={term} onPick={pick} />}
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} refreshing={refreshing} onRetry={reload}>
        {data && <ReportContent key={`${data.year}-${data.term}`} data={data} onPick={pick} reload={reload} />}
      </AsyncState>
    </main>
  )
}
