import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { inputClass, labelClass } from '../../../../components/formClass'
import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass } from '../../../../components/buttonClass'
import { Pagination } from '../../../../components/Pagination'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import { formatDateTime } from '../../../../lib/format'
import type { DocumentItem } from '../types'

export function AdminDocumentsListPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page') || 1)
  const status = params.get('status') || 'ALL'
  const { data, loading, error, reload } = useApi<Page<DocumentItem>>(`/admin/documents?page=${page}&pageSize=20&status=${status}`)
  const documents = data?.items ?? []

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value === 'ALL' || value === '') next.delete(key)
    else next.set(key, value)
    if (key !== 'page') next.set('page', '1')
    setParams(next)
  }

  return (
    <main>
      <Seo title="Tài liệu nội bộ" description="Quản lý thư viện tài liệu APC." path="/admin/documents" robots="noindex, nofollow" />
      <h1 className="sr-only">Tài liệu</h1>
      <AdminPanel
        filters={
          <label className={labelClass}>
            Trạng thái
            <select className={inputClass} value={status} onChange={(event) => updateParam('status', event.target.value)}>
              <option value="ALL">Tất cả</option>
              <option value="ACTIVE">Đang hoạt động</option>
              <option value="ARCHIVED">Đã lưu trữ</option>
            </select>
          </label>
        }
        actions={<Link to="/admin/documents/upload" className={buttonClass('primary')}>+ Tải tài liệu lên</Link>}
      >
        <AsyncState loading={loading} error={error} empty={documents.length === 0} emptyText="Chưa có tài liệu phù hợp." onRetry={reload}>
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Tài liệu</th>
                  <th>Danh mục</th>
                  <th>Phạm vi</th>
                  <th>Phiên bản</th>
                  <th>Trạng thái</th>
                  <th>Cập nhật</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((document) => (
                  <tr key={document.id}>
                    <td><Link to={`/admin/documents/${document.id}`}>{document.title}</Link></td>
                    <td>{document.category}</td>
                    <td>{document.scope === 'CLUB' ? 'Toàn câu lạc bộ' : document.department?.name ?? 'Ban lưu trữ'}</td>
                    <td>{document.currentVersion ? `${document.currentVersion.versionNumber} · ${document.currentVersion.originalName}` : 'Chưa có'}</td>
                    <td><span className={`admin-badge ${document.status === 'ACTIVE' ? 'admin-badge-blue' : ''}`}>{document.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã lưu trữ'}</span></td>
                    <td className="whitespace-nowrap">{formatDateTime(document.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && data.total > data.pageSize && (
            <div className="admin-body">
              <Pagination currentPage={page} totalPages={Math.ceil(data.total / data.pageSize)} onPageChange={(nextPage) => updateParam('page', String(nextPage))} />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
