import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasRole } from '../../../lib/auth'
import { bareDepartment, expiryNote, type ManagedRole, type RoleDecision, type RoleHolder, type RoleHolders, SEAT_SHORT, shortName } from '../accounts/accountTypes'
import { GrantDialog } from './GrantDialog'
import { PendingStrip, ReviewDialog } from './PendingRequests'
import { PermissionTable } from './PermissionTable'
import { fromDecision, fromReset, type TwoFactorReset } from './requests'

const CARDS: { role: ManagedRole; label: string; icon: string; tone: string; note: string }[] = [
  {
    role: 'BOARD',
    label: 'Ban Chủ nhiệm',
    icon: 'workspace_premium',
    tone: 'bg-apc-blue-pale text-apc-blue',
    note: 'Các bạn trong Ban Chủ nhiệm có thể xem và sửa mọi mục, xét đơn tuyển và giao vai cho người khác.',
  },
  {
    role: 'DEPARTMENT_MANAGER',
    label: 'Trưởng ban',
    icon: 'diversity_3',
    tone: 'bg-apc-blue-pale text-apc-blue',
    note: 'Các Trưởng ban quản lý thành viên, bài viết, sự kiện và tài liệu trong ban mình. Riêng Trưởng ban Truyền thông có thêm quyền chỉnh sửa website.',
  },
  {
    role: 'TECH_ADMIN',
    label: 'Giữ quyền kỹ thuật',
    icon: 'build',
    tone: 'bg-apc-gold-pale text-[#6b4700]',
    note: 'Các bạn giữ vai này có thể xem tình trạng máy chủ, bản sao lưu và nhật ký, nhưng không xem được đơn tuyển.',
  },
  {
    role: 'TESTER',
    label: 'Tester',
    icon: 'visibility',
    tone: 'bg-soft text-ink',
    note: 'Các bạn Tester xem và thử được mọi trang quản trị, trừ việc đổi tài khoản, vai trò và dữ liệu cá nhân của người khác. Vai này chỉ hiện ở đây, không hiện ở hồ sơ, danh bạ hay trang khách.',
  },
]

/** Hạn của một vai: mọi người cùng hạn thì ghi một lần, không thì ghi người hết hạn sớm nhất. */
function cardExpiry(holders: readonly RoleHolder[]) {
  const [first] = holders.toSorted((a, b) => (a.expiresAt ?? '9').localeCompare(b.expiresAt ?? '9'))
  if (!first) return null
  const same = holders.every((holder) => holder.expiresAt?.slice(0, 10) === first.expiresAt?.slice(0, 10))
  return { text: `${same ? '' : `${shortName(first.fullName)}: `}${expiryNote(first)}`, urgent: first.warning !== null }
}

function HolderChip({ holder }: { holder: RoleHolder }) {
  const note = [
    holder.position ? SEAT_SHORT[holder.position] : holder.department && bareDepartment(holder.department.name),
    holder.status === 'PENDING' && 'chờ bật 2 bước',
    holder.accountStatus === 'LOCKED' && 'đang khóa',
    holder.warning === 'overdue' && 'quá hạn',
    holder.warning === 'soon' && 'sắp hết hạn',
  ].filter(Boolean)
  return (
    <Link
      to={`/admin/access-control/${holder.userId}`}
      className={`inline-flex min-h-11 max-w-full items-center gap-2 rounded-full py-1 pl-1.5 pr-3.5 font-bold hover:bg-apc-blue-pale ${holder.warning ? 'bg-apc-red-pale text-apc-red-deep' : 'bg-soft'}`}
    >
      <PersonAvatar name={holder.fullName} src={holder.avatarUrl} size={30} />
      <span className="min-w-0">
        {shortName(holder.fullName)}
        {note.length > 0 && <span className={`ml-2 text-[14px] font-semibold ${holder.warning ? '' : 'text-muted'}`}>{note.join(', ')}</span>}
      </span>
    </Link>
  )
}

/**
 * PAGE-MGT-MEM-07: ai đang giữ vai nào, việc nào chờ người thứ hai duyệt, và bảng "Ai làm được gì".
 * `?review=<id>` mở thẳng yêu cầu cần duyệt, `?grant=<vai>&at=<ban hoặc ghế>&to=<tài khoản>` mở hộp Giao vai.
 */
export function AccessControlPage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN')
  const viewerId = user?.id ?? ''
  const [searchParams, setSearchParams] = useSearchParams()
  const roles = useApi<RoleHolders>('/admin/access-control/roles')
  const decisions = useApi<{ pending: RoleDecision[] }>('/admin/access-control')
  const resets = useApi<{ items: TwoFactorReset[] }>('/admin/access-control/two-factor-resets')
  const [showTable, setShowTable] = useState(false)

  const holders = roles.data?.holders ?? []
  const techCount = holders.filter((holder) => holder.role === 'TECH_ADMIN' && holder.status === 'ACTIVE' && holder.accountStatus === 'ACTIVE').length
  const requests = [...(decisions.data?.pending ?? []).map((decision) => fromDecision(decision, techCount)), ...(resets.data?.items ?? []).map(fromReset)]
  const review = tech ? requests.find((request) => request.id === searchParams.get('review') && request.from.id !== viewerId && request.about.id !== viewerId) : undefined
  const granting = board ? CARDS.find((card) => card.role === searchParams.get('grant')) : undefined

  const reload = () => {
    roles.reload()
    decisions.reload()
    resets.reload()
  }
  const closeDialog = () => setSearchParams({}, { replace: true })

  return (
    <main>
      <h1 className="sr-only">Phân quyền</h1>
      <AsyncState loading={roles.loading || decisions.loading || resets.loading} error={roles.error ?? decisions.error ?? resets.error} empty={false} onRetry={reload}>
        <div className="mb-3.5 flex justify-end">
          <Button variant="outline" aria-expanded={showTable} onClick={() => setShowTable(!showTable)}>
            <Icon name={showTable ? 'expand_less' : 'expand_more'} className="text-[20px]" />
            {showTable ? 'Ẩn bảng quyền' : 'Xem bảng quyền'}
          </Button>
        </div>

        {searchParams.get('review') && tech && !review && <p className="admin-note">Yêu cầu này đã được duyệt hoặc đã rút lại rồi, bạn không cần làm gì thêm.</p>}
        {requests.map((request) => (
          <PendingStrip
            key={request.id}
            request={request}
            holders={holders}
            viewerId={viewerId}
            canCancel={board}
            canApprove={tech}
            onReview={() => setSearchParams({ review: request.id }, { replace: true })}
            onChanged={reload}
          />
        ))}

        <ul className="overflow-hidden rounded-[14px] border border-[#d5dde8]">
          {CARDS.filter((card) => board || card.role === 'TECH_ADMIN').map((card) => {
            const people = holders.filter((holder) => holder.role === card.role)
            const expiry = cardExpiry(people)
            return (
              <li key={card.role} className="role-card">
                <span className={`role-icon ${card.tone}`}>
                  <Icon name={card.icon} className="text-[28px]" />
                </span>
                <h2 className="admin-title">{card.label}</h2>
                <div className="role-side">
                  {expiry && <span className={`text-[14.5px] ${expiry.urgent ? 'font-extrabold text-apc-red-deep' : 'text-muted'}`}>{expiry.text}</span>}
                  {board && (
                    <Button variant="outline" onClick={() => setSearchParams({ grant: card.role }, { replace: true })}>
                      <Icon name="person_add" className="text-[20px]" />
                      Giao vai<span className="sr-only"> {card.label}</span>
                    </Button>
                  )}
                </div>
                <div className="role-main">
                  <p>{card.note}</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {people.map((holder) => (
                      <HolderChip key={holder.roleId} holder={holder} />
                    ))}
                    {people.length === 0 && <span className="text-muted">Chưa có ai giữ vai này.</span>}
                  </div>
                </div>
              </li>
            )
          })}
          {board && (
            <li className="role-card">
              <span className="role-icon bg-apc-blue-pale text-apc-blue">
                <Icon name="person" className="text-[28px]" />
              </span>
              <h2 className="admin-title">Thành viên</h2>
              <p className="role-side text-[14.5px] text-muted">Không có hạn, tự động có khi vào CLB</p>
              <div className="role-main">
                <p>Mọi thành viên đều có thể xem Lịch, giữ chỗ, đọc tài liệu và chỉnh sửa hồ sơ của mình.</p>
                <p className="mt-2.5 inline-flex min-h-10 items-center rounded-full bg-soft px-3.5 font-bold">
                  Cả CLB<span className="ml-2 text-[14px] font-semibold text-muted">Cả {roles.data?.memberCount} bạn đều có</span>
                </p>
              </div>
            </li>
          )}
        </ul>

        {showTable && <PermissionTable holders={holders} memberCount={roles.data?.memberCount ?? 0} />}

        {granting && roles.data && (
          <GrantDialog key={granting.role} role={granting.role} place={searchParams.get('at')} to={searchParams.get('to')} data={roles.data} viewerId={viewerId} onClose={closeDialog} onChanged={reload} />
        )}
        {review && <ReviewDialog request={review} onClose={closeDialog} onChanged={reload} />}
      </AsyncState>
    </main>
  )
}
