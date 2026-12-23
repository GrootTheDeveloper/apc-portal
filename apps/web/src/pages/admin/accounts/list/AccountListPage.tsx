import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { ListHead } from '../../../../components/ListHead'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import type { Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import type { AboutData } from '../../../about/types'
import { formatDateTime } from '../../../../lib/format'
import { type AccountRow, accountState, lastSeen, matchesAccount, roleTitle, sortAccounts } from '../accountTypes'
import { InviteDialog } from './InviteDialog'
import { AccountAction, type AccountActionKey, StateBadge } from '../shared'

/** Lấy một lần tối đa chừng này rồi tìm, lọc, xếp ngay trên máy: gõ là ra, và email đang tìm không nằm trên URL gọi API. */
const LIMIT = 1000
const FIRST_ROWS = 10

const GROUPS = [
  { key: '', label: 'Tất cả', match: () => true },
  { key: 'help', label: 'Cần hỗ trợ', match: (account: AccountRow) => ['waiting', 'locked'].includes(accountState(account)) },
  { key: 'using', label: 'Đang dùng', match: (account: AccountRow) => accountState(account) === 'using' },
] as const

/** Dòng nhỏ dưới tên: chức danh, không có thì email. */
function subtitle({ roles = [], email, username }: AccountRow) {
  const titles = roles.map((role) => (role.status === 'PENDING' ? `${roleTitle(role)}, chờ bật 2 bước` : roleTitle(role)))
  return titles.length > 0 ? titles.join(', ') : (email ?? username)
}

/** PAGE-MGT-MEM-04: ai vào được web, ai đang cần hỗ trợ. Bạn cần hỗ trợ luôn ở đầu, nút giúp nằm ngay trong dòng. */
export function AccountListPage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN') && !board
  const [searchParams, setSearchParams] = useSearchParams()
  const group = GROUPS.find((item) => item.key === searchParams.get('status')) ?? GROUPS[0]
  // Từ khóa có thể tới từ tìm nhanh (?q=), nhưng gõ ở đây thì không ghi ngược lên URL vì có thể là email.
  const linkedQuery = searchParams.get('q') ?? ''
  const [query, setQuery] = useState(linkedQuery)
  const [seenQuery, setSeenQuery] = useState(linkedQuery)
  if (seenQuery !== linkedQuery) {
    setSeenQuery(linkedQuery)
    setQuery(linkedQuery)
  }
  const [showAll, setShowAll] = useState(false)
  const [action, setAction] = useState<{ key: AccountActionKey; account: AccountRow } | null>(null)
  const accounts = useApi<Page<AccountRow>>(`/admin/accounts?pageSize=${LIMIT}`)

  const canSendEmail = useApi<AboutData>(board ? '/public/about' : null).data?.canSendEmail
  const [inviting, setInviting] = useState(false)
  /** chưa vào lần nào: gửi thư mời được */
  const newcomers = board && canSendEmail ? (accounts.data?.items ?? []).filter(({ status }) => status === 'PENDING_ACTIVATION') : []

  const found = sortAccounts(accounts.data?.items ?? []).filter((account) => matchesAccount(account, query))
  const matching = found.filter(group.match)
  const rows = showAll ? matching : matching.slice(0, FIRST_ROWS)
  const missing = (accounts.data?.total ?? 0) - (accounts.data?.items.length ?? 0)

  const setParam = (key: string, value: string) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  return (
    <main>
      <h1 className="sr-only">Tài khoản</h1>
      <ListHead>
        <SearchField label={board ? 'Tên hoặc email' : 'Tên'} value={query} onSearch={setQuery} />
        <div role="group" aria-label="Lọc tài khoản" className="flex flex-wrap gap-2">
          {GROUPS.map((item) => (
            <button key={item.key} type="button" aria-pressed={item === group} className={pillClass(item === group)} onClick={() => setParam('status', item.key)}>
              {item.label} {accounts.data && found.filter(item.match).length}
            </button>
          ))}
        </div>
        {newcomers.length > 0 && (
          <Button className="ml-auto" onClick={() => setInviting(true)}>
            <Icon name="mail" className="text-[20px]" />
            Gửi thư mời
          </Button>
        )}
      </ListHead>

      <AsyncState
        loading={accounts.loading}
        error={accounts.error}
        refreshing={accounts.refreshing}
        empty={matching.length === 0}
        filtered={!!query || group.key !== ''}
        emptyText={query ? `Không thấy ai tên “${query}”` : group.key === 'help' ? 'Không có bạn nào cần hỗ trợ' : 'Chưa có tài khoản nào'}
        emptyNote={query ? 'Bạn thử gõ ít chữ hơn, hoặc xem ở mục Tất cả nhé.' : undefined}
        onRetry={accounts.reload}
      >
        <AdminPanel>
          <div className="admin-scroll">
            <table className="admin-table account-table">
              <thead>
                <tr>
                  <th>Tài khoản</th>
                  <th>Đăng nhập gần nhất</th>
                  <th>2 bước</th>
                  {tech && <th>Máy đang mở</th>}
                  {tech && <th>Nhập sai</th>}
                  <th>Trạng thái</th>
                  {board && (
                    <th>
                      <span className="sr-only">Việc cần làm</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((account) => {
                  const state = accountState(account)
                  const key = state === 'waiting' ? 'reset-password' : 'unlock'
                  return (
                    <tr key={account.id} className={state === 'locked' ? 'bg-[#fdf1ee]' : ''}>
                      <td>
                        <div className="flex items-center gap-4">
                          <PersonAvatar name={account.fullName} src={account.avatarUrl ?? null} size={40} />
                          <div className="min-w-0 leading-snug">
                            <Link to={`/admin/accounts/${account.id}`}>{account.fullName}</Link>
                            <p className="text-muted [overflow-wrap:anywhere]">{subtitle(account)}</p>
                          </div>
                        </div>
                      </td>
                      <td data-label="Đăng nhập">
                        {account.lastSeenAt ? lastSeen(account.lastSeenAt) : <b className="text-apc-red-deep">Chưa từng đăng nhập</b>}
                      </td>
                      <td data-label="2 bước">
                        {account.twoFactorEnabled ? (
                          <b className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle">
                            <Icon name="verified_user" className="text-[20px] text-apc-blue" />
                            Đã bật
                          </b>
                        ) : (
                          <span className="text-muted">Chưa bật</span>
                        )}
                      </td>
                      {tech && <td data-label="Máy đang mở">{account.activeSessions ?? 0}</td>}
                      {tech && (
                        <td data-label="Nhập sai">
                          {account.lockoutUntil && new Date(account.lockoutUntil) > new Date() ? `Bị chặn tới ${formatDateTime(account.lockoutUntil)}` : `${account.failedLoginAttempts ?? 0} lần`}
                        </td>
                      )}
                      <td>
                        <StateBadge account={account} />
                      </td>
                      {board && (
                        <td className="text-right">
                          {(state === 'waiting' || state === 'locked') && account.id !== user?.id && (
                            <Button variant="blue" onClick={() => setAction({ key, account })}>
                              <Icon name={state === 'waiting' ? 'lock_reset' : 'lock_open'} className="text-[20px]" />
                              {state === 'waiting' ? 'Cấp lại mật khẩu' : 'Mở khóa'}
                              <span className="sr-only"> của {account.fullName}</span>
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="flex min-h-[68px] flex-wrap items-center justify-between gap-2 border-t border-[#d5dde8] px-4 py-2">
            <p className="text-muted">
              {rows.length} trên {matching.length} tài khoản
              {missing > 0 && `. Còn ${missing} tài khoản cũ hơn chưa hiện ở đây, bạn mở ở mục Thành viên nhé`}
            </p>
            {matching.length > FIRST_ROWS && (
              <Button variant="text" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                <Icon name={showAll ? 'expand_less' : 'expand_more'} className="text-[20px]" />
                {showAll ? 'Thu gọn' : 'Xem tất cả'}
              </Button>
            )}
          </div>
        </AdminPanel>
      </AsyncState>

      {inviting && <InviteDialog accounts={newcomers} onClose={() => setInviting(false)} onSent={accounts.reload} />}
      <AccountAction target={action} onClose={() => setAction(null)} onChanged={accounts.reload} />
    </main>
  )
}
