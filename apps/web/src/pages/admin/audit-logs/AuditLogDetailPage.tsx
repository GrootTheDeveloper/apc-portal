import { useMemo, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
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
    <main>
      <Seo title="Chi tiết nhật ký" description="Một dòng nhật ký thao tác của hệ thống APC." path="/admin/audit-logs" robots="noindex, nofollow" />
      {needsIncident ? (
        <IncidentGate submitLabel="Xem nhật ký" onSubmit={setAccess} {...(incidentError ? { error: incidentError } : {})}>
          Dòng nhật ký này nằm ngoài quyền thường ngày của bạn, chỉ xem được khi có sự cố đã ghi trong sổ sự cố. Mỗi lần xem đều được ghi nhật ký.
        </IncidentGate>
      ) : (
        <div>
          <AsyncState loading={log.loading} error={log.error} empty={!item} emptyText="Không tìm thấy dòng nhật ký." onRetry={log.reload}>
            {item && (
              <>
                <AdminPanel filters={<><h1 className="admin-title">{item.action}</h1><span className={`admin-badge ${item.result === 'SUCCESS' ? 'admin-badge-blue' : 'admin-badge-red'}`}>{RESULT_LABEL[item.result]}</span></>}>
                <dl className="admin-body admin-fields">
                  {rows.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value || 'Không có'}</dd>
                    </div>
                  ))}
                </dl>
                </AdminPanel>
                <AdminPanel>
                  <h2 className="admin-h2">Thay đổi</h2>
                  {item.metadata ? (
                    <pre className="admin-body whitespace-pre-wrap font-code text-[14px] [overflow-wrap:anywhere]">{JSON.stringify(item.metadata, null, 2)}</pre>
                  ) : (
                    <p className="admin-body text-muted">Không có chi tiết kèm theo.</p>
                  )}
                </AdminPanel>
              </>
            )}
          </AsyncState>
        </div>
      )}
    </main>
  )
}
