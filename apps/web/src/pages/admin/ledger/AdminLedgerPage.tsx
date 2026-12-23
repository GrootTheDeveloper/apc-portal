import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { MascotState } from '../../../components/MascotState'
import { Pagination } from '../../../components/Pagination'
import { StickyAction } from '../../../components/StickyAction'
import { YearSelect } from '../../../components/YearSelect'
import { useApi } from '../../../hooks/useApi'
import { useSchoolYear } from '../../../hooks/useSchoolYear'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { formatDayMonth } from '../../../lib/format'
import { formatVnd } from '../../../lib/money'
import type { ExportCreated } from '../events/types'
import { saveExport } from '../events/useRegistrationExport'
import { EntryForm } from './EntryForm'
import { entryNote, type Ledger, type LedgerEntry, type LedgerOptions, missingReceipt, type Settlement, settlementText, signedAmount } from './ledger'

type Dialog = { type: 'new' } | { type: 'edit' | 'archive'; entry: LedgerEntry }
const FAILED = 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.'

function Total({ label, value, note, className }: { label: string; value: number; note?: string | undefined; className: string }) {
  return (
    <div className={`min-w-0 rounded-[14px] px-[18px] pb-4 pt-3.5 max-sm:px-3.5 max-sm:py-3 ${className}`}>
      <dt className="font-extrabold">{label}</dt>
      <dd className="mt-0.5 font-display text-[32px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] max-sm:text-[22px]">{formatVnd(value)}</dd>
      {note && <dd className="mt-1 text-[14.5px]">{note}</dd>}
    </div>
  )
}

function Row({ entry, onEdit }: { entry: LedgerEntry; /** trống khi năm đã khép */ onEdit: (() => void) | undefined }) {
  const missing = missingReceipt(entry)
  return (
    <tr className={missing ? 'ledger-missing' : ''}>
      <td className="font-bold text-muted">{formatDayMonth(entry.date)}</td>
      <td className="leading-[1.35] [overflow-wrap:anywhere]">
        {onEdit ? (
          <button type="button" className="tap min-h-6 text-left font-extrabold hover:text-apc-blue hover:underline" onClick={onEdit}>
            {entry.title}
          </button>
        ) : (
          <b>{entry.title}</b>
        )}
        <span className="block text-[14.5px] text-muted">{entryNote(entry)}</span>
      </td>
      <td>
        {entry.hasReceipt ? (
          <a href={`/api/admin/ledger/${entry.id}/receipt`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 align-middle !text-apc-blue-deep">
            <Icon name="image" className="text-[19px]" />
            Có ảnh<span className="sr-only"> hóa đơn của {entry.title}, mở ở thẻ mới</span>
          </a>
        ) : missing && onEdit ? (
          <button type="button" className="tap inline-flex min-h-6 items-center gap-1.5 align-middle font-extrabold text-[#6b4700] hover:underline" onClick={onEdit}>
            <Icon name="error" className="text-[19px]" />
            Thiếu ảnh<span className="sr-only"> hóa đơn của {entry.title}, bấm để thêm</span>
          </button>
        ) : (
          <span className={missing ? 'font-extrabold text-[#6b4700]' : 'text-muted'}>{missing ? 'Thiếu ảnh' : 'Không cần'}</span>
        )}
      </td>
      <td className={`whitespace-nowrap text-right text-[17px] font-bold ${entry.kind === 'INCOME' ? 'text-apc-blue' : ''}`}>{signedAmount(entry)}</td>
    </tr>
  )
}

function SettlementCard({ settlement, busy, onDownload }: { settlement: Settlement; busy: boolean; onDownload: () => void }) {
  return (
    <section className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[14px] bg-apc-blue-pale px-[18px] py-3.5 sm:flex-nowrap">
      <Icon name="receipt_long" className="text-[32px] text-apc-blue" />
      <div className="min-w-0 flex-1 leading-[1.4]">
        <h2 className="font-display text-[19px] font-bold leading-[1.12] [overflow-wrap:anywhere]">Quyết toán buổi {settlement.title}</h2>
        <p>
          {settlementText(settlement)}
          {settlement.budget === null && (
            <>
              {' '}
              <Link to={`/admin/events/${settlement.id}/prep`} className="font-bold text-apc-blue-deep underline underline-offset-4">
                Ghi dự trù
              </Link>
            </>
          )}
        </p>
      </div>
      <Button type="button" variant="blue" className="max-sm:w-full" disabled={busy} onClick={onDownload}>
        <Icon name="download" className="text-[20px]" />
        Tải bảng quyết toán
      </Button>
    </section>
  )
}

const LogNote = () => <p className="text-[14.5px] text-muted">Nếu bạn sửa hoặc xóa một khoản, nhật ký sẽ lưu lại người thực hiện và thời gian.</p>

/** PAGE-MGT-YEAR-09: sổ thu chi của CLB theo năm học. */
export function AdminLedgerPage() {
  const toast = useToast()
  const year = useSchoolYear()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)
  const { data, loading, refreshing, error, reload } = useApi<Ledger>(`/admin/ledger?year=${year}&page=${page}`, undefined, { keepPrevious: true })
  const options = useApi<LedgerOptions>(`/admin/ledger/options?year=${year}`)
  const [dialog, setDialog] = useState<Dialog>()
  const [busy, setBusy] = useState(false)
  const close = () => setDialog(undefined)

  function goTo(next: number) {
    const query = new URLSearchParams(params)
    if (next > 1) query.set('page', String(next))
    else query.delete('page')
    setParams(query)
  }

  async function download(path: string, body?: object) {
    if (busy) return
    setBusy(true)
    try {
      const file = await api<ExportCreated>(path, { method: 'POST', ...(body && { body }) })
      saveExport(file)
      toast('Tệp đang được tải về máy', { label: 'Tải lại', onClick: () => saveExport(file) })
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : FAILED)
    } finally {
      setBusy(false)
    }
  }

  function saved(entry: LedgerEntry, isNew: boolean) {
    close()
    reload()
    const entryYear = schoolYearOf(entry.date)
    toast(`${isNew ? 'Đã ghi' : 'Đã lưu'} “${entry.title}”${entryYear === year ? '' : `, khoản này nằm ở năm học ${yearLabel(entryYear)}`}`)
  }

  async function archive(entry: LedgerEntry) {
    const path = `/admin/ledger/${entry.id}`
    const { updatedAt } = await api<LedgerEntry>(path, { method: 'PATCH', body: { archived: true, updatedAt: entry.updatedAt } })
    // Vừa bỏ khoản duy nhất của trang cuối thì lùi về trang trước.
    if (page > 1 && data?.items.length === 1) goTo(page - 1)
    else reload()
    toast(`Đã bỏ “${entry.title}” khỏi sổ`, {
      label: 'Hoàn tác',
      onClick: () =>
        void api(path, { method: 'PATCH', body: { archived: false, updatedAt } }).then(reload, (caught: unknown) => toast(caught instanceof ApiError ? caught.message : FAILED)),
    })
  }

  // Người khác vừa sửa khoản đang mở: tải lại thì hộp ở yên và hiện bản mới.
  const editing = dialog?.type === 'edit' ? (data?.items.find((item) => item.id === dialog.entry.id) ?? dialog.entry) : undefined
  const form = { events: options.data?.events, onRetryEvents: options.error && options.reload, onReload: reload }

  return (
    <main>
      <div className="mb-3.5 flex flex-wrap items-end gap-3 max-sm:gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-code text-[15px] font-bold text-apc-blue max-sm:text-[14px]">
            {`// năm học ${yearLabel(year)}`}
          </p>
          <h1 className="font-display text-[34px] font-extrabold leading-[1.05] max-sm:text-[28px]">Sổ thu chi</h1>
        </div>
        <div className="max-sm:order-1 max-sm:basis-full">
          <YearSelect />
        </div>
        <Button type="button" variant="outline" disabled={busy || !data || data.total === 0} onClick={() => download('/admin/ledger/export', { year })}>
          <Icon name="download" className="text-[20px]" />
          Tải sổ về Excel
        </Button>
        {data && !data.locked && (
          <div className="lg:hidden">
            <StickyAction>
              <Button type="button" onClick={() => setDialog({ type: 'new' })}>
                <Icon name="add" className="text-[20px]" />
                Ghi khoản mới
              </Button>
            </StickyAction>
          </div>
        )}
      </div>

      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {data && (
          <>
            {data.locked && (
              <p className="admin-note admin-note-gold flex items-center gap-2">
                <Icon name="lock_clock" />
                Năm học này đã chốt nên bạn chỉ có thể xem lại.
              </p>
            )}
            {(data.total > 0 || data.summary.carried !== 0) && (
              <dl className="mb-4 grid grid-cols-2 gap-3 max-sm:gap-2 sm:grid-cols-[1.2fr_1fr_1fr]">
                <Total
                  label="Đang có"
                  value={data.summary.balance}
                  note={data.summary.carried === 0 ? undefined : `Gồm ${formatVnd(data.summary.carried)} từ năm trước chuyển sang`}
                  className="bg-apc-blue text-paper max-sm:col-span-2"
                />
                <Total label="Đã thu" value={data.summary.income} className="bg-soft" />
                <Total label="Đã chi" value={data.summary.expense} className="bg-soft" />
              </dl>
            )}
            <div className="flex items-start gap-[18px]">
              <div data-list aria-busy={refreshing} className={`min-w-0 flex-1 scroll-mt-20 ${refreshing ? 'opacity-60 transition-opacity delay-150' : ''}`}>
                {data.items.length === 0 ? (
                  <MascotState kind="empty" title="Sổ năm học này chưa có khoản nào" text={data.locked ? 'Năm đó CLB chưa ghi sổ trên Portal.' : 'Khi CLB có quỹ, bạn ghi khoản đầu tiên ở đây nhé.'} />
                ) : (
                  <div className="overflow-hidden rounded-xl border border-[#D5DDE8]">
                    <table className="admin-table ledger-table">
                      <thead>
                        <tr>
                          <th className="w-[78px]">Ngày</th>
                          <th>Khoản mục</th>
                          <th className="w-[134px]">Chứng từ</th>
                          <th className="w-[146px] !text-right">Số tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.items.map((entry) => (
                          <Row key={entry.id} entry={entry} onEdit={data.locked ? undefined : () => setDialog({ type: 'edit', entry })} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="mt-3 empty:hidden">
                  <Pagination currentPage={data.page} totalPages={Math.ceil(data.total / data.pageSize)} onPageChange={goTo} />
                </div>
                {data.settlement && <SettlementCard settlement={data.settlement} busy={busy} onDownload={() => download(`/admin/ledger/events/${data.settlement!.id}/export`)} />}
              </div>
              {!data.locked && (
                <aside className="grid w-[340px] shrink-0 xl:w-[378px] gap-[13px] rounded-[14px] border border-[#D5DDE8] px-[18px] pb-[18px] pt-4 max-lg:hidden">
                  <h2 className="font-display text-[22px] font-bold leading-[1.12]">Ghi một khoản mới</h2>
                  <EntryForm {...form} onSaved={(entry) => saved(entry, true)} />
                  <LogNote />
                </aside>
              )}
            </div>
            {!data.locked && (
              <div className="mt-3 lg:hidden">
                <LogNote />
              </div>
            )}
          </>
        )}
      </AsyncState>

      {dialog?.type === 'new' && (
        <AdminModal narrow title="Ghi một khoản mới" onClose={close}>
          <EntryForm {...form} modal onSaved={(entry) => saved(entry, true)} />
        </AdminModal>
      )}
      {editing && (
        <AdminModal narrow title={editing.title} onClose={close}>
          <EntryForm key={editing.updatedAt} {...form} modal entry={editing} onSaved={(entry) => saved(entry, false)} onArchive={() => setDialog({ type: 'archive', entry: editing })} />
        </AdminModal>
      )}
      {dialog?.type === 'archive' && (
        <ConfirmDialog
          open
          danger
          title={`Bỏ “${dialog.entry.title}” khỏi sổ?`}
          description={`Khoản ${signedAmount(dialog.entry)} đ sẽ không còn tính vào tổng thu chi. Nhật ký vẫn lưu lại ai đã bỏ và lúc nào.`}
          confirmLabel="Bỏ khoản này"
          reason="none"
          onConfirm={() => archive(dialog.entry)}
          onClose={close}
          onReload={reload}
        />
      )}
    </main>
  )
}
