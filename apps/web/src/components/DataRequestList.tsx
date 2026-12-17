import { Link, useSearchParams } from 'react-router-dom'

import { useApi } from '../hooks/useApi'
import type { Page } from '../lib/api'
import { type AdminDataRequest, type DataRequest, STATUS_LABEL, TYPE_LABEL } from '../lib/dataRequests'
import { formatDateTime } from '../lib/format'
import { AdminPanel } from './AdminPanel'
import { AsyncState } from './AsyncState'
import { Button } from './Button'
import { DataRequestBadge } from './DataRequestInfo'
import { inputClass, labelClass } from './formClass'
import { Pagination } from './Pagination'

const PAGE_SIZE = 20

type Props = {
  /** Cũng là đường dẫn API và tiền tố trang chi tiết. */
  base: '/portal/data-requests' | '/admin/data-requests'
  emptyText: string
}

/** Danh sách yêu cầu dữ liệu, dùng cho cả thành viên và quản trị; bộ lọc và trang nằm trên URL. */
export function DataRequestList({ base, emptyText }: Props) {
  const admin = base === '/admin/data-requests'
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const status = params.get('status') ?? ''
  const type = admin ? (params.get('type') ?? '') : ''
  const filtered = !!(status || type)

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (status) query.set('status', status)
  if (type) query.set('type', type)
  const requests = useApi<Page<DataRequest | AdminDataRequest>>(`${base}?${query}`)
  const items = requests.data?.items ?? []
  const total = requests.data?.total ?? 0

  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next)
  }

  const clear = (
    <Button type="button" variant="outline" onClick={() => setParams(new URLSearchParams())}>
      Xóa bộ lọc
    </Button>
  )

  const filters = (
      <div className="flex flex-wrap items-end gap-4">
        <label className={labelClass}>
          trạng thái
          <select className={inputClass} value={status} onChange={(event) => update('status', event.target.value)}>
            <option value="">Tất cả</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {admin && (
          <label className={labelClass}>
            loại yêu cầu
            <select className={inputClass} value={type} onChange={(event) => update('type', event.target.value)}>
              <option value="">Tất cả</option>
              {Object.entries(TYPE_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {filtered && clear}
      </div>
  )

  const content = (
    <>


      <AsyncState
        loading={requests.loading}
        error={requests.error}
        empty={items.length === 0}
        emptyText={filtered ? 'Không có yêu cầu nào khớp bộ lọc.' : total > 0 ? 'Trang này không có yêu cầu.' : emptyText}
        emptyAction={filtered ? clear : undefined}
        onRetry={requests.reload}
      >
        {admin ? (
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr><th>Người gửi</th><th>Loại yêu cầu</th><th>Trạng thái</th><th>Gửi lúc</th></tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link to={{ pathname: `${base}/${item.id}`, search: params.toString() }}>
                        {'requester' in item ? item.requester.fullName : TYPE_LABEL[item.type]}
                      </Link>
                      {'requester' in item && item.requester.studentId && <div className="text-[13px] text-muted">{item.requester.studentId}</div>}
                    </td>
                    <td>{TYPE_LABEL[item.type]}</td>
                    <td><DataRequestBadge status={item.status} admin /></td>
                    <td className="whitespace-nowrap">{formatDateTime(item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
        <ul className="mt-8 flex flex-col gap-4">
          {items.map((item) => (
            <li key={item.id} className="rounded-[20px] bg-soft p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-[22px] font-extrabold leading-tight">
                  <Link
                    to={{ pathname: `${base}/${item.id}`, search: params.toString() }}
                    className="underline decoration-2 underline-offset-4 hover:text-apc-red"
                  >
                    {TYPE_LABEL[item.type]}
                  </Link>
                </h2>
                <DataRequestBadge status={item.status} />
              </div>
              {'requester' in item && (
                <p className="mt-2 break-words text-[16px] font-bold">
                  {item.requester.fullName}
                  {item.requester.studentId && ` · ${item.requester.studentId}`}
                </p>
              )}
              <p className="mt-1 text-[15px] text-muted">Gửi lúc {formatDateTime(item.createdAt)}</p>
            </li>
          ))}
        </ul>
        )}
        {total > PAGE_SIZE && (
          <div className={admin ? 'admin-body' : 'mt-10'}>
            <Pagination
              currentPage={page}
              totalPages={Math.ceil(total / PAGE_SIZE)}
              onPageChange={(next) => update('page', next <= 1 ? '' : String(next))}
            />
          </div>
        )}
      </AsyncState>
    </>
  )

  return admin ? <AdminPanel filters={filters}>{content}</AdminPanel> : <div>{filters}{content}</div>
}
