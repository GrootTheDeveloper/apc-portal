import { useNavigate } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import type { AboutData } from '../../../about/types'
import type { DocumentItem } from '../types'
import { DocumentForm } from '../DocumentForm'

export function AdminDocumentUploadPage() {
  const navigate = useNavigate()
  const about = useApi<AboutData>('/public/about')
  return (
    <main>
      <Seo title="Tải tài liệu lên" description="Tải tài liệu nội bộ APC." path="/admin/documents/upload" robots="noindex, nofollow" />
      <h1 className="sr-only">Tải tài liệu lên</h1>
      <p className="admin-note">Tệp được quét mã độc trước khi thành viên tải được.</p>
      <AdminPanel>
        <AsyncState loading={about.loading} error={about.error} empty={!about.data} emptyText="Chưa tải được danh sách ban." onRetry={about.reload}>
          {about.data && <DocumentForm departments={about.data.departments} onSaved={(document: DocumentItem) => navigate(`/admin/documents/${document.id}`)} />}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
