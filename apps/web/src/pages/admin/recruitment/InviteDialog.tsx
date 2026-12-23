import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { ZaloButton } from '../../../components/ZaloButton'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import type { RecruitmentInvite, RecruitmentRound } from '../../recruitment/types'
import { departmentLabel } from './board'
import { invitableDepartments, inviteLink, inviteMessage } from './inviteText'

const UNDECIDED = 'chua-ro'

type InviteDialogProps = {
  round: RecruitmentRound
  wholeRound: boolean
  /** lời mời đang chờ, mở lại để đổi link hoặc bỏ; trống là mời bạn mới */
  invite?: RecruitmentInvite | undefined
  onChanged: () => void
  onClose: () => void
}

/** Mời thẳng một bạn vào phỏng vấn. Link có mã chỉ trả về một lần lúc tạo, nên nhắn ngay trong hộp này. */
export function InviteDialog(props: InviteDialogProps) {
  return (
    <AdminModal narrow title={props.invite ? `Lời mời của ${props.invite.fullName}` : 'Mời một bạn phỏng vấn, không cần chờ đơn'} onClose={props.onClose}>
      <InviteForm {...props} />
    </AdminModal>
  )
}

function InviteForm({ round, wholeRound, invite, onChanged, onClose }: InviteDialogProps) {
  const { user } = useAuth()
  const toast = useToast()
  const errors = useFormErrors()
  const departments = invitableDepartments(round, user, wholeRound)
  const canLeaveOpen = wholeRound && round.allowUndecided
  const [values, setValues] = useState(() => ({
    fullName: invite?.fullName ?? '',
    phoneNumber: invite?.phoneNumber ?? '',
    department: invite ? (invite.department?.id ?? UNDECIDED) : departments.length === 1 && !canLeaveOpen ? departments[0]!.id : '',
  }))
  const [token, setToken] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  /** tin người mời tự sửa */
  const [own, setOwn] = useState<string | null>(null)

  const department = departments.find(({ id }) => id === values.department)
  const message = own ?? inviteMessage(values.fullName, department?.name, token ? inviteLink(round.slug, token) : '(link riêng của bạn ấy)')
  const set = (patch: Partial<typeof values>) => setValues((current) => ({ ...current, ...patch }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving || token) return
    setSaving(true)
    errors.reset()
    try {
      const { fullName, phoneNumber } = values
      const departmentId = values.department === UNDECIDED ? null : values.department
      const created = await api<{ token: string }>(`/admin/recruitment/${round.id}/invites`, { body: { fullName, phoneNumber, departmentId } })
      setToken(created.token)
      onChanged()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được lời mời. Bạn thử lại giúp nhé.')
    }
    setSaving(false)
  }

  const { fields } = errors
  return (
    <>
      <form {...errors.form} noValidate aria-busy={saving} onSubmit={submit}>
        <div className="grid gap-3.5 px-2 pb-4">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red !mb-0">
              {errors.message}
            </p>
          )}
          <fieldset disabled={saving || !!token} className="grid min-w-0 items-start gap-3 sm:grid-cols-[1.2fr_1fr_1fr]">
            <label className={labelClass}>
              Họ và tên
              <input name="fullName" value={values.fullName} maxLength={100} autoComplete="off" aria-invalid={!!fields.fullName} className={inputClass} onChange={(event) => set({ fullName: event.target.value })} />
              <FieldError messages={fields.fullName} />
            </label>
            <label className={labelClass}>
              Số Zalo
              <input
                name="phoneNumber"
                type="tel"
                value={values.phoneNumber}
                readOnly={!!invite}
                maxLength={30}
                autoComplete="off"
                aria-invalid={!!fields.phoneNumber}
                className={`${inputClass} ${invite ? 'read-only:bg-soft' : ''}`}
                onChange={(event) => set({ phoneNumber: event.target.value })}
              />
              <FieldError messages={fields.phoneNumber} />
            </label>
            <label className={labelClass}>
              Ban
              <select name="departmentId" value={values.department} aria-invalid={!!fields.departmentId} className={inputClass} onChange={(event) => set({ department: event.target.value })}>
                <option value="" disabled>
                  Chọn ban
                </option>
                {departments.map((item) => (
                  <option key={item.id} value={item.id}>
                    {departmentLabel(item)}
                  </option>
                ))}
                {canLeaveOpen && <option value={UNDECIDED}>Chưa rõ ban</option>}
              </select>
              <FieldError messages={fields.departmentId} />
            </label>
          </fieldset>

          <div className="copy-message">
            <div>
              <b>Tin nhắn mời</b>
              {token ? (
                <ZaloButton phone={values.phoneNumber} text={message} />
              ) : (
                <Button type="button" variant="blue" disabled aria-describedby="invite-hint">
                  <Icon name="chat" className="text-[20px]" />
                  Nhắn Zalo
                </Button>
              )}
            </div>
            <textarea aria-label="Tin nhắn mời" value={message} readOnly={!token} rows={4} onChange={(event) => setOwn(event.target.value)} />
            <p id="invite-hint" role="status" className="!font-normal text-[14.5px] text-muted">
              {token
                ? 'Đã có link riêng cho bạn ấy. Bạn nhắn ngay nhé, vì đóng hộp này rồi thì muốn nhắn lại phải tạo link mới.'
                : invite
                  ? 'Vì link chỉ hiện một lần, bạn hãy tạo link mới nếu muốn nhắn lại. Khi đó link cũ sẽ hết dùng được.'
                  : 'Bạn ấy sẽ vào cột Phỏng vấn với nhãn Được mời. Khi mở link, bạn ấy sẽ tự điền phần thông tin còn lại và tự đánh dấu đồng ý.'}
            </p>
          </div>
        </div>
        <div className="admin-actions">
          {invite && !token && (
            <Button type="button" variant="danger" className="max-sm:!basis-full sm:mr-auto" disabled={saving} onClick={() => setCancelling(true)}>
              Bỏ lời mời
            </Button>
          )}
          <ModalCloseButton disabled={saving}>{token ? 'Đóng' : 'Quay lại'}</ModalCloseButton>
          {!token && (
            <Button type="submit" disabled={saving}>
              <Icon name={invite ? 'link' : 'check'} className="text-[20px]" />
              {saving ? 'Đang lưu…' : invite ? 'Tạo link mới' : 'Thêm vào Phỏng vấn'}
            </Button>
          )}
        </div>
      </form>
      {invite && (
        <ConfirmDialog
          open={cancelling}
          danger
          title={`Bỏ lời mời của ${invite.fullName}?`}
          description="Link đã gửi sẽ hết dùng được ngay. Bạn ấy vẫn có thể nộp đơn như bình thường."
          confirmLabel="Bỏ lời mời"
          reason="none"
          onConfirm={async () => {
            await api(`/admin/recruitment/${round.id}/invites/${invite.id}/cancel`, { body: {} })
            toast('Đã bỏ lời mời')
            onChanged()
            onClose()
          }}
          onClose={() => setCancelling(false)}
          onReload={() => {
            onChanged()
            onClose()
          }}
        />
      )}
    </>
  )
}
