import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { Pagination } from '../../../components/Pagination'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { formatDateTime } from '../../../lib/format'
import { type Mailing, mailingStatus } from './types'

const PAGE_SIZE = 20
const who = (item: Mailing) => (item.status === 'SENT' ? item.sentBy : item.createdBy)?.fullName ?? 'Không rõ'
const when = (item: Mailing) => (item.status === 'SENT' && item.sentAt ? `Gửi ${formatDateTime(item.sentAt)}` : `Sửa ${formatDateTime(item.updatedAt)}`)

/** Thư Ban Chủ nhiệm tự soạn: nháp đứng trước, rồi thư đã gửi. */
export function AdminMailingListPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const list = useApi<Page<Mailing>>(`/admin/mailings?page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })

  return (
    <main>
      <Seo title="Soạn thư" description="Thư Ban Chủ nhiệm CLB APC tự soạn." path="/admin/mailings" robots="noindex, nofollow" />
      <h1 className="sr-only">Soạn thư</h1>
      <ListHead
        action={
          <Link to="/admin/mailings/new" className={buttonClass()}>
            <Icon name="edit" className="text-[20px]" />
            Soạn thư mới
          </Link>
        }
      />
      <AsyncState
        loading={list.loading}
        error={list.error}
        refreshing={list.refreshing}
        empty={list.data?.total === 0}
        emptyText="Chưa có thư nào"
        emptyNote='Bạn bấm "Soạn thư mới" để viết thư đầu tiên nhé.'
        onRetry={list.reload}
      >
        <AdminPanel>
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Tiêu đề</th>
                  <th className="max-sm:hidden">Người nhận</th>
                  <th>Tình trạng</th>
                  <th className="max-sm:hidden">Người viết hoặc gửi</th>
                </tr>
              </thead>
              <tbody>
                {list.data?.items.map((item) => {
                  const status = mailingStatus(item)
                  const to = `/admin/mailings/${item.id}`
                  return (
                    // Bấm chỗ nào trên dòng cũng mở; bàn phím dùng liên kết ở tiêu đề.
                    <tr key={item.id} className="cursor-pointer" onClick={(event) => !(event.target as Element).closest('a') && navigate(to)}>
                      <td className="max-sm:!min-w-0">
                        <Link to={to} className="break-words">{item.subject}</Link>
                        <p className="text-[14px] text-muted sm:hidden">{item.audienceLabel ?? 'Nhóm không còn'}</p>
                        <p className="text-[14px] text-muted sm:hidden">{who(item)}, {when(item).toLowerCase()}</p>
                      </td>
                      <td className="max-sm:hidden">{item.audienceLabel ?? 'Nhóm không còn'}</td>
                      <td className="max-sm:w-[110px]">
                        <span className={`admin-badge admin-badge-${status.tone} max-sm:!whitespace-normal`}>{status.label}</span>
                      </td>
                      <td className="max-sm:hidden">
                        {who(item)}
                        <p className="whitespace-nowrap text-[14px] text-muted">{when(item)}</p>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {list.data && list.data.total > PAGE_SIZE && (
            <div className="p-3">
              <Pagination currentPage={page} totalPages={Math.ceil(list.data.total / PAGE_SIZE)} onPageChange={(next) => setParams({ page: String(next) })} />
            </div>
          )}
        </AdminPanel>
      </AsyncState>
    </main>
  )
}
