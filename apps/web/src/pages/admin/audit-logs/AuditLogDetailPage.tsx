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
  const incidentError = access && log.error?.status === 422 ? 'Bạn nhập mã sự cố theo dạng INC-YYYYMMDD-NN và ghi lý do từ 3 ký tự trở lên nhé.' : undefined
  const needsIncident = (!access && log.error?.status === 403) || !!incidentError

  const rows: [string, string | null][] = item
    ? [
        ['Thời gian', formatDateTime(item.createdAt)],
        ['Người thực hiện', item.actor ? `${item.actor.fullName} (${item.actor.username})` : actorLabel(item)],
        ['Vai trò', item.actorRole],
        // API chỉ trả hai ô này cho người được xem.
        ...(item.ipAddress !== undefined ? ([['Địa chỉ IP', item.ipAddress], ['Trình duyệt', item.userAgent ?? null]] as [string, string | null][]) : []),
        ['Mã việc', item.action],
        ['Loại nhật ký', CATEGORY_LABEL[item.category]],
        ['Đối tượng', [item.targetType, item.targetId].filter(Boolean).join(' · ')],
        ['Kết quả', RESULT_LABEL[item.result]],
        ['Lý do', item.reason],
        ['Mã sự cố', item.incidentId],
      ]
    : []

  return (
    <main>
      <Seo title="Chi tiết nhật ký" description="Chi tiết một việc đã được ghi trong nhật ký của APC Portal." path="/admin/audit-logs" robots="noindex, nofollow" />
      {needsIncident ? (
        <IncidentGate submitLabel="Xem nhật ký" onSubmit={setAccess} {...(incidentError ? { error: incidentError } : {})}>
          Dòng này chỉ xem được khi có sự cố đã ghi trong sổ sự cố. Mỗi lần xem đều được ghi lại.
        </IncidentGate>
      ) : (
        <div>
          <AsyncState loading={log.loading} skeleton="record" error={log.error} empty={!item} emptyText="Tụi mình không tìm thấy dòng nhật ký này." onRetry={log.reload}>
            {item && (
              <>
                <AdminPanel filters={<><h1 className="admin-title">{`${actorLabel(item)} ${item.summary}`}</h1><span className={`admin-badge ${item.result === 'SUCCESS' ? 'admin-badge-blue' : 'admin-badge-red'}`}>{RESULT_LABEL[item.result]}</span></>}>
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
                  {item.change && (
                    <dl className="admin-body admin-fields">
                      <div><dt>Trước</dt><dd>{item.change.before.join(', ')}</dd></div>
                      <div><dt>Sau</dt><dd>{item.change.after.join(', ')}</dd></div>
                    </dl>
                  )}
                  {item.metadata ? (
                    <pre className="admin-body whitespace-pre-wrap font-code text-[14px] [overflow-wrap:anywhere]">{JSON.stringify(item.metadata, null, 2)}</pre>
                  ) : (
                    !item.change && <p className="admin-body text-muted">Việc này không có chi tiết kèm theo.</p>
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
