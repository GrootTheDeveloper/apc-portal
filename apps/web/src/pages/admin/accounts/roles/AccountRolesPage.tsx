import { type FormEvent, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { ModalCloseButton } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { api } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { formatDate } from '../../../../lib/format'
import { type AccountRoles, bareDepartment, expiryFor, givenName, ROLE_LABEL, type RoleHolders, type RoleRow, roleTitle, vnDate } from '../accountTypes'

const DECISION_NOTE = { GRANT: 'nhận quyền kỹ thuật', REVOKE: 'gỡ vai này', EXTEND: 'đổi hạn của vai này' } as const

/** Vai trống ra sao nếu gỡ, để người gỡ biết trước. */
function removalNote(row: RoleRow) {
  if (row.role === 'DEPARTMENT_MANAGER') return `Nếu gỡ, Ban ${bareDepartment(row.department?.name ?? '')} sẽ tạm thời chưa có trưởng ban.`
  if (row.role === 'TECH_ADMIN') return 'Yêu cầu này cần một bạn khác đang giữ quyền kỹ thuật duyệt.'
  return 'Nếu gỡ, bạn ấy bị đăng xuất ngay và không vào được khu quản trị nữa.'
}

type RoleBoxProps = { row: RoleRow; userId: string; termEndsAt: string | null; editable: boolean; pendingAction?: 'GRANT' | 'REVOKE' | 'EXTEND' | undefined; /** số người đang giữ vai này, khi gỡ thêm một người thì không đủ hai */ shortOf: number | null; onChanged: () => void }

/** Một vai: hạn, gỡ vai (hỏi lại ngay tại chỗ, kèm lý do), giao cho người khác. */
function RoleBox({ row, userId, termEndsAt, editable, pendingAction, shortOf, onChanged }: RoleBoxProps) {
  const toast = useToast()
  const saved = row.expiresAt ? vnDate(row.expiresAt) : ''
  const [removing, setRemoving] = useState(false)
  const [expiresOn, setExpiresOn] = useState(saved)
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const overdue = !!row.expiresAt && new Date(row.expiresAt) <= new Date()
  const moved = expiresOn !== saved
  const grantTo = `/admin/access-control?grant=${row.role}${row.position ? `&at=${row.position}` : row.department ? `&at=${row.department.id}` : ''}`

  async function send(path: 'revoke' | 'expiry', body: object, done: string) {
    setPending(true)
    try {
      const result = await api<{ kind: 'role' | 'decision' }>(`/admin/accounts/${userId}/roles/${row.id}/${path}`, { body })
      toast(result.kind === 'decision' ? 'Đã gửi yêu cầu, đang chờ người thứ hai duyệt' : done)
      setRemoving(false)
      onChanged()
    } catch (caught) {
      errors.fail(caught)
    } finally {
      setPending(false)
    }
  }
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (removing) void send('revoke', { reason }, 'Đã gỡ vai')
    else void send('expiry', { reason, expiresAt: expiryFor(expiresOn, termEndsAt) }, 'Đã lưu hạn mới')
  }

  const head = (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <h2 className="min-w-0 text-[17px] font-extrabold">{roleTitle(row)}</h2>
      {editable && !removing ? (
        <Button type="button" variant="outline" disabled={shortOf !== null || !!pendingAction} onClick={() => { setReason(''); errors.reset(); setRemoving(true) }}>
          Gỡ vai
        </Button>
      ) : (
        <span className={overdue ? 'font-extrabold text-apc-red-deep' : 'text-muted'}>{row.expiresAt ? `${overdue ? 'quá hạn từ' : 'tới'} ${formatDate(row.expiresAt)}` : 'không có hạn'}</span>
      )}
    </div>
  )
  const box = `mt-3 rounded-[14px] border p-4 ${removing ? 'border-apc-red shadow-[inset_0_0_0_1px_#C23B22]' : 'border-[#d5dde8]'}`
  const waiting = row.status === 'PENDING' && <p className="admin-note mt-2.5 !mb-0">Vai này có hiệu lực khi bạn ấy bật xác minh 2 bước.</p>
  if (!editable) {
    return (
      <section className={box}>
        {head}
        {waiting}
      </section>
    )
  }

  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate className={box}>
      {head}
      {waiting}
      {errors.message && (
        <p role="alert" className="admin-note admin-note-red mt-2.5 !mb-0">
          {errors.message}
        </p>
      )}
      {pendingAction && (
        <p className="admin-note admin-note-gold mt-2.5 !mb-0">
          Đang có yêu cầu {DECISION_NOTE[pendingAction]} chờ người thứ hai duyệt. Nếu muốn đổi khác, bạn{' '}
          <Link className="underline" to="/admin/access-control">
            rút yêu cầu đó
          </Link>{' '}
          trước nhé.
        </p>
      )}

      {removing ? (
        <>
          <p className="my-2.5 font-bold text-apc-red-deep">Bạn muốn gỡ vai này không? {removalNote(row)}</p>
          <label className={labelClass}>
            Lý do
            <input name="reason" autoFocus className={inputClass} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} aria-invalid={!!errors.fields.reason} disabled={pending} />
            <FieldError messages={errors.fields.reason} />
          </label>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {!reason.trim() && <p className="mr-auto text-muted">Bạn điền lý do để tiếp tục nhé.</p>}
            <Button type="button" variant="outline" disabled={pending} onClick={() => { errors.reset(); setRemoving(false) }}>
              Giữ lại
            </Button>
            <Button type="submit" variant="danger" disabled={pending || !reason.trim()}>
              {pending ? 'Đang gửi…' : row.role === 'TECH_ADMIN' ? 'Gửi duyệt gỡ vai' : 'Gỡ vai'}
            </Button>
          </div>
        </>
      ) : (
        <>
          <label className={`${labelClass} mt-2`}>
            Hết hạn ngày
            <input
              type="date"
              name="expiresAt"
              className={inputClass}
              value={expiresOn}
              min={vnDate(new Date())}
              {...(termEndsAt ? { max: vnDate(termEndsAt) } : {})}
              onChange={(event) => {
                setExpiresOn(event.target.value)
                if (!reason) setReason('Đổi hạn theo nhiệm kỳ')
              }}
              aria-invalid={!!errors.fields.expiresAt}
              disabled={pending || !!pendingAction}
            />
            <FieldError messages={errors.fields.expiresAt} />
          </label>
          {moved && (
            <label className={`${labelClass} mt-2.5`}>
              Lý do
              <input name="reason" className={inputClass} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} aria-invalid={!!errors.fields.reason} disabled={pending} />
              <FieldError messages={errors.fields.reason} />
            </label>
          )}
          {shortOf !== null && (
            <p className="admin-note admin-note-gold mt-3 !mb-0 flex gap-2.5">
              <Icon name="warning" className="text-[21px]" />
              <span>
                Hiện chỉ còn {shortOf} người {row.role === 'BOARD' ? 'trong Ban Chủ nhiệm' : 'giữ quyền kỹ thuật'}, nếu gỡ thêm sẽ bị thiếu. Bạn hãy giao cho người mới trước khi gỡ.
              </span>
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Link className={buttonClass('text', '!px-0')} to={grantTo}>
              <Icon name="person_add" className="text-[20px]" />
              Giao cho người khác
            </Link>
            <Button type="submit" variant="blue" className="ml-auto" disabled={pending || !moved || !expiresOn || !!pendingAction}>
              <Icon name="check" className="text-[20px]" />
              {pending ? 'Đang lưu…' : row.role === 'TECH_ADMIN' ? 'Gửi duyệt hạn mới' : 'Lưu hạn mới'}
            </Button>
          </div>
        </>
      )}
    </form>
  )
}

/** PAGE-MGT-MEM-06: các vai một bạn đang giữ. BOARD gỡ, đổi hạn, giao cho người khác; TECH_ADMIN chỉ xem phần quyền kỹ thuật. */
export function AccountRolesPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const roles = useApi<AccountRoles>(`/admin/accounts/${encodeURIComponent(id)}/roles`)
  const holders = useApi<RoleHolders>('/admin/access-control/roles')
  const reload = () => {
    roles.reload()
    holders.reload()
  }

  const data = roles.data
  const self = data?.user.id === user?.id
  const current = data?.roles.filter((row) => row.status === 'PENDING' || row.status === 'ACTIVE') ?? []
  const pending = data?.decisions.filter((decision) => decision.status === 'PENDING') ?? []
  /** Gỡ xong phải còn ít nhất hai người khác giữ vai đặc quyền này (RP-06, RP-07). */
  const shortOf = (row: RoleRow) => {
    if (row.role === 'DEPARTMENT_MANAGER' || row.status !== 'ACTIVE') return null
    const holding = (holders.data?.holders ?? []).filter((holder) => holder.role === row.role && holder.status === 'ACTIVE' && holder.accountStatus === 'ACTIVE')
    return holding.filter((holder) => holder.userId !== id).length < 2 ? holding.length : null
  }

  return (
    <main className="person-box">
      <AsyncState loading={roles.loading || holders.loading} error={roles.error ?? holders.error} empty={false} onRetry={reload}>
        {data && (
          <>
            <div className="person-row">
              <PersonAvatar name={data.user.fullName} src={data.user.avatarUrl} size={52} />
              <div className="min-w-0 flex-1 leading-tight">
                <h1 className="admin-title">{data.user.fullName}</h1>
                {board && <p className="text-muted">{[data.user.department ? `Ban ${bareDepartment(data.user.department.name)}` : 'Chưa có ban', data.user.cohort].filter(Boolean).join(', ')}</p>}
              </div>
            </div>
            {self && <p className="admin-note mt-3 !mb-0">Đây là vai của bạn. Bạn nhờ một bạn khác trong Ban Chủ nhiệm khi cần đổi nhé.</p>}
            {pending.some((decision) => decision.action === 'GRANT') && (
              <p className="admin-note admin-note-gold mt-3 !mb-0">{givenName(data.user.fullName)} đang chờ người thứ hai duyệt để nhận quyền kỹ thuật.</p>
            )}
            {current.length === 0 && <p className="mt-3 text-muted">{board ? 'Bạn này chỉ có vai Thành viên.' : 'Bạn này không giữ quyền kỹ thuật.'}</p>}
            {current.length === 0 && board && !self && (
              <div className="mt-3 flex flex-wrap gap-2 pb-4">
                {(['DEPARTMENT_MANAGER', 'BOARD'] as const).map((role) => (
                  <Link key={role} className={buttonClass('blue')} to={`/admin/access-control?${new URLSearchParams({ grant: role, to: data.user.id })}`}>
                    Giao vai {ROLE_LABEL[role]}
                  </Link>
                ))}
              </div>
            )}
            {current.map((row) => (
              <RoleBox
                // Hạn đã lưu đổi thì ô ngày lấy lại giá trị mới.
                key={`${row.id}:${row.expiresAt}`}
                row={row}
                userId={data.user.id}
                termEndsAt={data.termEndsAt}
                editable={board && !self}
                pendingAction={pending.find((decision) => decision.userRoleId === row.id)?.action}
                shortOf={shortOf(row)}
                onChanged={reload}
              />
            ))}
          </>
        )}
      </AsyncState>
      {(!board || self || current.length === 0) && (
        <div className="admin-actions">
          <ModalCloseButton>Đóng</ModalCloseButton>
        </div>
      )}
    </main>
  )
}
