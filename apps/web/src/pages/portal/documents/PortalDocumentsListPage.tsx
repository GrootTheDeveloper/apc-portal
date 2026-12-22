import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Pagination } from '../../../components/Pagination'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { formatDateTime } from '../../../lib/format'
import type { DocumentItem } from '../../admin/documents/types'

export function PortalDocumentsListPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page') || 1)
  const { data, loading, error, reload } = useApi<Page<DocumentItem>>(`/portal/documents?page=${page}&pageSize=20`)
  const documents = data?.items ?? []
  function changePage(nextPage: number) {
    const next = new URLSearchParams(params)
    next.set('page', String(nextPage))
    setParams(next)
  }
  return (
    <main>
      <Seo title="Tài liệu của bạn" description="Thư viện tài liệu nội bộ APC dành cho thành viên." path="/portal/documents" robots="noindex, nofollow" />
      <h1 className="portal-title">Tài liệu của bạn</h1>
      <AdminPanel>
        <AsyncState loading={loading} error={error} empty={documents.length === 0} emptyText="Hiện chưa có tài liệu nào được cấp cho bạn." onRetry={reload}>
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Tài liệu</th>
                  <th>Danh mục</th>
                  <th>Phạm vi</th>
                  <th>Cập nhật</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((document) => (
                  <tr key={document.id}>
                    <td>
                      <Link to={`/portal/documents/${document.id}`}>{document.title}</Link>
                      {document.description && <div className="line-clamp-2 text-[14px] text-muted">{document.description}</div>}
                    </td>
                    <td>{document.category}</td>
                    <td>{document.scope === 'CLUB' ? 'Toàn câu lạc bộ' : document.department?.name}</td>
                    <td className="whitespace-nowrap">{formatDateTime(document.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && data.total > data.pageSize && (
            <div className="admin-body">
              <Pagination currentPage={page} totalPages={Math.ceil(data.total / data.pageSize)} onPageChange={changePage} />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
