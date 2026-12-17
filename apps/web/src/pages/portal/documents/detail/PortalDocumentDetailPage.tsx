import { useParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass } from '../../../../components/buttonClass'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { formatDateTime } from '../../../../lib/format'
import type { DocumentItem } from '../../../admin/documents/types'
import { fileSize } from '../../../admin/documents/types'

export function PortalDocumentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, reload } = useApi<DocumentItem>(id ? `/portal/documents/${id}` : null)
  return (
    <main>
      <AsyncState loading={loading} error={error} empty={!data} emptyText="Không tìm thấy tài liệu." onRetry={reload}>
        {data && <>
          <Seo title={data.title} description="Tài liệu nội bộ APC dành cho thành viên." path={`/portal/documents/${id}`} robots="noindex, nofollow" />
          <AdminPanel
            filters={<h1 className="admin-title">{data.title}</h1>}
            actions={
              data.currentVersion?.scanStatus === 'CLEAN' && (
                <a className={buttonClass('primary')} href={`/api/portal/documents/${id}/versions/${data.currentVersion.id}/download`}>
                  Tải tài liệu
                </a>
              )
            }
          >
            <div className="admin-body">
              {data.description && <p className="mb-3 whitespace-pre-line [overflow-wrap:anywhere]">{data.description}</p>}
              <dl className="admin-fields">
                <div>
                  <dt>Danh mục</dt>
                  <dd>{data.category}</dd>
                </div>
                <div>
                  <dt>Phạm vi</dt>
                  <dd>{data.scope === 'CLUB' ? 'Toàn câu lạc bộ' : data.department?.name}</dd>
                </div>
                <div>
                  <dt>Cập nhật</dt>
                  <dd>{formatDateTime(data.updatedAt)}</dd>
                </div>
                <div>
                  <dt>Phiên bản hiện hành</dt>
                  <dd>
                    {data.currentVersion?.scanStatus === 'CLEAN'
                      ? `${data.currentVersion.originalName} · phiên bản ${data.currentVersion.versionNumber} · ${fileSize(data.currentVersion.size)}`
                      : 'Tệp đang được quét bảo mật. Vui lòng thử lại sau.'}
                  </dd>
                </div>
              </dl>
            </div>
          </AdminPanel>
        </>}
      </AsyncState>
    </main>
  )
}
