import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { inputClass, labelClass } from '../../../components/formClass'
import { type IncidentAccess, IncidentGate } from '../../../components/IncidentGate'
import { Pagination } from '../../../components/Pagination'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { type Page } from '../../../lib/api'
import { hasAnyRole } from '../../../lib/auth'
import { formatDateTime, fromVnDatetimeInput } from '../../../lib/format'
import { StatusBadge } from './StatusBadge'
import { type DeliveryItem, INCIDENT_NOTE, STATUS_LABEL, STATUSES, TYPE_LABEL, typeLabel, VIEWER_ROLES } from './types'

const PAGE_SIZE = 20

/**
 * Theo dõi email giao dịch (O3, NTF-04). Trưởng ban: ban mình; BOARD: tất cả; TECH_ADMIN: chỉ metadata, sau khi
 * nhập mã sự cố + lý do (gửi bằng POST, không đặt trên URL). Bộ lọc và trang lưu trên URL.
 */
export function AdminEmailDeliveriesListPage() {
  const { user } = useAuth()
  const incidentMode = !hasAnyRole(user, VIEWER_ROLES)
  const [params, setParams] = useSearchParams()
  const [access, setAccess] = useState<IncidentAccess | null>(null)
  const page = Math.max(1, Number(params.get('page')) || 1)
  const status = params.get('status') ?? ''
  const type = params.get('type') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const filtered = !!(status || type || from || to)

  const filters = useMemo(
    () => ({
      page,
      pageSize: PAGE_SIZE,
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
      ...(from ? { from: fromVnDatetimeInput(`${from}T00:00`) } : {}),
      ...(to ? { to: fromVnDatetimeInput(`${to}T23:59`) } : {}),
    }),
    [page, status, type, from, to],
  )
  const options = useMemo(
    () => (incidentMode && access ? { method: 'POST' as const, body: { ...filters, ...access } } : undefined),
    [incidentMode, access, filters],
  )
  const path = incidentMode ? (access ? '/admin/email-deliveries/search' : null) : `/admin/email-deliveries?${new URLSearchParams(Object.entries(filters).map(([key, value]) => [key, String(value)]))}`
  const deliveries = useApi<Page<DeliveryItem>>(path, options)
  const items = deliveries.data?.items ?? []

  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next)
  }

  // 422 từ quyền INCIDENT: sai dạng mã hoặc thiếu lý do → quay lại form, giữ thông báo.
  const incidentError = incidentMode && access && deliveries.error?.status === 422 ? deliveries.error.message : undefined

  return (
    <main>
      <Seo title="Email giao dịch" description="Theo dõi trạng thái gửi email của hệ thống APC." path="/admin/email-deliveries" robots="noindex, nofollow" />
      <h1 className="sr-only">Email giao dịch</h1>

      {incidentMode && (!access || incidentError) ? (
        <IncidentGate submitLabel="Xem email" onSubmit={setAccess} {...(incidentError ? { error: incidentError } : {})}>
          {INCIDENT_NOTE}
        </IncidentGate>
      ) : (
        <AdminPanel
          filters={
            <>
              <label className={labelClass}>
                Trạng thái
                <select className={inputClass} value={status} onChange={(event) => update('status', event.target.value)}>
                  <option value="">Tất cả</option>
                  {STATUSES.map((value) => (
                    <option key={value} value={value}>{STATUS_LABEL[value]}</option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Loại email
                <select className={inputClass} value={type} onChange={(event) => update('type', event.target.value)}>
                  <option value="">Tất cả</option>
                  {Object.entries(TYPE_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Từ ngày
                <input type="date" className={inputClass} value={from} max={to || undefined} onChange={(event) => update('from', event.target.value)} />
              </label>
              <label className={labelClass}>
                Đến ngày
                <input type="date" className={inputClass} value={to} min={from || undefined} onChange={(event) => update('to', event.target.value)} />
              </label>
              {filtered && <Button type="button" variant="outline" onClick={() => setParams(new URLSearchParams())}>Xóa bộ lọc</Button>}
            </>
          }
        >
            <AsyncState
              loading={deliveries.loading}
              error={deliveries.error}
              empty={items.length === 0}
              emptyText={filtered ? 'Không có email nào khớp bộ lọc.' : 'Chưa có email nào được gửi.'}
              emptyAction={filtered ? <Button type="button" variant="outline" onClick={() => setParams(new URLSearchParams())}>Xóa bộ lọc</Button> : undefined}
              onRetry={deliveries.reload}
            >
              <div className="admin-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Loại email</th>
                      {!incidentMode && <th>Người nhận</th>}
                      <th>Ban</th>
                      <th>Trạng thái</th>
                      <th className="text-right">Lần thử</th>
                      <th>Tạo lúc</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link to={{ pathname: `/admin/email-deliveries/${item.id}`, search: params.toString() }} state={access ? { access } : undefined}>
                            {typeLabel(item.type)}
                          </Link>
                        </td>
                        {!incidentMode && <td className="break-all">{item.recipient ?? '—'}</td>}
                        <td>{item.department?.name ?? 'Toàn câu lạc bộ'}</td>
                        <td>
                          <StatusBadge status={item.status} />
                        </td>
                        <td className="text-right">{item.attempts}</td>
                        <td className="whitespace-nowrap">{formatDateTime(item.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {deliveries.data && deliveries.data.total > deliveries.data.pageSize && (
                <div className="admin-body">
                  <Pagination currentPage={page} totalPages={Math.ceil(deliveries.data.total / deliveries.data.pageSize)} onPageChange={(next) => update('page', String(next))} />
                </div>
              )}
            </AsyncState>
        </AdminPanel>
      )}
    </main>
  )
}
