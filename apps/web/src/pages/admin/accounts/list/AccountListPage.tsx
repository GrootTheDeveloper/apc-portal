import { type FormEvent, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Pagination } from '../../../../components/Pagination'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { api, ApiError, type Page } from '../../../../lib/api'
import { type AccountStatus, hasRole } from '../../../../lib/auth'
import { formatDateTime } from '../../../../lib/format'
import { fieldErrors } from '../../../../lib/formErrors'
import { type AccountLocationState, type AccountRow, type ManagedRole, ROLE_LABEL, STATUS_LABEL } from '../accountTypes'
import { StatusBadge } from '../shared'

const PAGE_SIZE = 20
const STATUSES = Object.keys(STATUS_LABEL) as AccountStatus[]

type Created = { user: { id: string; username: string }; temporaryPassword: string }

/** Form tạo tài khoản (BOARD): tên đăng nhập, email, họ tên, ban. Xong thì sang trang chi tiết, hiện mật khẩu tạm một lần. */
function CreateAccountForm({ onCreated }: { onCreated: (created: Created) => void }) {
  const departments = useApi<{ id: string; name: string }[]>('/admin/accounts/departments')
  const [form, setForm] = useState({ username: '', email: '', fullName: '', departmentId: '' })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ message: string; fields: Record<string, string[]> } | null>(null)
  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }))

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      onCreated(await api<Created>('/admin/accounts', { body: { ...form, departmentId: form.departmentId || null } }))
    } catch (caught) {
      const message =
        caught instanceof ApiError && caught.status === 409
          ? 'Tên đăng nhập hoặc email đã có người dùng.'
          : caught instanceof ApiError && caught.status !== 422
            ? caught.message
            : 'Kiểm tra lại các ô được đánh dấu.'
      setError({ message, fields: fieldErrors(caught) })
    } finally {
      setPending(false)
    }
  }

  const fields = error?.fields ?? {}
  const text = (key: 'username' | 'email' | 'fullName', label: string, type = 'text') => (
    <label className={labelClass}>
      {label}
      <input
        className={inputClass}
        type={type}
        value={form[key]}
        onChange={(event) => set(key)(event.target.value)}
        aria-invalid={!!fields[key]}
        disabled={pending}
        required
      />
      {fields[key]?.map((message) => (
        <span key={message} className="font-body text-[15px] text-apc-red">
          {message}
        </span>
      ))}
    </label>
  )

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4 md:grid-cols-2">
      {text('username', 'tên đăng nhập')}
      {text('email', 'email tài khoản', 'email')}
      {text('fullName', 'họ tên')}
      <label className={labelClass}>
        ban
        <select
          className={inputClass}
          value={form.departmentId}
          onChange={(event) => set('departmentId')(event.target.value)}
          aria-invalid={!!fields.departmentId}
          disabled={pending || departments.loading}
        >
          <option value="">Chưa thuộc ban</option>
          {departments.data?.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
        {fields.departmentId?.map((message) => (
          <span key={message} className="font-body text-[15px] text-apc-red">
            {message}
          </span>
        ))}
      </label>
      <p className="text-[15px] text-muted md:col-span-2">
        Tài khoản mới ở trạng thái Chờ kích hoạt, chỉ có vai trò Thành viên. Hệ thống sinh mật khẩu tạm 72 giờ.
      </p>
      {error && (
        <p role="alert" className="rounded-xl bg-apc-red/10 px-4 py-3 text-[15px] font-bold text-apc-red md:col-span-2">
          {error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-3 md:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Đang tạo…' : 'Tạo tài khoản'}
        </Button>
        <ModalCloseButton disabled={pending}>Hủy</ModalCloseButton>
      </div>
    </form>
  )
}

type ExpiringRole = { id: string; userId: string; username: string; fullName: string; role: ManagedRole; expiresAt: string }

/** O6: vai trò đặc quyền hết hạn trong 30 ngày; tự biến mất khi đã gia hạn hoặc đã có người kế nhiệm ACTIVE. Chỉ BOARD. */
function ExpiringRolesBox() {
  const expiring = useApi<{ items: ExpiringRole[] }>('/admin/accounts/expiring-roles')
  if (expiring.loading) return null
  if (expiring.error) return <p className="text-[15px] text-muted">Không tải được cảnh báo vai trò sắp hết hạn.</p>
  const items = expiring.data?.items ?? []
  if (items.length === 0) return null
  return (
    <section aria-labelledby="expiring-roles" className="mb-2 rounded-md bg-apc-gold-pale px-3 py-2">
      <h2 id="expiring-roles" className="text-[16px] font-extrabold">
        Vai trò sắp hết hạn
      </h2>
      <ul className="flex flex-col divide-y divide-ink/10">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span>
              <strong>{item.fullName}</strong> <span className="font-code text-[14px] text-muted">{item.username}</span> · {ROLE_LABEL[item.role]}
            </span>
            <span className="flex items-center gap-4">
              <span className="font-bold">hết hạn {formatDateTime(item.expiresAt)}</span>
              <Link className="font-bold text-apc-blue underline" to={`/admin/accounts/${item.userId}/roles`}>
                Xử lý
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** PAGE-MGT-MEM-04 — danh sách tài khoản: tìm theo tên, lọc trạng thái, phân trang; bộ lọc lưu trên URL. */
export function AccountListPage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const q = searchParams.get('q') ?? ''
  const status = searchParams.get('status') ?? ''
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const [draft, setDraft] = useState(q)
  // Từ khóa đổi từ chỗ khác (tìm nhanh Ctrl K, nút Lùi): ô tìm theo URL.
  const [seenQ, setSeenQ] = useState(q)
  if (seenQ !== q) {
    setSeenQ(q)
    setDraft(q)
  }
  const [creating, setCreating] = useState(false)

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (q) query.set('q', q)
  if (status) query.set('status', status)
  const accounts = useApi<Page<AccountRow>>(`/admin/accounts?${query}`, undefined, { keepPrevious: true })

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }
  const filtered = !!q || !!status
  const totalPages = Math.ceil((accounts.data?.total ?? 0) / PAGE_SIZE)

  return (
    <main>
      <h1 className="sr-only">Tài khoản</h1>
      {board && <ExpiringRolesBox />}

      <AdminPanel
        filters={
          <form
            role="search"
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              update({ q: draft.trim() })
            }}
          >
            <label className="sr-only" htmlFor="account-q">
              Tìm theo tên
            </label>
            <input id="account-q" className={inputClass} placeholder="Tên đăng nhập, họ tên" value={draft} onChange={(event) => setDraft(event.target.value)} />
            <label className="sr-only" htmlFor="account-status">
              Trạng thái
            </label>
            <select id="account-status" className={inputClass} value={status} onChange={(event) => update({ status: event.target.value })}>
              <option value="">Mọi trạng thái</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {STATUS_LABEL[value]}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline">
              Tìm
            </Button>
            {filtered && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft('')
                  setSearchParams(new URLSearchParams())
                }}
              >
                Xóa bộ lọc
              </Button>
            )}
          </form>
        }
        actions={board && <Button onClick={() => setCreating(true)}>+ Tạo tài khoản</Button>}
      >
        <AsyncState
          loading={accounts.loading}
          error={accounts.error}
          refreshing={accounts.refreshing}
          empty={accounts.data?.items.length === 0}
          emptyText={filtered ? 'Không có tài khoản khớp bộ lọc.' : 'Chưa có tài khoản nào.'}
          onRetry={accounts.reload}
        >
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Tên đăng nhập</th>
                  {board ? (
                    <>
                      <th>Email</th>
                      <th>Ban</th>
                    </>
                  ) : (
                    <>
                      <th className="text-right">Phiên đang mở</th>
                      <th className="text-right">Lần sai</th>
                      <th>Chặn đến</th>
                    </>
                  )}
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {accounts.data?.items.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <Link to={`/admin/accounts/${account.id}`} state={{ listSearch: location.search } satisfies AccountLocationState}>
                        {account.fullName}
                      </Link>
                    </td>
                    <td>{account.username}</td>
                    {board ? (
                      <>
                        <td>{account.email}</td>
                        <td>{account.department?.name ?? '—'}</td>
                      </>
                    ) : (
                      <>
                        <td className="text-right">{account.activeSessions ?? 0}</td>
                        <td className="text-right">{account.failedLoginAttempts ?? 0}</td>
                        <td className="whitespace-nowrap">
                          {account.lockoutUntil && new Date(account.lockoutUntil) > new Date() ? formatDateTime(account.lockoutUntil) : '—'}
                        </td>
                      </>
                    )}
                    <td>
                      <StatusBadge status={account.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="admin-body">
              <Pagination currentPage={page} totalPages={totalPages} onPageChange={(next) => update({ page: String(next) })} />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
      {creating && (
        <AdminModal title="Tạo tài khoản" onClose={() => setCreating(false)}>
        <CreateAccountForm
          onCreated={(result) => {
            // Sitemap §15.3: tạo xong sang trang chi tiết; mật khẩu tạm đi kèm state để hiện một lần ở đó.
            const state: AccountLocationState = {
              listSearch: location.search,
              created: { username: result.user.username, temporaryPassword: result.temporaryPassword },
            }
            setCreating(false)
            navigate(`/admin/accounts/${result.user.id}`, { state })
          }}
        />
        </AdminModal>
      )}
    </main>
  )
}
