import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { AdminPanel } from '../../../../components/AdminPanel'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { inputClass, labelClass } from '../../../../components/formClass'
import { useApi } from '../../../../hooks/useApi'
import { api, ApiError } from '../../../../lib/api'
import { fieldErrors } from '../../../../lib/formErrors'
import type { ApplicationDetail } from '../../../recruitment/types'

export function ConvertMemberModal({
  app,
  roundId,
  applicationId,
  onClose,
  onSuccess,
}: {
  app: ApplicationDetail
  roundId: string
  applicationId: string
  onClose: () => void
  onSuccess: () => void
}) {
  const departments = useApi<{ id: string; name: string }[]>('/admin/accounts/departments')
  const suggestion = useApi<{ suggestedUsername: string }>(
    `/admin/recruitment/${roundId}/applications/${applicationId}/suggest-username`,
  )
  const [customUsername, setCustomUsername] = useState<string | null>(null)
  const username = customUsername ?? suggestion.data?.suggestedUsername ?? ''
  const [departmentId, setDepartmentId] = useState(app.desiredDepartmentId ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [confirmingClose, setConfirmingClose] = useState(false)
  const [copiedPassword, setCopiedPassword] = useState(false)
  const [copiedCredentials, setCopiedCredentials] = useState(false)
  const [error, setError] = useState<{
    message: string
    existingUserId?: string
    fields?: Record<string, string[]>
  } | null>(null)
  const [result, setResult] = useState<{
    alreadyConverted: boolean
    user: { id: string; username: string; fullName: string; email: string }
    temporaryPassword?: string
  } | null>(null)

  function handleResetSuggestion() {
    setCustomUsername(null)
    suggestion.reload()
  }

  function handleCloseModal() {
    // Xóa mật khẩu tạm khỏi component state, không lưu vào local storage (STATE-03)
    setResult(null)
    onClose()
    if (result) onSuccess()
  }

  /** Đóng bằng ×, Esc hoặc bấm ra ngoài: không đóng khi đang gửi; mật khẩu tạm chỉ hiện một lần nên hỏi lại. */
  function requestClose() {
    if (submitting) return
    if (result?.temporaryPassword) setConfirmingClose(true)
    else handleCloseModal()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      const res = await api<{
        alreadyConverted: boolean
        user: { id: string; username: string; fullName: string; email: string }
        temporaryPassword?: string
      }>(`/admin/recruitment/${roundId}/applications/${applicationId}/convert`, {
        method: 'POST',
        body: {
          username: username.trim(),
          departmentId: departmentId || null,
        },
      })
      setResult(res)
    } catch (caught) {
      if (caught instanceof ApiError) {
        const existingId = (caught.data as { existingUserId?: string } | undefined)?.existingUserId
        setError({
          message: caught.message,
          existingUserId: existingId,
          fields: fieldErrors(caught),
        })
      } else {
        setError({
          message: 'Không thể tạo tài khoản thành viên. Vui lòng thử lại.',
        })
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCopyPassword() {
    if (!result?.temporaryPassword) return
    await navigator.clipboard.writeText(result.temporaryPassword)
    setCopiedPassword(true)
    setTimeout(() => setCopiedPassword(false), 2500)
  }

  async function handleCopyCredentials() {
    if (!result?.temporaryPassword) return
    const credentialsText = `Tên đăng nhập: ${result.user.username}\nMật khẩu tạm thời: ${result.temporaryPassword}\n(Hạn sử dụng: 72 giờ — Yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên)`
    await navigator.clipboard.writeText(credentialsText)
    setCopiedCredentials(true)
    setTimeout(() => setCopiedCredentials(false), 2500)
  }

  return (
    <AdminModal narrow title="Xác nhận tạo thành viên" onClose={requestClose}>
      {result ? (
        <>
          {result.alreadyConverted ? (
            <div className="admin-note admin-note-gold">
              <p>Hồ sơ này đã được chuyển thành viên trước đó.</p>
              <p>
                Tài khoản: @{result.user.username} ({result.user.fullName})
              </p>
            </div>
          ) : (
            /* STATE-03: Hiện mật khẩu tạm một lần duy nhất */
            <>
              <p className="admin-note">
                Tạo tài khoản thành viên thành công! {result.user.fullName} (@{result.user.username}) đang ở trạng thái Chờ kích
                hoạt.
              </p>
              <div role="status" className="rounded-md bg-ink p-4 text-paper">
                <p className="text-[13px] font-bold text-apc-gold-soft">Mật khẩu tạm, chỉ hiển thị một lần duy nhất</p>
                <p className="mt-2">
                  Tên đăng nhập: <strong>@{result.user.username}</strong>
                </p>
                <p className="mt-1 select-all break-all font-code text-[22px] font-bold tracking-wide">{result.temporaryPassword}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="light" onClick={handleCopyPassword}>
                    {copiedPassword ? '✓ Đã chép' : 'Sao chép mật khẩu'}
                  </Button>
                  <Button variant="light" onClick={handleCopyCredentials}>
                    {copiedCredentials ? '✓ Đã chép thông tin đăng nhập' : 'Sao chép thông tin đăng nhập'}
                  </Button>
                </div>
                <p className="mt-3 text-paper/80">
                  Mật khẩu hết hạn sau 72 giờ. Hãy gửi thông tin này cho thành viên qua kênh nội bộ an toàn.
                </p>
              </div>
            </>
          )}
          <div className="admin-actions mt-2">
            <Link to={`/admin/members/${result.user.id}`} className={buttonClass(result.alreadyConverted ? 'primary' : 'outline')}>
              {result.alreadyConverted ? 'Xem trang chi tiết thành viên' : 'Mở trang chi tiết thành viên'}
            </Link>
            <Button variant={result.alreadyConverted ? 'outline' : 'primary'} onClick={handleCloseModal}>
              {result.alreadyConverted ? 'Đóng' : 'Đã lưu thông tin & Đóng'}
            </Button>
          </div>
        </>
      ) : (
        /* Form chuyển thành viên */
        <form onSubmit={handleSubmit} noValidate>
          {/* Cảnh báo trùng thành viên */}
          {error && (
            <div role="alert" className="admin-note admin-note-red">
              <p>{error.message}</p>
              {error.existingUserId && (
                <Link to={`/admin/members/${error.existingUserId}`} className="underline">
                  Mở hồ sơ thành viên trùng khớp
                </Link>
              )}
            </div>
          )}

          <AdminPanel>
            <h2 className="admin-h2">Thông tin kiểm tra ứng viên</h2>
            <dl className="admin-body admin-fields">
              <div>
                <dt>Họ và tên</dt>
                <dd>{app.applicantName}</dd>
              </div>
              <div>
                <dt>MSSV</dt>
                <dd>{app.studentId}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{app.applicantEmail}</dd>
              </div>
              <div>
                <dt>Khoa / Ngành</dt>
                <dd>
                  {app.faculty || '—'} {app.major ? `(${app.major})` : ''}
                </dd>
              </div>
              <div>
                <dt>Ban chuyên môn nguyện vọng</dt>
                <dd>{app.desiredDepartment?.name ?? 'Chưa chọn'}</dd>
              </div>
            </dl>
          </AdminPanel>

          <AdminPanel>
            <h2 className="admin-h2">Tài khoản thành viên</h2>
            <div className="admin-body admin-form">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="convert-username" className={labelClass}>
                    Tên đăng nhập (username)
                  </label>
                  <button
                    type="button"
                    onClick={handleResetSuggestion}
                    disabled={suggestion.loading || suggestion.refreshing || submitting}
                    className="text-[13px] font-bold text-apc-blue hover:underline"
                  >
                    {suggestion.loading || suggestion.refreshing ? 'Đang gợi ý...' : 'Lấy lại gợi ý'}
                  </button>
                </div>
                <input
                  id="convert-username"
                  type="text"
                  value={username}
                  onChange={(e) => setCustomUsername(e.target.value.toLowerCase())}
                  placeholder="vd: nguyen.van.a"
                  pattern="^[a-z0-9._-]+$"
                  className={inputClass}
                  aria-invalid={!!error?.fields?.username}
                  required
                  disabled={submitting}
                />
                {error?.fields?.username?.map((msg) => (
                  <p key={msg} className="font-bold text-apc-red">
                    {msg}
                  </p>
                ))}
                <p className="text-[13px] text-muted">
                  3–50 ký tự, chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.
                </p>
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor="convert-dept" className={labelClass}>
                  Ban chuyên môn chính thức
                </label>
                <select
                  id="convert-dept"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className={inputClass}
                  aria-invalid={!!error?.fields?.departmentId}
                  disabled={submitting || departments.loading}
                >
                  <option value="">Chưa phân ban</option>
                  {departments.data?.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
                {error?.fields?.departmentId?.map((msg) => (
                  <p key={msg} className="font-bold text-apc-red">
                    {msg}
                  </p>
                ))}
              </div>
            </div>
          </AdminPanel>

          <div className="admin-actions mt-2">
            <ModalCloseButton disabled={submitting}>Hủy</ModalCloseButton>
            <Button type="submit" disabled={submitting || !username.trim()}>
              {submitting ? 'Đang tạo...' : 'Xác nhận tạo tài khoản'}
            </Button>
          </div>
        </form>
      )}
      <ConfirmDialog
        open={confirmingClose}
        title="Đã lưu mật khẩu tạm chưa?"
        description="Mật khẩu tạm chỉ hiện một lần. Đóng rồi thì phải cấp lại mật khẩu mới."
        confirmLabel="Đã lưu, đóng"
        cancelLabel="Quay lại"
        reason="none"
        onConfirm={async () => handleCloseModal()}
        onClose={() => setConfirmingClose(false)}
      />
    </AdminModal>
  )
}
