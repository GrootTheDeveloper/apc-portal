import { type FormEvent, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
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
import { actorLabel, type AuditLogItem, CATEGORY_LABEL, incidentScope, RESULT_LABEL, validDay, vnDay, vnDayRange } from './types'

const PAGE_SIZE = 20
const DEFAULT_DAYS = 7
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
  const from = validDay(params.get('from')) ?? vnDay(1 - DEFAULT_DAYS)
  const to = validDay(params.get('to')) ?? vnDay(0)
  const texts = TEXT_FILTERS.flatMap((key) => (params.get(key) ? [[key, params.get(key)!] as const] : []))
  const textKey = JSON.stringify(texts)
  const filtered = texts.length > 0 || params.has('from') || params.has('to')

  const filters = useMemo(
    () => ({ ...vnDayRange(from, to), page: String(page), pageSize: String(PAGE_SIZE), ...Object.fromEntries(JSON.parse(textKey) as [string, string][]) }),
    [from, to, page, textKey],
  )
  const options = useMemo(
    () => (incidentMode && access ? { method: 'POST' as const, body: { ...filters, ...access } } : undefined),
    [incidentMode, access, filters],
  )
  const path = incidentMode ? (access ? '/admin/audit-logs/search' : null) : `/admin/audit-logs?${new URLSearchParams(filters)}`
  const logs = useApi<Page<AuditLogItem>>(path, options, { keepPrevious: true })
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
    <main>
      <Seo title="Nhật ký thao tác" description="Tra cứu nhật ký thao tác của hệ thống APC." path="/admin/audit-logs" robots="noindex, nofollow" />
      <h1 className="sr-only">Nhật ký thao tác</h1>

      {scope && (
        <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label="Phạm vi nhật ký">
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
        <section className="admin-panel">
          <form key={params.toString()} onSubmit={handleFilter} className="admin-toolbar">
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

          <AsyncState
              loading={logs.loading}
              error={logs.error}
              refreshing={logs.refreshing}
              empty={items.length === 0}
              emptyText={filtered ? 'Không có dòng nhật ký nào khớp bộ lọc.' : `Chưa có dòng nhật ký nào trong ${DEFAULT_DAYS} ngày qua.`}
              emptyAction={filtered ? <Button type="button" variant="outline" onClick={clear}>Xóa bộ lọc</Button> : undefined}
              onRetry={logs.reload}
            >
              <div className="admin-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Hành động</th>
                      <th>Người thực hiện</th>
                      <th>Đối tượng</th>
                      <th>Loại</th>
                      <th>Kết quả</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap">
                          <time dateTime={log.createdAt}>{formatDateTime(log.createdAt)}</time>
                        </td>
                        <td>
                          <Link to={{ pathname: `/admin/audit-logs/${log.id}`, search: params.toString() }} state={access ? { access } : undefined}>
                            {log.action}
                          </Link>
                        </td>
                        <td>{actorLabel(log)}</td>
                        <td className="break-all">{log.targetType}{log.targetId ? ` · ${log.targetId}` : ''}</td>
                        <td>{CATEGORY_LABEL[log.category]}</td>
                        <td>
                          <span className={`admin-badge ${log.result === 'FAILURE' ? 'admin-badge-red' : 'admin-badge-blue'}`}>{RESULT_LABEL[log.result]}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {logs.data && logs.data.total > PAGE_SIZE && (
                <div className="admin-body">
                  <Pagination currentPage={page} totalPages={Math.ceil(logs.data.total / PAGE_SIZE)} onPageChange={goToPage} />
                </div>
              )}
            </AsyncState>
        </section>
      )}
    </main>
  )
}
