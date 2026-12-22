import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { Pagination } from '../../../components/Pagination'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { type AdminDataRequest, type DataRequestType, dueText, requesterLine, requesterName, TYPE_LABEL } from '../../../lib/dataRequests'
import { formatDate, formatDayMonth } from '../../../lib/format'

const LIST = '/admin/data-requests'
const PAGE_SIZE = 20

type Counts = { open: number; closed: number; expiring: number }
type Expiring = { kind: 'APPLICATIONS' | 'GUESTS' | 'FORMER_MEMBER'; id: string; title: string; count: number; expiresAt: string }

const TABS = [
  { state: 'open', label: 'Đang chờ' },
  { state: 'closed', label: 'Đã xong' },
  { state: 'expiring', label: 'Sắp tới hạn xóa' },
] as const

const TYPE_BADGE: Record<DataRequestType, string> = { EXPORT: 'admin-badge-blue', CORRECTION: 'admin-badge-gold', DELETION: 'admin-badge-red', PHOTO_REMOVAL: 'admin-badge-red', STOP_CONTACT: '' }
const EXPIRING_LABEL: Record<Expiring['kind'], string> = { APPLICATIONS: 'Đơn tuyển', GUESTS: 'Khách giữ chỗ', FORMER_MEMBER: 'Liên lạc của thành viên cũ' }

/** PAGE-MGT-DATA-01: yêu cầu về dữ liệu cá nhân và các nhóm dữ liệu sắp tới hạn xóa (chỉ BOARD). */
export function AdminDataRequestListPage() {
  const [params] = useSearchParams()
  const state = TABS.find((tab) => tab.state === params.get('state'))?.state ?? 'open'
  const counts = useApi<Counts>(`${LIST}/counts`)
  return (
    <main>
      <Seo title="Dữ liệu cá nhân" robots="noindex, nofollow" path={LIST} />
      <h1 className="sr-only">Dữ liệu cá nhân</h1>
      <ListHead
        tabs={
          <nav aria-label="Nhóm yêu cầu" className="flex flex-wrap gap-1.5">
            {TABS.map((tab) => (
              <Link key={tab.state} to={tab.state === 'open' ? LIST : `${LIST}?state=${tab.state}`} aria-current={tab.state === state ? 'page' : undefined} className={pillClass(tab.state === state)}>
                {tab.label} {counts.data?.[tab.state]}
              </Link>
            ))}
          </nav>
        }
        action={
          <Link className={buttonClass()} to={`${LIST}/new`}>
            <Icon name="edit_note" className="text-[20px]" />
            Ghi yêu cầu
          </Link>
        }
      />
      {state === 'expiring' ? <ExpiringTable /> : <RequestTable key={state} state={state} />}
    </main>
  )
}

const Frame = ({ children, note }: { children: ReactNode; note?: ReactNode }) => (
  <div className="overflow-hidden rounded-[14px] border border-[#d5dde8]">
    <div className="admin-scroll">{children}</div>
    {note && <p className="border-t border-[#d5dde8] px-3.5 py-3 text-[14.5px] text-muted">{note}</p>}
  </div>
)

function Due({ value }: { value: string }) {
  const { text, urgent } = dueText(value)
  return <span className={`inline-block whitespace-nowrap rounded-lg px-2.5 py-1 font-extrabold ${urgent ? 'bg-apc-red text-paper' : ''}`}>{text}</span>
}

function RequestTable({ state }: { state: 'open' | 'closed' }) {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const requests = useApi<Page<AdminDataRequest>>(`${LIST}?state=${state}&page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })
  const total = requests.data?.total ?? 0
  const open = state === 'open'
  // Hộp xử lý mở đè lên danh sách này: tô dòng đang xem.
  const viewing = window.location.pathname.split('/')[3]

  return (
    <AsyncState
      loading={requests.loading}
      error={requests.error}
      refreshing={requests.refreshing}
      empty={requests.data?.items.length === 0}
      emptyText={open ? 'Hiện không có yêu cầu nào đang chờ' : 'Hiện chưa có yêu cầu nào đã xong'}
      emptyNote={open ? 'Khi có bạn nhắn Zalo hay gọi để hỏi về dữ liệu của mình, bạn bấm Ghi yêu cầu để tụi mình nhắc hạn giúp nhé.' : undefined}
      onRetry={requests.reload}
    >
      <Frame note={open && 'Tụi mình trả lời trong 2 ngày làm việc, xử lý xong yêu cầu xem hoặc sửa trong 10 ngày và xóa dữ liệu xong trong 20 ngày.'}>
        <table className="admin-table [&_td]:align-middle">
          <thead>
            <tr>
              <th>Người gửi</th>
              {/* Điện thoại: loại yêu cầu nằm dưới tên, để hạn xử lý luôn trong tầm nhìn. */}
              <th className="max-sm:hidden">Yêu cầu</th>
              <th className="max-sm:hidden">Gửi lúc</th>
              <th>{open ? 'Hạn xử lý' : 'Kết quả'}</th>
            </tr>
          </thead>
          <tbody>
            {requests.data?.items.map((item) => (
              <tr key={item.id} className={item.id === viewing ? '!bg-apc-blue-pale' : undefined}>
                <td>
                  <div className="flex items-center gap-3">
                    <PersonAvatar name={requesterName(item)} src={item.requester?.avatarUrl ?? null} size={42} />
                    <div className="min-w-0">
                      <Link to={{ pathname: `${LIST}/${item.id}`, search: params.toString() }} className="!text-ink hover:!text-apc-blue [overflow-wrap:anywhere]">
                        {requesterName(item)}
                      </Link>
                      <p className="text-[14.5px] text-muted">{requesterLine(item)}</p>
                      <span className={`admin-badge mt-1 sm:hidden ${TYPE_BADGE[item.type]}`}>{TYPE_LABEL[item.type]}</span>
                    </div>
                  </div>
                </td>
                <td className="max-sm:hidden">
                  <span className={`admin-badge ${TYPE_BADGE[item.type]}`}>{TYPE_LABEL[item.type]}</span>
                </td>
                <td className="whitespace-nowrap max-sm:hidden">
                  <b title={formatDate(item.createdAt)}>{formatDayMonth(item.createdAt)}</b>
                  <p className="text-[14.5px] text-muted">{item.subjectName ? 'Nhắn Zalo, ghi tay' : 'Gửi trên web'}</p>
                </td>
                <td className="whitespace-nowrap">
                  {open ? (
                    <Due value={item.dueAt} />
                  ) : (
                    <>
                      <b>{item.status === 'REJECTED' ? 'Không làm được' : 'Đã xong'}</b>
                      <p className="text-[14.5px] text-muted">{item.closedAt && formatDate(item.closedAt)}</p>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Frame>
      {total > PAGE_SIZE && (
        <div className="mt-3">
          <Pagination
            currentPage={page}
            totalPages={Math.ceil(total / PAGE_SIZE)}
            onPageChange={(next) => {
              const query = new URLSearchParams(params)
              if (next > 1) query.set('page', String(next))
              else query.delete('page')
              setParams(query)
            }}
          />
        </div>
      )}
    </AsyncState>
  )
}

function ExpiringTable() {
  const { data, loading, error, reload } = useApi<Expiring[]>(`${LIST}/expiring`)
  return (
    <AsyncState
      loading={loading}
      error={error}
      empty={data?.length === 0}
      emptyText="Trong 30 ngày tới không có dữ liệu nào tới hạn xóa"
      emptyNote="Tụi mình giữ đơn tuyển, thông tin khách và liên lạc của bạn đã ra trường hoặc rời CLB trong 12 tháng."
      onRetry={reload}
    >
      <Frame note="Tới hạn, web tự xóa tên và cách liên lạc trong đơn tuyển, cùng số Zalo và email liên hệ của bạn đã ra trường hoặc rời CLB, trừ khi bạn ấy cho tụi mình giữ. Thông tin của khách thì web chỉ nhắc.">
        <table className="admin-table [&_td]:align-middle">
          <thead>
            <tr>
              <th>Dữ liệu của</th>
              <th className="max-sm:hidden">Loại</th>
              <th className="max-sm:hidden">Số người</th>
              <th>Hạn xóa</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((row) => (
              <tr key={`${row.kind}-${row.id}`}>
                <td className="[overflow-wrap:anywhere]">
                  <b>{row.title}</b>
                  <p className="text-[14.5px] text-muted sm:hidden">
                    {EXPIRING_LABEL[row.kind]}, {row.count} người
                  </p>
                </td>
                <td className="max-sm:hidden">{EXPIRING_LABEL[row.kind]}</td>
                <td className="max-sm:hidden">{row.count}</td>
                <td className="whitespace-nowrap">
                  <Due value={row.expiresAt} />
                  <p className="px-2.5 text-[14.5px] text-muted">{formatDate(row.expiresAt)}</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Frame>
    </AsyncState>
  )
}
