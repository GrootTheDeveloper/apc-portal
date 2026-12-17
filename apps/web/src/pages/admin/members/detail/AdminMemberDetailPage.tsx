import { type FormEvent, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AdminModal } from '../../../../components/AdminModal'
import { buttonClass } from '../../../../components/buttonClass'
import { ROLE_STATUS_LABEL, type RoleStatus } from '../../accounts/accountTypes'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { inputClass, labelClass } from '../../../../components/formClass'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { api, ApiError } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { formatDate, formatDateTime } from '../../../../lib/format'
import { fieldErrors } from '../../../../lib/formErrors'
import {
  ACCOUNT_STATUS_LABEL,
  ATTENDANCE_STATUS_LABEL,
  type MemberDetail,
  MEMBER_STATUS_LABEL,
  type MemberStatus,
  ROLE_LABEL,
} from '../members.types'


function MemberEditForm({
  detail,
  departments,
  onReload,
}: {
  detail: MemberDetail
  departments: { id: string; name: string }[]
  onReload: () => void
}) {
  const [formDraft, setFormDraft] = useState({
    studentId: detail.profile.studentId ?? '',
    email: detail.profile.email,
    departmentId: detail.organization.department?.id ?? '',
    memberStatus: detail.organization.memberStatus,
    reason: '',
  })

  const [pending, setPending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [fieldIssueMap, setFieldIssueMap] = useState<Record<string, string[]>>({})
  const [confirmLeftOpen, setConfirmLeftOpen] = useState(false)

  function resetForm() {
    setFormDraft({
      studentId: detail.profile.studentId ?? '',
      email: detail.profile.email,
      departmentId: detail.organization.department?.id ?? '',
      memberStatus: detail.organization.memberStatus,
      reason: '',
    })
    setErrorMessage(null)
    setSuccessMessage(null)
    setFieldIssueMap({})
  }

  async function executeSave(payload: {
    studentId?: string | null
    email?: string
    departmentId?: string | null
    memberStatus?: MemberStatus
    reason: string
  }) {
    setPending(true)
    setErrorMessage(null)
    setSuccessMessage(null)
    setFieldIssueMap({})

    try {
      await api(`/admin/members/${detail.profile.id}`, {
        method: 'PATCH',
        body: { ...payload, updatedAt: detail.profile.updatedAt },
      })
      setSuccessMessage('Cập nhật thông tin thành viên thành công.')
      onReload()
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 409) {
          setErrorMessage(caught.message || 'Xung đột dữ liệu. Vui lòng thử lại.')
        } else if (caught.status === 422) {
          setErrorMessage('Vui lòng kiểm tra lại thông tin nhập vào.')
          setFieldIssueMap(fieldErrors(caught))
        } else {
          setErrorMessage(caught.message || 'Có lỗi xảy ra khi lưu.')
        }
      } else {
        setErrorMessage('Không thể kết nối đến máy chủ.')
      }
    } finally {
      setPending(false)
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault()

    // QĐ-3: Nếu chọn chuyển sang LEFT, yêu cầu mở modal xác nhận mạnh
    if (formDraft.memberStatus === 'LEFT') {
      setConfirmLeftOpen(true)
      return
    }

    executeSave({
      studentId: formDraft.studentId.trim() || null,
      email: formDraft.email.trim() || undefined,
      departmentId: formDraft.departmentId || null,
      memberStatus: formDraft.memberStatus,
      reason: formDraft.reason.trim(),
    })
  }

  return (
    <AdminPanel>
      <h1 className="sr-only">Sửa thành viên</h1>

      {errorMessage && (
        <div className="admin-note admin-note-red">
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div className="admin-note">
          {successMessage}
        </div>
      )}

      <form onSubmit={handleFormSubmit}>
        <div className="admin-body">
        <div className="admin-form">
          <div>
            <label className={labelClass}>Mã số sinh viên (MSSV)</label>
            <input
              type="text"
              className={inputClass}
              value={formDraft.studentId}
              onChange={(e) => setFormDraft({ ...formDraft, studentId: e.target.value })}
              placeholder="SV123456"
              disabled={pending}
            />
            {fieldIssueMap.studentId && (
              <p className="text-xs text-apc-red mt-1">{fieldIssueMap.studentId[0]}</p>
            )}
          </div>

          <div>
            <label className={labelClass}>Email tài khoản (đối chiếu & thông báo)</label>
            <input
              type="email"
              className={inputClass}
              value={formDraft.email}
              onChange={(e) => setFormDraft({ ...formDraft, email: e.target.value })}
              required
              disabled={pending}
            />
            {fieldIssueMap.email && (
              <p className="text-xs text-apc-red mt-1">{fieldIssueMap.email[0]}</p>
            )}
          </div>

          <div>
            <label className={labelClass}>Ban chuyên môn</label>
            <select
              className={inputClass}
              value={formDraft.departmentId}
              onChange={(e) => setFormDraft({ ...formDraft, departmentId: e.target.value })}
              disabled={pending}
            >
              <option value="">Chưa gán ban</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted mt-1">
              Chú ý: Đổi sang ban khác sẽ tự động thu hồi vai trò Quản lý ban cũ nếu có.
            </p>
          </div>

          <div>
            <label className={labelClass}>Trạng thái thành viên</label>
            <select
              className={inputClass}
              value={formDraft.memberStatus}
              onChange={(e) =>
                setFormDraft({
                  ...formDraft,
                  memberStatus: e.target.value as MemberStatus,
                })
              }
              disabled={pending || detail.organization.memberStatus === 'LEFT'}
            >
              {detail.organization.memberStatus === 'LEFT' ? (
                <option value="LEFT">Ngừng tham gia (Không thể đổi lại)</option>
              ) : (
                <>
                  <option value="ACTIVE">{MEMBER_STATUS_LABEL.ACTIVE}</option>
                  <option value="PAUSED">{MEMBER_STATUS_LABEL.PAUSED}</option>
                  <option value="LEFT">{MEMBER_STATUS_LABEL.LEFT}</option>
                </>
              )}
            </select>
            {detail.organization.memberStatus === 'LEFT' && (
              <p className="text-xs text-muted mt-1">
                Thành viên đã ngừng tham gia không thể kích hoạt lại.
              </p>
            )}
          </div>
        </div>

        <div>
          <label className={labelClass}>
            Lý do thay đổi <span className="text-apc-red">*</span>
          </label>
          <textarea
            className={inputClass}
            rows={3}
            placeholder="Nhập lý do thực hiện thao tác (bắt buộc để ghi audit log)..."
            value={formDraft.reason}
            onChange={(e) => setFormDraft({ ...formDraft, reason: e.target.value })}
            required
            disabled={pending}
          />
          {fieldIssueMap.reason && (
            <p className="text-xs text-apc-red mt-1">{fieldIssueMap.reason[0]}</p>
          )}
        </div>

        </div>
        <div className="admin-actions">
          <Button type="button" variant="outline" onClick={resetForm} disabled={pending}>
            Khôi phục
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? 'Đang lưu...' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>

      {/* Modal xác nhận mạnh khi chuyển sang Ngừng tham gia (QĐ-3, RP-09) */}
      <ConfirmDialog
        open={confirmLeftOpen}
        title="Xác nhận chuyển sang Ngừng tham gia"
        description={
          <div className="space-y-2 text-sm text-muted">
            <p className="font-semibold text-apc-red">
              Cảnh báo: Hành động này có tính chất vĩnh viễn và không thể hoàn tác!
            </p>
            <p>
              Khi thành viên chuyển sang <strong>Ngừng tham gia</strong>:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Tài khoản sẽ lập tức chuyển sang trạng thái <strong>Ngừng hoạt động</strong>.</li>
              <li>Toàn bộ phiên đăng nhập trên mọi thiết bị sẽ bị thu hồi ngay lập tức (đăng xuất).</li>
              <li>Mọi vai trò quản lý và đặc quyền của người này sẽ bị thu hồi vĩnh viễn.</li>
              <li>Hồ sơ lịch sử tham gia sự kiện vẫn được giữ lại.</li>
            </ul>
          </div>
        }
        confirmLabel="Xác nhận Ngừng tham gia"
        danger
        reason="required"
        onConfirm={async ({ reason }) => {
          await executeSave({
            studentId: formDraft.studentId.trim() || null,
            email: formDraft.email.trim() || undefined,
            departmentId: formDraft.departmentId || null,
            memberStatus: 'LEFT',
            reason,
          })
          setConfirmLeftOpen(false)
        }}
        onClose={() => setConfirmLeftOpen(false)}
      />
    </AdminPanel>
  )
}

export function AdminMemberDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const [editing, setEditing] = useState(false)
  const memberApi = useApi<MemberDetail>(id ? `/admin/members/${id}` : null)
  const departmentsApi = useApi<{ id: string; name: string }[]>(isBoard ? '/admin/accounts/departments' : null)
  const detail = memberApi.data

  return (
    <main>
      <AsyncState loading={memberApi.loading} error={memberApi.error} empty={!detail} emptyText="Không tìm thấy thông tin thành viên." onRetry={memberApi.reload}>
        {detail && <div className="grid items-start gap-2 lg:grid-cols-[320px_minmax(0,1fr)]">
          <AdminPanel>
            <div className="admin-body">
              <div className="flex items-center gap-3 mb-3">
                {detail.profile.avatarUrl ? <img src={detail.profile.avatarUrl} alt={detail.profile.fullName} className="h-14 w-14 rounded-md object-cover" /> : <div aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-soft font-bold">{detail.profile.fullName.charAt(0).toUpperCase()}</div>}
                <h1 className="admin-title">{detail.profile.fullName}</h1>
              </div>
              <dl className="mb-2 grid gap-2 [&>div]:flex [&>div]:justify-between [&>div]:gap-2 [&_dt]:text-muted [&_dd]:text-right">
                <div><dt>Trạng thái</dt><dd><span className={`admin-badge ${detail.organization.memberStatus === 'ACTIVE' ? 'admin-badge-blue' : detail.organization.memberStatus === 'PAUSED' ? 'admin-badge-gold' : ''}`}>{MEMBER_STATUS_LABEL[detail.organization.memberStatus]}</span></dd></div>
                <div><dt>Ban</dt><dd>{detail.organization.department?.name || 'Chưa vào ban'}</dd></div>
              </dl>
                <dl className="grid gap-2 [&>div]:grid [&>div]:grid-cols-[110px_minmax(0,1fr)] [&>div]:gap-2 [&_dt]:text-muted [&_dd]:break-words [&_dd]:text-right">
                  <div>
                    <dt className="text-muted">Họ và tên</dt>
                    <dd className="text-ink">{detail.profile.fullName}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Mã số sinh viên (MSSV)</dt>
                    <dd className="text-ink">{detail.profile.studentId || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Email tài khoản (nhận thông báo hệ thống)</dt>
                    <dd className="text-ink">{detail.profile.email}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Email liên hệ (thành viên tự cập nhật)</dt>
                    <dd className="text-ink">{detail.profile.contactEmail || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Khoa / Ngành</dt>
                    <dd className="text-ink">
                      {[detail.profile.faculty, detail.profile.major].filter(Boolean).join(' - ') || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Niên khóa</dt>
                    <dd className="text-ink">{detail.profile.cohort || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Số điện thoại</dt>
                    <dd className="text-ink">{detail.profile.phoneNumber || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Trạng thái tài khoản</dt>
                    <dd className="text-ink">
                      {ACCOUNT_STATUS_LABEL[detail.profile.accountStatus]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Ngày tạo hồ sơ</dt>
                    <dd className="text-ink">{formatDate(detail.profile.createdAt)}</dd>
                  </div>
                  {detail.profile.deactivatedAt && (
                    <div>
                      <dt className="text-muted">Ngày ngừng hoạt động</dt>
                      <dd className="text-ink">
                        {formatDateTime(detail.profile.deactivatedAt)}
                      </dd>
                    </div>
                  )}
                </dl>
                <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 mt-2">
                  <h3 className="text-sm text-muted">Kỹ năng</h3>
                  <p className="text-right break-words">
                    {Array.isArray(detail.profile.skills)
                      ? detail.profile.skills.join(', ')
                      : typeof detail.profile.skills === 'string'
                        ? detail.profile.skills
                        : 'Chưa cập nhật'}
                  </p>
                </div>

                <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 mt-2">
                  <h3 className="text-sm text-muted">Lĩnh vực quan tâm</h3>
                  <p className="text-right break-words">
                    {Array.isArray(detail.profile.interestAreas)
                      ? detail.profile.interestAreas.join(', ')
                      : typeof detail.profile.interestAreas === 'string'
                        ? detail.profile.interestAreas
                        : 'Chưa cập nhật'}
                  </p>
                </div>

            </div>
            {isBoard && <div className="admin-actions">
              <Link className={buttonClass('outline')} to={`/admin/accounts/${detail.profile.id}`}>Tài khoản</Link>
              <Button onClick={() => setEditing(true)}>Sửa</Button>
            </div>}
          </AdminPanel>
          <div className="min-w-0">
            <AdminPanel>
              <h2 className="admin-h2">Vai trò</h2>
              {detail.organization.roles.length === 0 ? <p className="admin-body text-muted">Chỉ có vai trò Thành viên.</p> : <>
                  <div className="admin-scroll">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Vai trò</th>
                          <th>Ban</th>
                          <th>Trạng thái</th>
                          <th>Ngày bắt đầu</th>
                          <th>Ngày hết hạn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.organization.roles.map((r) => (
                          <tr key={r.id}>
                            <td>{ROLE_LABEL[r.role]}</td>
                            <td>{r.department?.name || '—'}</td>
                            <td>
                              <span className="admin-badge">
                                {ROLE_STATUS_LABEL[r.status as RoleStatus] ?? r.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap">{formatDate(r.startsAt)}
                            </td>
                            <td className="whitespace-nowrap">{r.expiresAt ? formatDate(r.expiresAt) : 'Vô thời hạn'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
              </>}
            </AdminPanel>
            <AdminPanel>
              <h2 className="admin-h2">Sự kiện và điểm danh</h2>
                {detail.activity.eventRegistrations.length === 0 ? (
                  <p className="text-sm text-muted">Thành viên chưa đăng ký tham gia sự kiện nào.</p>
                ) : (
                  <div className="admin-scroll">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Sự kiện</th>
                          <th>Thời gian</th>
                          <th>Địa điểm</th>
                          <th>Đăng ký</th>
                          <th>Điểm danh</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.activity.eventRegistrations.map((reg) => (
                          <tr key={reg.id}>
                            <td>
                              {reg.event.title}
                            </td>
                            <td className="whitespace-nowrap">{formatDateTime(reg.event.startAt)}
                            </td>
                            <td>
                              {reg.event.location || 'Online'}
                            </td>
                            <td>
                              <span className="admin-badge">
                                {reg.status === 'REGISTERED' ? 'Đã đăng ký' : reg.status === 'CANCELLED' ? 'Đã hủy' : reg.status}
                              </span>
                            </td>
                            <td>
                              <span
                                className={`admin-badge ${
                                  reg.attendanceStatus === 'PRESENT'
                                    ? 'admin-badge-blue'
                                    : reg.attendanceStatus === 'EXCUSED'
                                      ? 'admin-badge-blue'
                                      : reg.attendanceStatus === 'ABSENT'
                                        ? 'admin-badge-red'
                                        : 'admin-badge'
                                }`}
                              >
                                {ATTENDANCE_STATUS_LABEL[reg.attendanceStatus]}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </AdminPanel>
          </div>
          {isBoard && editing && <AdminModal title="Sửa th?nh vi?n" onClose={() => setEditing(false)}>
            <MemberEditForm key={detail.profile.id} detail={detail} departments={departmentsApi.data ?? []} onReload={memberApi.reload} />
          </AdminModal>}
        </div>}
      </AsyncState>
    </main>
  )
}
