import { useState } from 'react'
import { useParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { buttonClass } from '../../../../components/buttonClass'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { api } from '../../../../lib/api'
import { formatDateTime } from '../../../../lib/format'
import type { DocumentItem, DocumentVersion } from '../types'
import { fileSize } from '../types'

export function AdminDocumentVersionsPage() {
  const { id } = useParams<{ id: string }>()
  const document = useApi<DocumentItem>(id ? `/admin/documents/${id}` : null)
  const versions = useApi<DocumentVersion[]>(id ? `/admin/documents/${id}/versions` : null)
  const [restoreVersion, setRestoreVersion] = useState<DocumentVersion | null>(null)

  async function restore(values: { reason: string }) {
    if (!id || !document.data || !restoreVersion) return
    await api(`/admin/documents/${id}/versions/${restoreVersion.id}/restore`, {
      method: 'POST',
      body: { ...values, updatedAt: document.data.updatedAt },
    })
    setRestoreVersion(null)
    document.reload()
    versions.reload()
  }

  const items = versions.data ?? []
  return (
    <main>
      <AsyncState loading={document.loading || versions.loading} error={document.error ?? versions.error} empty={!document.data} emptyText="Không tìm thấy tài liệu." onRetry={() => { document.reload(); versions.reload() }}>
        {document.data && <>
          <Seo title={`Phiên bản · ${document.data.title}`} description="Lịch sử phiên bản tài liệu nội bộ APC." path={`/admin/documents/${id}/versions`} robots="noindex, nofollow" />
          <AdminPanel filters={<h1 className="admin-title">Các phiên bản · {document.data.title}</h1>}>
            <AsyncState loading={versions.loading} error={versions.error} empty={items.length === 0} emptyText="Tài liệu chưa có phiên bản." onRetry={versions.reload}>
              <div className="admin-scroll"><table className="admin-table"><thead><tr><th>Phiên bản</th><th>Thao tác</th></tr></thead><tbody>
                {items.map((version) => (
                  <tr key={version.id}><td>
                    <div>
                      <h2 className="font-display text-lg font-extrabold">Phiên bản {version.versionNumber}{version.isCurrent ? ' · hiện hành' : ''}</h2>
                      <p className="mt-1 text-sm text-muted">{version.storedFile.originalName} · {fileSize(version.storedFile.size)} · {version.storedFile.scanStatus === 'CLEAN' ? 'Đã quét sạch' : 'Đang cách ly'}</p>
                      <p className="mt-1 text-xs text-muted">Tải lên bởi {version.uploadedBy.fullName} · {formatDateTime(version.createdAt)}</p>
                    </div>
                    </td><td><div className="flex flex-wrap gap-2">
                      {version.storedFile.scanStatus === 'CLEAN' && <a className={buttonClass('outline')} href={`/api/portal/documents/${id}/versions/${version.id}/download`}>Tải bản này</a>}
                      {!version.isCurrent && <Button type="button" variant="outline" onClick={() => setRestoreVersion(version)}>Khôi phục bản này</Button>}
                    </div>
                  </td></tr>
                ))}
              </tbody></table></div>
            </AsyncState>
          </AdminPanel>
          <ConfirmDialog
            open={!!restoreVersion}
            title="Khôi phục phiên bản?"
            description={<>Nội dung của phiên bản <strong>{restoreVersion?.versionNumber}</strong> sẽ trở thành bản hiện hành bằng cách tạo một phiên bản mới. Các bản cũ vẫn được giữ.</>}
            confirmLabel="Tạo phiên bản khôi phục"
            onConfirm={restore}
            onClose={() => setRestoreVersion(null)}
            onReload={() => { document.reload(); versions.reload() }}
          />
        </>}
      </AsyncState>
    </main>
  )
}
