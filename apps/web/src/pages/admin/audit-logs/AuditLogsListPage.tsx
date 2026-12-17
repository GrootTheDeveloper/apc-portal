import { type FormEvent, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Breadcrumb } from '../../../components/Breadcrumb'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { inputClass, labelClass } from '../../../components/formClass'
import { type IncidentAccess, IncidentGate } from '../../../components/IncidentGate'
import { Pagination } from '../../../components/Pagination'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { type Page } from '../../../lib/api'
import { fieldErrors } from '../../../lib/formErrors'
import { formatDateTime } from '../../../lib/format'
import { actorLabel, type AuditLogItem, CATEGORY_LABEL, incidentScope, RESULT_LABEL, vnDay, vnDayRange } from './types'

const PAGE_SIZE = 20
const DEFAULT_DAYS = 7
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TEXT_FILTERS = ['actor', 'action', 'targetType', 'targetId', 'result'] as const
/** Chặn email và mã hồ sơ/đăng ký ngay trên form để không lọt lên URL (OPS-11); API kiểm lại. */
const NO_PRIVATE = { pattern: '(?!.*@)(?!\\s*[2-9A-HJKMNP-Z]{12}\\s*$).*', title: 'Không nhập email, mã hồ sơ hay mã đăng ký.' }

/**
 * Tra cứu nhật ký (B4, FLOW-21), chỉ đọc. Bộ lọc lưu trên URL; mã sự cố và lý do gửi bằng POST, không đặt trên URL.
 * Bộ lọc áp dụng khi bấm Lọc: ở chế độ sự cố mỗi lần tải là một dòng nhật ký.
 */
export function AuditLogsListPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [access, setAccess] = useState<IncidentAccess | null>(null)
  const scope = incidentScope(user)
  const incidentMode = scope !== null && params.get('incident') === '1'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const fromParam = params.get('from') ?? ''
  const toParam = params.get('to') ?? ''
  const from = DATE.test(fromParam) ? fromParam : vnDay(1 - DEFAULT_DAYS)
  const to = DATE.test(toParam) ? toParam : vnDay(0)
  const texts = TEXT_FILTERS.flatMap((key) => (params.get(key) ? [[key, params.get(key)!] as const] : []))
  const textKey = JSON.stringify(texts)
  const filtered = texts.length > 0 || !!fromParam || !!toParam

  const filters = useMemo(
    () => ({ ...vnDayRange(from, to), page: String(page), pageSize: String(PAGE_SIZE), ...Object.fromEntries(JSON.parse(textKey) as [string, string][]) }),
    [from, to, page, textKey],
  )
  const options = useMemo(
    () => (incidentMode && access ? { method: 'POST' as const, body: { ...filters, ...access } } : undefined),
    [incidentMode, access, filters],
  )
  const path = incidentMode ? (access ? '/admin/audit-logs/search' : null) : `/admin/audit-logs?${new URLSearchParams(filters)}`
  const logs = useApi<Page<AuditLogItem>>(path, options)
  const items = logs.data?.items ?? []
  const issues = fieldErrors(logs.error)
  const incidentError = incidentMode ? (issues.incidentId ?? issues.reason)?.[0] : undefined

  const only = (entries: [string, string][]) => setParams(new URLSearchParams([...(incidentMode ? [['incident', '1']] : []), ...entries]))
  const clear = () => only([])

  function handleFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const entries = [...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value).trim()] as [string, string])
    only(entries.filter(([, value]) => value !== ''))
  }

  function switchMode(incident: boolean) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (incident) next.set('incident', '1')
    else {
      next.delete('incident')
      setAccess(null)
    }
    setParams(next)
  }

  function goToPage(target: number) {
    const next = new URLSearchParams(params)
    next.set('page', String(target))
    setParams(next)
  }

  return (
    <main className="mx-auto max-w-container-max px-gutter py-10 md:py-14">
      <Seo title="Nhật ký thao tác" description="Tra cứu nhật ký thao tác của hệ thống APC." path="/admin/audit-logs" robots="noindex, nofollow" />
      <Breadcrumb items={[{ label: 'quản trị', to: '/admin' }, { label: 'audit log' }]} />
      <div className="mt-4 border-b-2 border-ink pb-6">
        <p className="font-code text-xs font-bold uppercase text-apc-blue">chỉ xem, không sửa hay xóa</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-ink md:text-4xl">Nhật ký thao tác</h1>
      </div>

      {scope && (
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Phạm vi nhật ký">
          <button type="button" aria-pressed={!incidentMode} className={pillClass(!incidentMode)} onClick={() => switchMode(false)}>
            Theo quyền của tôi
          </button>
          <button type="button" aria-pressed={incidentMode} className={pillClass(incidentMode)} onClick={() => switchMode(true)}>
            Theo mã sự cố
          </button>
        </div>
      )}

      {incidentMode && (!access || incidentError) ? (
        <IncidentGate submitLabel="Xem nhật ký" onSubmit={setAccess} {...(incidentError ? { error: incidentError } : {})}>
          Nhật ký {scope} nằm ngoài quyền thường ngày của bạn, chỉ xem được khi có sự cố đã ghi trong sổ sự cố. Mỗi lần xem đều được ghi nhật ký.
        </IncidentGate>
      ) : (
        <>
          <form key={params.toString()} onSubmit={handleFilter} className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className={labelClass}>
              Từ ngày
              <input type="date" name="from" className={inputClass} defaultValue={from} required />
            </label>
            <label className={labelClass}>
              Đến ngày
              <input type="date" name="to" className={inputClass} defaultValue={to} required />
            </label>
            <label className={labelClass}>
              Người thực hiện
              <input name="actor" className={inputClass} placeholder="tên đăng nhập, tên tác vụ" maxLength={200} defaultValue={params.get('actor') ?? ''} {...NO_PRIVATE} />
            </label>
            <label className={labelClass}>
              Kết quả
              <select name="result" className={inputClass} defaultValue={params.get('result') ?? ''}>
                <option value="">Tất cả</option>
                {Object.entries(RESULT_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              Hành động
              <input name="action" className={inputClass} placeholder="account.lock" maxLength={100} pattern="[a-z_.]+" title="Dạng account.lock" defaultValue={params.get('action') ?? ''} />
            </label>
            <label className={labelClass}>
              Loại đối tượng
              <input name="targetType" className={inputClass} placeholder="USER" maxLength={100} pattern="\w+" title="Dạng USER, EVENT" defaultValue={params.get('targetType') ?? ''} />
            </label>
            <label className={labelClass}>
              ID đối tượng
              <input name="targetId" className={inputClass} placeholder="ID nội bộ" maxLength={200} defaultValue={params.get('targetId') ?? ''} {...NO_PRIVATE} />
            </label>
            <div className="flex flex-wrap items-end gap-3">
              <Button type="submit">Lọc</Button>
              {filtered && <Button type="button" variant="outline" onClick={clear}>Xóa bộ lọc</Button>}
            </div>
          </form>

          <div className="mt-8">
            <AsyncState
              loading={logs.loading}
              error={logs.error}
              empty={items.length === 0}
              emptyText={filtered ? 'Không có dòng nhật ký nào khớp bộ lọc.' : `Chưa có dòng nhật ký nào trong ${DEFAULT_DAYS} ngày qua.`}
              emptyAction={filtered ? <Button type="button" variant="outline" onClick={clear}>Xóa bộ lọc</Button> : undefined}
              onRetry={logs.reload}
            >
              <ul className="grid gap-1">
                {items.map((log) => (
                  <li key={log.id} className="flex flex-col justify-between gap-3 border-b-2 border-ink/20 py-5 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <p className="font-code text-xs font-bold uppercase text-apc-blue">{CATEGORY_LABEL[log.category]}</p>
                      <h2 className="mt-1 break-all font-code text-lg font-bold">
                        <Link
                          className="hover:text-apc-red"
                          to={{ pathname: `/admin/audit-logs/${log.id}`, search: params.toString() }}
                          state={access ? { access } : undefined}
                        >
                          {log.action}
                        </Link>
                      </h2>
                      <p className="mt-1 break-words text-[15px]">{actorLabel(log)}</p>
                      <p className="mt-1 break-all font-code text-xs text-muted">{log.targetType}{log.targetId ? ` · ${log.targetId}` : ''}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
                      <span className={`font-code text-xs font-bold ${log.result === 'FAILURE' ? 'text-apc-red' : 'text-ink'}`}>{RESULT_LABEL[log.result]}</span>
                      <time dateTime={log.createdAt} className="font-code text-xs text-muted">{formatDateTime(log.createdAt)}</time>
                    </div>
                  </li>
                ))}
              </ul>
              {logs.data && logs.data.total > PAGE_SIZE && (
                <div className="mt-8 flex justify-center">
                  <Pagination currentPage={page} totalPages={Math.ceil(logs.data.total / PAGE_SIZE)} onPageChange={goToPage} />
                </div>
              )}
            </AsyncState>
          </div>
        </>
      )}
    </main>
  )
}
