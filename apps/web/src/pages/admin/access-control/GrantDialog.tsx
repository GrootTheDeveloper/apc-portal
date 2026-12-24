import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api, type Page } from '../../../lib/api'
import { type AccountRow, bareDepartment, expiryFor, givenName, type ManagedRole, type RoleHolders, type Seat, SEAT_SHORT, shortName, vnDate } from '../accounts/accountTypes'

const TITLE: Record<ManagedRole, string> = { BOARD: 'Giao vai Ban Chủ nhiệm', DEPARTMENT_MANAGER: 'Giao vai Trưởng ban', TECH_ADMIN: 'Giao quyền kỹ thuật', TESTER: 'Giao vai Tester' }
const personLine = (account: AccountRow) => [account.department ? `Ban ${bareDepartment(account.department.name)}` : 'Chưa có ban', account.cohort].filter(Boolean).join(', ')

type GrantDialogProps = {
  role: ManagedRole
  /** ban hoặc ghế chọn sẵn khi mở từ hộp Sửa vai */
  place: string | null
  /** người chọn sẵn khi mở từ hồ sơ của bạn ấy */
  to: string | null
  data: RoleHolders
  viewerId: string
  onClose: () => void
  onChanged: () => void
}

/** Giao một vai: chọn người, chọn ban hoặc chức danh, thấy ai đang giữ và ai sẽ thôi, chọn ngày hết hạn. */
export function GrantDialog({ role, place: initialPlace, to, data, viewerId, onClose, onChanged }: GrantDialogProps) {
  const toast = useToast()
  const accounts = useApi<Page<AccountRow>>('/admin/accounts?status=ACTIVE&pageSize=1000')
  const [userId, setUserId] = useState(to ?? '')
  const [placeId, setPlaceId] = useState(initialPlace ?? '')
  const [expiresOn, setExpiresOn] = useState(data.termEndsAt ? vnDate(data.termEndsAt) : '')
  const [reason, setReason] = useState(role === 'TESTER' ? 'Thử web trước khi mở cho cả CLB' : 'Giao vai cho nhiệm kỳ này')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()

  const sameRole = data.holders.filter((holder) => holder.role === role)
  const places =
    role === 'BOARD'
      ? (Object.keys(SEAT_SHORT) as Seat[]).map((seat) => ({ id: seat as string, label: SEAT_SHORT[seat], holders: sameRole.filter((holder) => holder.position === seat) }))
      : role === 'DEPARTMENT_MANAGER'
        ? data.departments.map(({ id, name }) => ({ id, label: bareDepartment(name), holders: sameRole.filter((holder) => holder.department?.id === id) }))
        : []
  const place = places.find((item) => item.id === placeId)
  // Một ban có hai trưởng ban thì người giữ lâu hơn thôi vai, người còn lại giữ nguyên.
  const leaving = place?.holders[0]
  const own = leaving?.userId === viewerId

  // Ai đang giữ đúng vai này rồi thì không nằm trong ô chọn.
  const taken = new Set((role === 'DEPARTMENT_MANAGER' ? (place?.holders ?? []) : data.holders.filter((holder) => holder.role === role)).map((holder) => holder.userId))
  const candidates = (accounts.data?.items ?? [])
    .filter((account) => account.id !== viewerId && !taken.has(account.id))
    .toSorted((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
  const person = candidates.find((account) => account.id === userId)
  // Người gửi không tự duyệt được: không còn ai khác giữ quyền kỹ thuật thì yêu cầu nằm chờ mãi.
  const noApprover =
    role === 'TECH_ADMIN' && !sameRole.some((holder) => holder.userId !== viewerId && holder.status === 'ACTIVE' && holder.accountStatus === 'ACTIVE')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const missing = {
      ...(person ? {} : { userId: ['Bạn chọn một người nhé.'] }),
      ...(places.length > 0 && !place ? { place: [role === 'BOARD' ? 'Bạn chọn một chức danh nhé.' : 'Bạn chọn một ban nhé.'] } : {}),
      ...(expiresOn ? {} : { expiresAt: ['Bạn chọn ngày hết hạn nhé.'] }),
    }
    if (!person || Object.keys(missing).length > 0) return errors.reject(missing)
    setPending(true)
    try {
      const result = await api<{ kind: 'role' | 'decision'; status: string }>(`/admin/accounts/${person.id}/roles`, {
        body: {
          role,
          reason,
          expiresAt: expiryFor(expiresOn, data.termEndsAt),
          ...(role === 'BOARD' ? { position: placeId } : role === 'DEPARTMENT_MANAGER' ? { departmentId: placeId } : {}),
          ...(leaving ? { replaceRoleId: leaving.roleId } : {}),
        },
      })
      const name = shortName(person.fullName)
      onClose()
      toast(
        result.kind === 'decision'
          ? 'Đã gửi yêu cầu, đang chờ người thứ hai duyệt'
          : result.status === 'PENDING'
            ? `Đã giao vai cho ${name}. Sau khi bật xác minh 2 bước, bạn ấy sẽ dùng được vai này`
            : `Đã giao vai cho ${name}`,
      )
      onChanged()
    } catch (caught) {
      errors.fail(caught)
    } finally {
      setPending(false)
    }
  }

  return (
    <AdminModal narrow title={TITLE[role]} onClose={onClose}>
      <AsyncState loading={accounts.loading} error={accounts.error} empty={false} onRetry={accounts.reload}>
        <form {...errors.form} onSubmit={handleSubmit} noValidate className="person-box grid gap-4">
          {errors.message && (
            <div role="alert" className="admin-note admin-note-red !mb-0">
              <p>{errors.message}</p>
              {errors.stale && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2"
                  onClick={() => {
                    errors.reset()
                    onChanged()
                  }}
                >
                  Tải lại
                </Button>
              )}
            </div>
          )}

          <label className={labelClass}>
            Giao cho ai
            <span className="person-select">
              {person && <PersonAvatar name={person.fullName} src={person.avatarUrl ?? null} size={32} />}
              <select name="userId" className={inputClass} value={person ? userId : ''} onChange={(event) => setUserId(event.target.value)} aria-invalid={!!errors.fields.userId} disabled={pending}>
                <option value="">Bạn chọn một người</option>
                {candidates.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.fullName} ({personLine(account)})
                  </option>
                ))}
              </select>
            </span>
            <span className="font-body text-[14px] font-normal">Chỉ chọn được bạn đã đăng nhập và đặt mật khẩu riêng.</span>
            <FieldError messages={errors.fields.userId} />
          </label>

          {places.length > 0 && (
            <fieldset disabled={pending} className="min-w-0">
              <legend className="field-label mb-1">{role === 'BOARD' ? 'Chức danh' : 'Chọn ban'}</legend>
              <div className={`grid gap-2 ${role === 'BOARD' ? 'sm:grid-cols-3' : 'grid-cols-2'}`}>
                {places.map((item) => (
                  <label key={item.id} className="choice-tile">
                    <input type="radio" name="place" className="sr-only" checked={item.id === placeId} aria-invalid={!!errors.fields.place} onChange={() => setPlaceId(item.id)} />
                    <b className="block">{item.label}</b>
                    <span className="block text-[14px]">
                      {item.holders.length > 0 ? `${role === 'BOARD' ? '' : 'Đang là '}${item.holders.map((holder) => shortName(holder.fullName)).join(', ')}` : 'Chưa có ai'}
                    </span>
                  </label>
                ))}
              </div>
              <FieldError messages={errors.fields.place} />
            </fieldset>
          )}

          {leaving && (
            <p className="admin-note admin-note-gold !mb-0 flex gap-2.5">
              <Icon name="swap_horiz" className="text-[21px]" />
              <span>
                {own
                  ? 'Bạn đang giữ vai này nên không tự giao đi được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm giao giúp nhé.'
                  : `Hiện ${shortName(leaving.fullName)} đang giữ vai này. Khi việc giao vai hoàn tất, ${givenName(leaving.fullName)} sẽ thôi giữ vai.`}
              </span>
            </p>
          )}
          {person && (role === 'BOARD' || role === 'TECH_ADMIN') && !person.twoFactorEnabled && (
            <p className="admin-note !mb-0">{givenName(person.fullName)} chưa bật xác minh 2 bước. Web sẽ nhắc bạn ấy bật ở lần đăng nhập tới, sau khi bật xong bạn ấy sẽ dùng được vai này.</p>
          )}

          <label className={labelClass}>
            Giao tới ngày
            <input
              type="date"
              name="expiresAt"
              className={inputClass}
              value={expiresOn}
              min={vnDate(new Date())}
              {...(data.termEndsAt ? { max: vnDate(data.termEndsAt) } : {})}
              onChange={(event) => setExpiresOn(event.target.value)}
              aria-invalid={!!errors.fields.expiresAt}
              disabled={pending}
            />
            <span className="font-body text-[14px] font-normal">
              {data.termEndsAt ? 'Mặc định là hết nhiệm kỳ' : 'CLB chưa có ngày hết nhiệm kỳ, bạn điền ở Website, mục Thiết lập trước nhé'}
            </span>
            <FieldError messages={errors.fields.expiresAt} />
          </label>
          <label className={labelClass}>
            Lý do
            <input name="reason" className={inputClass} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} aria-invalid={!!errors.fields.reason} disabled={pending} />
            <FieldError messages={errors.fields.reason} />
          </label>
          {role === 'TESTER' && (
            <p className="admin-note admin-note-gold !mb-0">Bạn ấy sẽ xem được mọi trang quản trị, kể cả MSSV, số điện thoại và đơn ứng tuyển. Những gì bạn ấy thử đều diễn ra trên web thật.</p>
          )}
          {role === 'TECH_ADMIN' && <p className="text-muted">Quyền kỹ thuật cần hai người đồng ý: bạn gửi, rồi một bạn đang giữ quyền này duyệt.</p>}
          {noApprover && (
            <p className="admin-note admin-note-gold !mb-0">
              {sameRole.some((holder) => holder.userId === viewerId)
                ? 'Hiện chỉ mình bạn giữ quyền kỹ thuật, mà người gửi không tự duyệt được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm gửi yêu cầu này, rồi bạn duyệt.'
                : 'Chưa có ai giữ quyền kỹ thuật để duyệt yêu cầu này.'}
            </p>
          )}

          <div className="admin-actions">
            <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
            <Button type="submit" disabled={pending || own || noApprover}>
              <Icon name={role === 'TECH_ADMIN' ? 'send' : 'check'} className="text-[20px]" />
              {pending ? 'Đang gửi…' : role === 'TECH_ADMIN' ? 'Gửi duyệt' : 'Giao vai'}
            </Button>
          </div>
        </form>
      </AsyncState>
    </AdminModal>
  )
}
