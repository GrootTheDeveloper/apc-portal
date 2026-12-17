import { useMemo, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Breadcrumb } from '../../../components/Breadcrumb'
import { type IncidentAccess, IncidentGate } from '../../../components/IncidentGate'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { formatDateTime } from '../../../lib/format'
import { actorLabel, type AuditLogDetail, CATEGORY_LABEL, RESULT_LABEL } from './types'

/**
 * Chi tiết một dòng nhật ký (B4), chỉ đọc. Dòng ngoài quyền: API trả 403 thì hỏi mã sự cố + lý do rồi gửi bằng POST.
 * Mở từ danh sách theo mã sự cố thì mang theo `access` qua `location.state`.
 */
export function AuditLogDetailPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const [access, setAccess] = useState<IncidentAccess | null>((location.state as { access?: IncidentAccess } | null)?.access ?? null)
  const options = useMemo(() => (access ? { method: 'POST' as const, body: access } : undefined), [access])
  const log = useApi<AuditLogDetail>(id ? `/admin/audit-logs/${id}${access ? '/metadata' : ''}` : null, options)
  const item = log.data
  const incidentError = access && log.error?.status === 422 ? 'Mã sự cố có dạng INC-YYYYMMDD-NN, lý do ít nhất 3 ký tự.' : undefined
  const needsIncident = (!access && log.error?.status === 403) || !!incidentError

  const rows: [string, string | null][] = item
    ? [
        ['Thời gian', formatDateTime(item.createdAt)],
        ['Người thực hiện', actorLabel(item)],
        ['Vai trò', item.actorRole],
        ['Địa chỉ IP', item.ipAddress],
        ['Trình duyệt', item.userAgent],
        ['Loại nhật ký', CATEGORY_LABEL[item.category]],
        ['Đối tượng', [item.targetType, item.targetId].filter(Boolean).join(' · ')],
        ['Kết quả', RESULT_LABEL[item.result]],
        ['Lý do', item.reason],
        ['Mã sự cố', item.incidentId],
      ]
    : []

  return (
    <main className="mx-auto max-w-4xl px-gutter py-10 md:py-14">
      <Seo title="Chi tiết nhật ký" description="Một dòng nhật ký thao tác của hệ thống APC." path="/admin/audit-logs" robots="noindex, nofollow" />
      <Breadcrumb
        items={[
          { label: 'quản trị', to: '/admin' },
          { label: 'audit log', to: `/admin/audit-logs${location.search}` },
          { label: 'chi tiết' },
        ]}
      />
      {needsIncident ? (
        <IncidentGate submitLabel="Xem nhật ký" onSubmit={setAccess} {...(incidentError ? { error: incidentError } : {})}>
          Dòng nhật ký này nằm ngoài quyền thường ngày của bạn, chỉ xem được khi có sự cố đã ghi trong sổ sự cố. Mỗi lần xem đều được ghi nhật ký.
        </IncidentGate>
      ) : (
        <div className="mt-6">
          <AsyncState loading={log.loading} error={log.error} empty={!item} emptyText="Không tìm thấy dòng nhật ký." onRetry={log.reload}>
            {item && (
              <>
                <div className="border-b-2 border-ink pb-6">
                  <p className="font-code text-xs font-bold uppercase text-apc-blue">nhật ký {CATEGORY_LABEL[item.category]}</p>
                  <h1 className="mt-2 break-all font-display text-3xl font-extrabold text-ink md:text-4xl">{item.action}</h1>
                </div>
                <dl className="mt-7 grid gap-x-8 gap-y-4 sm:grid-cols-[200px_1fr]">
                  {rows.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="font-code text-xs font-bold uppercase text-muted">{label}</dt>
                      <dd className="min-w-0 break-words text-[17px] [overflow-wrap:anywhere]">{value || 'Không có'}</dd>
                    </div>
                  ))}
                </dl>
                <section className="mt-7 rounded-2xl bg-soft p-5">
                  <h2 className="font-code text-xs font-bold uppercase">Thay đổi</h2>
                  {item.metadata ? (
                    <pre className="mt-3 whitespace-pre-wrap font-code text-[14px] [overflow-wrap:anywhere]">{JSON.stringify(item.metadata, null, 2)}</pre>
                  ) : (
                    <p className="mt-2 text-[15px] text-muted">Không có chi tiết kèm theo.</p>
                  )}
                </section>
              </>
            )}
          </AsyncState>
        </div>
      )}
    </main>
  )
}
