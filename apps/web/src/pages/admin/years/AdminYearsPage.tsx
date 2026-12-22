import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { yearLabel } from '../../../lib/clubYear'
import { formatDate, vnParts } from '../../../lib/format'
import { adminPageReady } from '../../../lib/menu'
import type { YearRow, YearStats } from './types'

const Missing = () => <span className="text-muted">Chưa ghi</span>
const Big = ({ value, unit }: { value: string | number; unit?: string }) => (
  <>
    <b className="text-[17px]">{value}</b>
    {unit && ` ${unit}`}
  </>
)

/** Thiếu số thì ghi "Chưa ghi", không ghi 0. */
function recruited({ applications, accepted, pending }: YearStats, running: boolean): ReactNode {
  if (applications === null && accepted === null) return <Missing />
  if (running) return pending > 0 ? `Đã nhận ${accepted ?? 0} bạn, còn ${pending} đơn đang xét` : `Đã nhận ${accepted ?? 0} bạn`
  if (applications === null) return `Nhận ${accepted}`
  return accepted === null ? `${applications} hồ sơ` : `${applications} hồ sơ, nhận ${accepted}`
}

function subtitle({ lockedAt, closedAt, isManual, note, status }: YearRow) {
  const parts = [isManual ? 'Nhập tay' : lockedAt ? `Đã chốt ${formatDate(closedAt ?? lockedAt)}` : status === 'CLOSED' ? 'Đang mở lại để sửa' : status === 'PLANNED' ? 'Chưa bắt đầu' : '', note]
  return parts.filter(Boolean).join('. ')
}

/** Việc sang năm chỉ thành việc chính khi nhiệm kỳ sắp hết: từ 01/10 của năm sau năm bắt đầu. */
function rolloverDue(year: number, now = vnParts(new Date())) {
  return now.year > year + 1 || (now.year === year + 1 && now.month >= 10)
}

/** PAGE-MGT-YEAR-04: mỗi năm học một dòng, bấm tên năm để xem lại (FLOW-32). */
export function AdminYearsPage() {
  const { data, loading, error, reload } = useApi<{ current: number; items: YearRow[] }>('/admin/years')
  const due = !!data && rolloverDue(data.current)
  return (
    <main className="[&_.admin-panel]:overflow-hidden [&_.admin-panel]:rounded-xl">
      <h1 className="sr-only">Các năm học</h1>
      {(adminPageReady('/admin/years/import') || adminPageReady('/admin/years/rollover')) && (
        <ListHead
          extra={
            adminPageReady('/admin/years/import') && (
              <Link to="/admin/years/import" className={buttonClass('outline')}>
                <Icon name="add" className="text-[20px]" />
                Thêm năm cũ
              </Link>
            )
          }
          action={
            adminPageReady('/admin/years/rollover') && (
              <Link to="/admin/years/rollover" className={buttonClass(due ? 'primary' : 'outline')}>
                <Icon name="redo" className="text-[20px]" />
                Sang năm mới
              </Link>
            )
          }
        />
      )}
      <AsyncState loading={loading} error={error} empty={data?.items.length === 0} emptyText="Chưa có năm học nào" onRetry={reload}>
        <AdminPanel>
          <div className="admin-scroll">
            <table className="admin-table [&_td]:align-middle">
              <thead>
                <tr>
                  <th className="md:w-[165px]">Năm học</th>
                  <th className="max-sm:hidden md:w-[28%]">Ban Chủ nhiệm</th>
                  <th className="max-md:hidden">Thành viên</th>
                  <th className="max-md:hidden">Tuyển</th>
                  <th className="max-md:hidden">Chương trình</th>
                  <th className="max-md:hidden">Lượt người tới</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((row) => {
                  const running = row.status === 'RUNNING'
                  const { members, programs, visits } = row.stats
                  const summary = [members !== null && `${members} bạn`, programs !== null && `${programs} chương trình`].filter(Boolean).join(', ')
                  return (
                    <tr key={row.year} className={running ? 'bg-apc-blue-pale' : ''}>
                      <td>
                        <Link to={`/admin/years/${row.year}`} className="tap font-display text-[20px] leading-tight underline">
                          {yearLabel(row.year)}
                        </Link>
                        {running ? (
                          <span className="block">
                            <span className="admin-badge !bg-apc-blue !text-paper">Đang chạy</span>
                          </span>
                        ) : (
                          <p className="text-[14.5px] text-muted">{subtitle(row)}</p>
                        )}
                        <p className="md:hidden">{summary || <Missing />}</p>
                      </td>
                      <td className="max-sm:hidden">
                        {row.officers.length === 0 ? (
                          row.status === 'PLANNED' ? <Missing /> : <b className="text-[#6b4700]">Chờ xác nhận</b>
                        ) : (
                          <ul className="grid gap-1.5">
                            {row.officers.map((officer) => (
                              <li key={officer.id} className="flex items-center gap-2 font-bold">
                                <PersonAvatar name={officer.fullName} src={officer.avatarUrl} size={30} {...(running && { className: '!bg-paper' })} />
                                {officer.fullName}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="whitespace-nowrap max-md:hidden">{members === null ? <Missing /> : <Big value={members} {...(typeof members === 'number' ? { unit: 'bạn' } : {})} />}</td>
                      <td className="max-md:hidden">{recruited(row.stats, running)}</td>
                      <td className="whitespace-nowrap max-md:hidden">{programs === null ? <Missing /> : <Big value={programs} {...(running ? { unit: 'đề ra' } : {})} />}</td>
                      <td className="max-md:hidden">{visits ?? <Missing />}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </AdminPanel>
        {data && (
          <section className="mt-4 rounded-[14px] border border-[#d5dde8] px-5 pb-4 pt-3.5">
            <h2 className="font-display text-[20px] font-bold">Việc cần làm trước khi hết nhiệm kỳ</h2>
            <p className="text-muted">
              Nhiệm kỳ này kéo dài đến 31/10/{data.current + 1} và tụi mình sẽ nhắc bạn từ 01/10.
            </p>
            <p className="mt-1.5 flex items-center gap-2.5 font-bold">
              <Icon name="edit_note" className="text-[22px] text-apc-blue" />
              Bạn ghi lời dặn ngay sau mỗi buổi thì cuối năm không cần nhớ lại.
            </p>
          </section>
        )}
      </AsyncState>
    </main>
  )
}
