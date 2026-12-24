import { Fragment, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { Icon } from '../../../../components/Icon'
import { Pagination } from '../../../../components/Pagination'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { PhotoViewer } from '../../../../components/PhotoViewer'
import { SubTabs } from '../../../../components/SubTabs'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../../lib/api'
import { safeHttpUrl } from '../../../../lib/content'
import { formatDate, monthYear } from '../../../../lib/format'
import { cohortLabel } from '../../../portal/members/types'

const LIST = '/admin/members/achievements'
const PAGE_SIZE = 20
const OWN = 'Giải này là của bạn nên cần một bạn khác trong Ban Chủ nhiệm xác nhận.'

type Status = 'PENDING' | 'APPROVED' | 'RETURNED'
type Row = {
  id: string
  title: string
  organizer: string
  year: number
  month: number | null
  proofUrl: string | null
  proofs: { id: string }[]
  status: Status
  reviewNote: string | null
  updatedAt: string
  reviewedAt: string | null
  reviewer: { fullName: string } | null
  person: { id: string; fullName: string; cohort: string | null; avatarUrl: string | null }
}
type Data = Page<Row> & { counts: { pending: number; approved: number; returned: number } }

const EMPTY: Record<Status, string> = { PENDING: 'Không có giải nào đang chờ xác nhận', APPROVED: 'Chưa có giải nào được xác nhận', RETURNED: 'Chưa có giải nào bị trả lại' }

const proofSrc = (row: Row, proofId: string) => `/api/admin/achievements/${row.id}/proofs/${proofId}`

/** Giải thành viên tự thêm: Ban Chủ nhiệm xác nhận hoặc trả lại kèm lời nhắn. */
export function AdminAchievementsPage() {
  const [params, setParams] = useSearchParams()
  const status: Status = params.get('status') === 'APPROVED' ? 'APPROVED' : params.get('status') === 'RETURNED' ? 'RETURNED' : 'PENDING'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const list = useApi<Data>(`/admin/achievements?status=${status}&page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })
  const me = useAuth().user?.id
  const toast = useToast()
  /** dòng đang mở ô lời nhắn */
  const [returning, setReturning] = useState<string | null>(null)
  /** dòng và ảnh đang xem to */
  const [viewing, setViewing] = useState<{ row: Row; index: number } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const counts = list.data?.counts
  const total = list.data?.total ?? 0

  async function review(row: Row, action: 'approve' | 'return') {
    if (action === 'return' && !note.trim()) return setError('Bạn viết lời nhắn để bạn ấy biết cần sửa gì nhé.')
    setBusy(true)
    setError('')
    try {
      await api(`/admin/achievements/${row.id}/${action}`, { body: { updatedAt: row.updatedAt, ...(action === 'return' && { note: note.trim() }) } })
      toast(action === 'approve' ? 'Đã xác nhận' : 'Đã trả lại kèm lời nhắn')
      setReturning(null)
      list.reload()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')
      if (caught instanceof ApiError && caught.status === 409) list.reload()
    }
    setBusy(false)
  }

  return (
    <main>
      <h1 className="admin-title mb-1">Thành tích thành viên tự thêm</h1>
      <div className="mb-3">
        <SubTabs
          label="Tình trạng"
          tabs={[
            { to: LIST, label: 'Chờ xác nhận', ...(counts && { count: counts.pending }) },
            { to: `${LIST}?status=APPROVED`, label: 'Đã xác nhận' },
            { to: `${LIST}?status=RETURNED`, label: 'Đã trả lại' },
          ]}
        />
      </div>
      {error && (
        <p role="alert" className="admin-note admin-note-red">
          {error}
        </p>
      )}
      <AsyncState loading={list.loading} error={list.error} refreshing={list.refreshing} empty={list.data?.items.length === 0} emptyText={EMPTY[status]} onRetry={list.reload}>
        <div className="admin-panel !rounded-[10px]">
          <div className="admin-scroll">
            {/* Điện thoại: mỗi giải thành một khối, khỏi cuộn ngang mới thấy nút. */}
            <table className="admin-table max-md:block max-md:[&_tbody]:block max-md:[&_td]:block max-md:[&_td]:!w-auto max-md:[&_thead]:hidden max-md:[&_tr]:block [&_td]:!py-3.5 [&_td]:align-middle max-md:[&_td]:!py-1.5 [&_tbody_tr:hover]:bg-transparent">
              <thead>
                <tr>
                  <th className="w-[23%]">Thành viên</th>
                  <th>Thành tích</th>
                  <th className="w-[260px]">Minh chứng</th>
                  <th className="w-[250px]">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data?.items.map((row) => {
                  const open = returning === row.id && row.status !== 'RETURNED'
                  const own = row.person.id === me
                  const link = safeHttpUrl(row.proofUrl)
                  return (
                    <Fragment key={row.id}>
                      <tr className={`max-md:border-b max-md:border-[#d5dde8] max-md:py-2 ${open ? '[&>td]:!border-b-0 max-md:!border-b-0' : 'max-md:[&>td]:!border-b-0'}`}>
                        <td>
                          <div className="flex items-center gap-3">
                            <PersonAvatar name={row.person.fullName} src={row.person.avatarUrl} />
                            <p className="min-w-0 leading-snug [overflow-wrap:anywhere]">
                              <b className="block text-[16px] font-extrabold">{row.person.fullName}</b>
                              <span className="text-muted">{cohortLabel(row.person.cohort)}</span>
                            </p>
                          </div>
                        </td>
                        <td className="[overflow-wrap:anywhere]">
                          <b className="block text-[16.5px] font-extrabold leading-snug">{row.title}</b>
                          <span className="text-muted">
                            {monthYear(row.year, row.month)}, {row.organizer}
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {row.proofs.length > 0 && (
                              <div className="flex gap-1.5">
                                {row.proofs.slice(0, 3).map((proof, index) => (
                                  <button key={proof.id} type="button" aria-label={`Xem ảnh ${index + 1} của ${row.title}`} onClick={() => setViewing({ row, index })} className="h-14 w-14 shrink-0 overflow-hidden rounded-[9px] bg-soft">
                                    <img src={`${proofSrc(row, proof.id)}?w=200`} alt="" className="h-full w-full object-cover" />
                                  </button>
                                ))}
                                {row.proofs.length > 3 && (
                                  <button type="button" aria-label={`Xem thêm ${row.proofs.length - 3} ảnh của ${row.title}`} onClick={() => setViewing({ row, index: 3 })} className="h-14 min-w-11 rounded-[9px] bg-soft px-2 font-extrabold">
                                    +{row.proofs.length - 3}
                                  </button>
                                )}
                              </div>
                            )}
                            {link && (
                              <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap !font-extrabold">
                                <Icon name="open_in_new" className="text-[19px]" />
                                Mở link
                              </a>
                            )}
                            {!link && row.proofs.length === 0 && <span className="inline-flex min-h-11 items-center text-muted">Không kèm</span>}
                          </div>
                        </td>
                        <td>
                          {row.status === 'PENDING' ? (
                            <>
                              <div className="flex justify-end gap-2 max-md:justify-start">
                                <Button
                                  type="button"
                                  variant="outline"
                                  className={open ? '!bg-soft' : ''}
                                  disabled={busy || own}
                                  aria-expanded={open}
                                  onClick={() => {
                                    setReturning(open ? null : row.id)
                                    setNote('')
                                    setError('')
                                  }}
                                >
                                  Trả lại
                                </Button>
                                <Button type="button" variant="blue" disabled={busy || own} onClick={() => review(row, 'approve')}>
                                  <Icon name="check" className="text-[20px]" />
                                  Xác nhận
                                </Button>
                              </div>
                              {own && <p className="mt-1.5 max-w-[250px] text-[14px] text-muted md:ml-auto">{OWN}</p>}
                            </>
                          ) : (
                            <div className="text-[14.5px] text-muted">
                              <p>{[row.reviewer?.fullName, row.reviewedAt && formatDate(row.reviewedAt)].filter(Boolean).join(', ')}</p>
                              {row.status === 'APPROVED' && !own && (
                                <button
                                  type="button"
                                  className="inline-flex min-h-11 items-center font-extrabold text-apc-red underline underline-offset-4"
                                  aria-expanded={open}
                                  onClick={() => {
                                    setReturning(open ? null : row.id)
                                    setNote('')
                                    setError('')
                                  }}
                                >
                                  Rút lại xác nhận
                                </button>
                              )}
                              {row.status === 'RETURNED' && row.reviewNote && <p className="font-bold text-ink [overflow-wrap:anywhere]">{row.reviewNote}</p>}
                            </div>
                          )}
                        </td>
                      </tr>
                      {open && (
                        <tr className="max-md:border-b max-md:border-[#d5dde8]">
                          <td className="max-md:!hidden" />
                          <td colSpan={3} className="!pt-0 max-md:!border-b-0">
                            <div className="rounded-xl bg-soft p-4">
                              <label className="field-label flex flex-col">
                                Lời nhắn cho bạn ấy
                                <textarea autoFocus className="field w-full" rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
                              </label>
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                <p className="text-muted">Lời nhắn hiện ở mục Thành tích của bạn ấy, bạn ấy sửa rồi gửi lại được.</p>
                                <div className="flex flex-wrap gap-2">
                                  <Button type="button" variant="outline" className="!bg-paper" onClick={() => setReturning(null)}>
                                    Thôi
                                  </Button>
                                  <Button type="button" variant="danger" disabled={busy} onClick={() => review(row, 'return')}>
                                    Trả lại kèm lời nhắn
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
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
      {viewing && (
        <PhotoViewer
          photos={viewing.row.proofs.map((proof) => proofSrc(viewing.row, proof.id))}
          start={viewing.index}
          alt={`Minh chứng ${viewing.row.title} của ${viewing.row.person.fullName}`}
          onClose={() => setViewing(null)}
        />
      )}
      <p className="mt-3 text-muted">Giải từ cuộc thi của CLB được ghi sẵn, không cần duyệt ở đây.</p>
    </main>
  )
}
