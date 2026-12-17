import { type FormEvent, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { ROLE_STATUS_LABEL, type RoleStatus } from '../../accounts/accountTypes'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { RecordBar, RecordFrame, RecordRow, RecordSection, RecordTimeline } from '../../../../components/Record'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { api, ApiError, type Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { type ConsentPurpose, PURPOSE_LABEL } from '../../../../lib/dataRequests'
import { formatDate, formatDateTime, formatTime } from '../../../../lib/format'
import { fieldErrors } from '../../../../lib/formErrors'
import { actorLabel, type AuditLogItem, RESULT_LABEL, vnDay, vnDayRange } from '../../audit-logs/types'
import {
  ACCOUNT_STATUS_LABEL,
  type AccountStatus,
  ATTENDANCE_STATUS_LABEL,
  type AttendanceStatus,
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

  const { profile } = detail
  const left = detail.organization.memberStatus === 'LEFT'
  const fieldError = (name: string) => fieldIssueMap[name] && <p className="mt-1 text-[13px] text-apc-red">{fieldIssueMap[name][0]}</p>
  const readOnly: [string, string | null][] = [
    ['Họ tên', profile.fullName],
    ['Số điện thoại', profile.phoneNumber],
    ['Email liên hệ', profile.contactEmail],
    ['Khoa', profile.faculty],
    ['Ngành', profile.major],
    ['Niên khóa', profile.cohort],
  ]

  return (
    <form onSubmit={handleFormSubmit}>
      <h1 className="sr-only">Sửa thành viên</h1>
      <div className="grid items-start gap-3 p-3 lg:grid-cols-[280px_minmax(0,1fr)]">
        <section className="admin-panel">
          <h2 className="admin-h2">Ảnh đại diện</h2>
          <div className="admin-body flex flex-col items-center gap-2 text-center">
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt="" className="h-28 w-28 rounded-full object-cover" />
            ) : (
              <span aria-hidden className="grid h-28 w-28 place-items-center rounded-full bg-apc-blue-pale text-[40px] font-bold text-apc-blue-deep">
                {profile.fullName.trim().split(' ').at(-1)?.charAt(0).toUpperCase()}
              </span>
            )}
            <p className="font-bold [overflow-wrap:anywhere]">{profile.fullName}</p>
            <p className="text-[13px] text-muted">Ảnh và các thông tin cá nhân do thành viên tự cập nhật, hoặc gửi yêu cầu chỉnh sửa dữ liệu.</p>
          </div>
        </section>

        <div className="grid min-w-0 gap-3">
          {errorMessage && <div role="alert" className="admin-note admin-note-red">{errorMessage}</div>}
          {successMessage && <div role="status" className="admin-note">{successMessage}</div>}

          <section className="admin-panel">
            <h2 className="admin-h2">Thông tin tài khoản</h2>
            <div className="admin-body admin-form">
              <div>
                <label htmlFor="member-studentId" className={labelClass}>Mã số sinh viên (MSSV)</label>
                <input
                  id="member-studentId"
                  type="text"
                  className={inputClass}
                  value={formDraft.studentId}
                  onChange={(e) => setFormDraft({ ...formDraft, studentId: e.target.value })}
                  placeholder="SV123456"
                  disabled={pending}
                />
                {fieldError('studentId')}
              </div>
              <div>
                <label htmlFor="member-email" className={labelClass}>Email tài khoản</label>
                <input
                  id="member-email"
                  type="email"
                  className={inputClass}
                  value={formDraft.email}
                  onChange={(e) => setFormDraft({ ...formDraft, email: e.target.value })}
                  required
                  disabled={pending}
                />
                {fieldError('email')}
              </div>
              <div>
                <label htmlFor="member-department" className={labelClass}>Ban chuyên môn</label>
                <select
                  id="member-department"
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
                <p className="mt-1 text-[13px] text-muted">Đổi sang ban khác sẽ tự thu hồi vai trò Quản lý ban cũ nếu có.</p>
              </div>
              <fieldset disabled={pending || left}>
                <legend className={labelClass}>Trạng thái thành viên</legend>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                  {left ? (
                    <span>{MEMBER_STATUS_LABEL.LEFT}</span>
                  ) : (
                    (['ACTIVE', 'PAUSED'] as const).map((status) => (
                      <label key={status} className="flex items-center gap-2">
                        <input type="radio" name="memberStatus" checked={formDraft.memberStatus === status} onChange={() => setFormDraft({ ...formDraft, memberStatus: status })} />
                        {MEMBER_STATUS_LABEL[status]}
                      </label>
                    ))
                  )}
                </div>
                <p className="mt-1 text-[13px] text-muted">{left ? 'Thành viên đã ngừng tham gia không thể kích hoạt lại.' : 'Ngừng tham gia là bước không đảo ngược, dùng nút Ngừng tham gia ở góc dưới.'}</p>
              </fieldset>
            </div>
          </section>

          <section className="admin-panel">
            <h2 className="admin-h2">Thông tin cá nhân</h2>
            <dl className="admin-body admin-fields">
              {readOnly.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || <i className="text-[14px] text-muted">Chưa có thông tin</i>}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="admin-panel">
            <h2 className="admin-h2">Lý do thay đổi</h2>
            <div className="admin-body">
              <label htmlFor="member-reason" className="sr-only">Lý do thay đổi</label>
              <textarea
                id="member-reason"
                className={inputClass}
                rows={2}
                maxLength={500}
                placeholder="Bắt buộc, được ghi vào nhật ký thao tác"
                value={formDraft.reason}
                onChange={(e) => setFormDraft({ ...formDraft, reason: e.target.value })}
                required
                disabled={pending}
              />
              {fieldError('reason')}
            </div>
          </section>
        </div>
      </div>

      <div className="admin-actions !justify-between">
        <Button type="button" variant="outline" className="!text-apc-red" onClick={() => setConfirmLeftOpen(true)} disabled={pending || left}>
          Ngừng tham gia
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={resetForm} disabled={pending}>
            Khôi phục
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? 'Đang lưu...' : 'Lưu thành viên'}
          </Button>
        </div>
      </div>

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
    </form>
  )
}

const DAY_MS = 86_400_000
const MEMBER_STATUS_BADGE: Record<MemberStatus, string> = { ACTIVE: 'admin-badge-blue', PAUSED: 'admin-badge-gold', LEFT: '' }
const ACCOUNT_STATUS_BADGE: Record<AccountStatus, string> = { ACTIVE: 'admin-badge-blue', PENDING_ACTIVATION: 'admin-badge-gold', LOCKED: 'admin-badge-red', INACTIVE: '' }
const ATTENDANCE_BADGE: Record<AttendanceStatus, string> = { PRESENT: 'admin-badge-blue', EXCUSED: 'admin-badge-blue', ABSENT: 'admin-badge-red', NOT_MARKED: '' }
const PURPOSES = ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] as const

type Consents = { targets: { project: { id: string; title: string } | null; consents: { purpose: ConsentPurpose; effective: boolean }[] }[] }

/** Kỹ năng, lĩnh vực quan tâm lưu dạng danh sách hoặc một chuỗi. */
const toList = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : typeof value === 'string' && value ? [value] : [])

function Tags({ items }: { items: string[] }) {
  if (items.length === 0) return null
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {items.map((item) => (
        <span key={item} className="admin-badge admin-badge-blue">
          {item}
        </span>
      ))}
    </span>
  )
}

function ConsentBadge({ effective }: { effective: boolean }) {
  return <span className={`admin-badge ${effective ? 'admin-badge-blue' : ''}`}>{effective ? 'Đang công khai' : 'Không công khai'}</span>
}

/** Việc quản trị nên xử lý, suy ra từ chính hồ sơ. */
function todoItems({ profile, organization }: MemberDetail, now: number): string[] {
  return [
    ...(profile.accountStatus === 'PENDING_ACTIVATION' ? ['Chưa kích hoạt tài khoản'] : []),
    ...(profile.accountStatus === 'LOCKED' ? ['Tài khoản đang bị khóa'] : []),
    ...(organization.memberStatus !== 'LEFT' && !organization.department ? ['Chưa xếp vào ban'] : []),
    ...(profile.studentId ? [] : ['Chưa có MSSV']),
    ...organization.roles
      .filter((role) => role.status === 'ACTIVE' && role.expiresAt && Date.parse(role.expiresAt) - now < 30 * DAY_MS)
      .map((role) => `Vai trò ${ROLE_LABEL[role.role]} hết hạn ngày ${formatDate(role.expiresAt!)}`),
  ]
}

/** Tab Nhật ký: 30 ngày gần nhất của đúng người này; xa hơn thì tra ở trang Nhật ký. */
function MemberLogs({ id }: { id: string }) {
  const [range] = useState(() => vnDayRange(vnDay(-29), vnDay(0)))
  const logs = useApi<Page<AuditLogItem>>(`/admin/audit-logs?${new URLSearchParams({ ...range, targetId: id, pageSize: '50' })}`)
  const days = [...new Set(logs.data?.items.map((log) => formatDate(log.createdAt)))].map((day) => ({
    day,
    items: (logs.data?.items ?? [])
      .filter((log) => formatDate(log.createdAt) === day)
      .map((log) => ({
        id: log.id,
        time: formatTime(log.createdAt),
        by: actorLabel(log),
        icon: log.result === 'SUCCESS' ? 'history' : 'error',
        node: (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link className="min-w-0 font-bold text-apc-blue hover:underline [overflow-wrap:anywhere]" to={`/admin/audit-logs/${log.id}`}>
              {log.action}
            </Link>
            <span className={`admin-badge ${log.result === 'SUCCESS' ? 'admin-badge-blue' : 'admin-badge-red'}`}>{RESULT_LABEL[log.result]}</span>
          </div>
        ),
      })),
  }))
  return (
    <RecordSection icon="history" title="Nhật ký 30 ngày gần nhất" action={<Link to="/admin/audit-logs">Mở trang Nhật ký</Link>}>
      <AsyncState loading={logs.loading} error={logs.error} empty={!logs.data?.items.length} emptyText="Chưa có thay đổi nào." onRetry={logs.reload}>
        <RecordTimeline days={days} />
      </AsyncState>
    </RecordSection>
  )
}

function MemberRecord({ detail, onReload }: { detail: MemberDetail; onReload: () => void }) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const [searchParams] = useSearchParams()
  const [editing, setEditing] = useState(false)
  const [now] = useState(() => Date.now())
  const consentsApi = useApi<Consents>(`/admin/members/${detail.profile.id}/consents`)
  const departmentsApi = useApi<{ id: string; name: string }[]>(isBoard ? '/admin/accounts/departments' : null)
  const { profile, organization } = detail
  const base = `/admin/members/${profile.id}`
  const registrations = detail.activity.eventRegistrations
  const registered = registrations.filter((item) => item.status === 'REGISTERED')
  const upcoming = registered.filter((item) => item.event.status === 'PUBLISHED' && Date.parse(item.event.endAt) > now).sort((a, b) => a.event.startAt.localeCompare(b.event.startAt))
  const latest = registered.filter((item) => Date.parse(item.event.startAt) <= now).sort((a, b) => b.event.startAt.localeCompare(a.event.startAt))[0]
  const attendance = (status: AttendanceStatus) => registered.filter((item) => item.attendanceStatus === status).length
  const activeRoles = organization.roles.filter((role) => role.status === 'ACTIVE')
  const todos = todoItems(detail, now)
  const generalConsents = consentsApi.data?.targets.find((target) => !target.project)?.consents

  const tabs = [
    { key: '', label: 'Thông tin' },
    { key: 'events', label: 'Sự kiện', count: registrations.length },
    { key: 'roles', label: 'Vai trò', count: organization.roles.length },
    { key: 'privacy', label: 'Quyền riêng tư' },
    ...(isBoard ? [{ key: 'logs', label: 'Nhật ký' }] : []),
  ]
  const wanted = searchParams.get('tab') ?? ''
  const tab = tabs.some((item) => item.key === wanted) ? wanted : ''

  return (
    <>
      <RecordBar
        tabs={tabs.map(({ key, ...item }) => ({ ...item, to: key ? `${base}?tab=${key}` : base, active: key === tab }))}
        actions={
          isBoard
            ? [
                { group: 'Hồ sơ', label: 'Sửa thông tin', icon: 'edit', onClick: () => setEditing(true) },
                { group: 'Tài khoản', label: 'Tài khoản đăng nhập', icon: 'manage_accounts', to: `${base}/account` },
                { group: 'Tài khoản', label: 'Vai trò và phạm vi', icon: 'key', to: `${base}/account/roles` },
              ]
            : []
        }
      />
      <RecordFrame
        strip={
          tab === '' ? undefined : (
            <>
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-apc-blue-pale text-[20px] font-bold text-apc-blue-deep">
                  {profile.fullName.trim().split(' ').at(-1)?.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-[17px] font-bold [overflow-wrap:anywhere]">
                  {profile.fullName} {profile.studentId && <span className="text-muted">#{profile.studentId}</span>}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-apc-blue">
                  {organization.department?.name ?? 'Chưa vào ban'}
                  <span className={`admin-badge ${MEMBER_STATUS_BADGE[organization.memberStatus]}`}>{MEMBER_STATUS_LABEL[organization.memberStatus]}</span>
                </p>
              </div>
              <dl className="ml-auto flex gap-6 text-center">
                {[
                  ['Đã đăng ký', registered.length, 'text-ink'],
                  ['Có mặt', attendance('PRESENT'), 'text-apc-blue'],
                  ['Vắng', attendance('ABSENT'), attendance('ABSENT') > 0 ? 'text-apc-red' : 'text-ink'],
                ].map(([label, value, color]) => (
                  <div key={label as string}>
                    <dt className="text-[13px] text-muted">{label}</dt>
                    <dd className={`text-[18px] font-bold ${color}`}>{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )
        }
        side={
          <>
            <div className="record-group">
              {isBoard && (
                <div className="flex justify-end gap-1">
                  <Link className="admin-icon bg-soft" to={`${base}/account`} aria-label="Tài khoản đăng nhập" title="Tài khoản đăng nhập">
                    <Icon name="manage_accounts" className="text-[20px]" />
                  </Link>
                  <button type="button" className="admin-icon bg-soft" aria-label="Sửa thông tin" title="Sửa thông tin" onClick={() => setEditing(true)}>
                    <Icon name="edit" className="text-[20px]" />
                  </button>
                </div>
              )}
              <div className="flex flex-col items-center gap-1 text-center">
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt="" className="h-20 w-20 rounded-full object-cover" />
                ) : (
                  <span aria-hidden className="grid h-20 w-20 place-items-center rounded-full bg-apc-blue-pale text-[30px] font-bold text-apc-blue-deep">
                    {profile.fullName.trim().split(' ').at(-1)?.charAt(0).toUpperCase()}
                  </span>
                )}
                <h1 className="mt-1 text-[17px] font-bold [overflow-wrap:anywhere]">
                  {profile.fullName} {profile.studentId && <span className="text-muted">#{profile.studentId}</span>}
                </h1>
                <p className="text-apc-blue">{organization.department?.name ?? 'Chưa vào ban'}</p>
              </div>
            </div>
            <dl className="record-group">
              <RecordRow label="Trạng thái">
                <span className={`admin-badge ${MEMBER_STATUS_BADGE[organization.memberStatus]}`}>{MEMBER_STATUS_LABEL[organization.memberStatus]}</span>
              </RecordRow>
              <RecordRow label="Tài khoản">
                <span className={`admin-badge ${ACCOUNT_STATUS_BADGE[profile.accountStatus]}`}>{ACCOUNT_STATUS_LABEL[profile.accountStatus]}</span>
              </RecordRow>
              <RecordRow label="Ngày tham gia">{formatDate(profile.createdAt)}</RecordRow>
              {profile.deactivatedAt && <RecordRow label="Ngừng hoạt động">{formatDateTime(profile.deactivatedAt)}</RecordRow>}
            </dl>
            <dl className="record-group">
              <RecordRow label="SĐT">{profile.phoneNumber}</RecordRow>
              <RecordRow label="Email tài khoản">{profile.email}</RecordRow>
              <RecordRow label="Email liên hệ">{profile.contactEmail}</RecordRow>
            </dl>
            <dl className="record-group">
              <RecordRow label="Khoa">{profile.faculty}</RecordRow>
              <RecordRow label="Ngành">{profile.major}</RecordRow>
              <RecordRow label="Niên khóa">{profile.cohort}</RecordRow>
            </dl>
            <dl className="record-group">
              <RecordRow label="Kỹ năng">{toList(profile.skills).length > 0 && <Tags items={toList(profile.skills)} />}</RecordRow>
              <RecordRow label="Quan tâm">{toList(profile.interestAreas).length > 0 && <Tags items={toList(profile.interestAreas)} />}</RecordRow>
            </dl>
          </>
        }
      >
        {tab === '' && (
          <>
            <RecordSection icon="event" title="Sự kiện và điểm danh">
              <dl>
                <RecordRow label="Sắp tham gia" empty="Chưa đăng ký sự kiện nào sắp tới">
                  {upcoming[0] && (
                    <>
                      {formatDateTime(upcoming[0].event.startAt)}
                      <Link className="block text-[15px] font-bold text-apc-blue hover:underline" to={`/admin/events/${upcoming[0].event.id}`}>
                        {upcoming[0].event.title}
                      </Link>
                    </>
                  )}
                </RecordRow>
                <RecordRow label="Số lần đăng ký" action={registrations.length > 0 && <Link to={`${base}?tab=events`}>Xem tất cả</Link>}>
                  <span className="admin-badge admin-badge-blue">{registered.length}</span>
                </RecordRow>
                <RecordRow label="Có mặt">
                  <b className="text-apc-blue">{attendance('PRESENT')}</b>
                </RecordRow>
                <RecordRow label="Vắng">
                  <b className={attendance('ABSENT') > 0 ? 'text-apc-red' : ''}>{attendance('ABSENT')}</b>
                  {attendance('EXCUSED') > 0 && <span className="text-muted"> · {attendance('EXCUSED')} có phép</span>}
                </RecordRow>
                <RecordRow label="Gần nhất" empty="Chưa tham gia sự kiện nào">
                  {latest && (
                    <>
                      {formatDate(latest.event.startAt)} · {ATTENDANCE_STATUS_LABEL[latest.attendanceStatus]}
                      <Link className="block text-[15px] font-bold text-apc-blue hover:underline" to={`/admin/events/${latest.event.id}`}>
                        {latest.event.title}
                      </Link>
                    </>
                  )}
                </RecordRow>
              </dl>
            </RecordSection>
            <RecordSection icon="key" title="Vai trò" action={isBoard && <Link to={`${base}/account/roles`}>Quản lý vai trò</Link>}>
              <dl>
                {activeRoles.length === 0 ? (
                  <RecordRow label="Đang giữ">Thành viên</RecordRow>
                ) : (
                  activeRoles.map((role, index) => (
                    <RecordRow
                      key={role.id}
                      label={index === 0 ? 'Đang giữ' : ''}
                      action={<span className="admin-badge">{role.expiresAt ? `Đến ${formatDate(role.expiresAt)}` : 'Vô thời hạn'}</span>}
                    >
                      {ROLE_LABEL[role.role]}
                      {role.department && <span className="text-muted"> · {role.department.name}</span>}
                    </RecordRow>
                  ))
                )}
              </dl>
            </RecordSection>
            <RecordSection icon="visibility" title="Đồng ý công khai" action={<Link to={`${base}?tab=privacy`}>Xem theo dự án</Link>}>
              <AsyncState loading={consentsApi.loading} error={consentsApi.error} empty={!generalConsents} onRetry={consentsApi.reload}>
                <dl>
                  {generalConsents?.map((consent) => (
                    <RecordRow key={consent.purpose} label={PURPOSE_LABEL[consent.purpose].title}>
                      <ConsentBadge effective={consent.effective} />
                    </RecordRow>
                  ))}
                </dl>
              </AsyncState>
            </RecordSection>
            <RecordSection icon="checklist" title="Việc cần làm">
              {todos.length === 0 ? (
                <p className="py-1 text-[14px] italic text-muted">Không có việc cần làm</p>
              ) : (
                <ul>
                  {todos.map((todo) => (
                    <li key={todo} className="flex items-center gap-1.5 py-1 text-apc-red">
                      <Icon name="error" className="text-[20px]" />
                      {todo}
                    </li>
                  ))}
                </ul>
              )}
            </RecordSection>
          </>
        )}

        {tab === 'events' && (
          <RecordSection icon="event" title={`Sự kiện (${registrations.length})`}>
            {registrations.length === 0 ? (
              <p className="py-1 text-[14px] italic text-muted">Chưa đăng ký sự kiện nào</p>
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
                    {registrations.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link to={`/admin/events/${item.event.id}`}>{item.event.title}</Link>
                        </td>
                        <td className="whitespace-nowrap">{formatDateTime(item.event.startAt)}</td>
                        <td>{item.event.location || 'Trực tuyến'}</td>
                        <td>
                          <span className="admin-badge">{item.status === 'REGISTERED' ? 'Đã đăng ký' : item.status === 'CANCELLED' ? 'Đã hủy' : item.status}</span>
                        </td>
                        <td>
                          <span className={`admin-badge ${ATTENDANCE_BADGE[item.attendanceStatus]}`}>{ATTENDANCE_STATUS_LABEL[item.attendanceStatus]}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </RecordSection>
        )}

        {tab === 'roles' && (
          <RecordSection icon="key" title={`Vai trò (${organization.roles.length})`} action={isBoard && <Link to={`${base}/account/roles`}>Quản lý vai trò</Link>}>
            {organization.roles.length === 0 ? (
              <p className="py-1 text-[14px] italic text-muted">Chỉ có vai trò Thành viên</p>
            ) : (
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
                    {organization.roles.map((role) => (
                      <tr key={role.id}>
                        <td>{ROLE_LABEL[role.role]}</td>
                        <td>{role.department?.name || '—'}</td>
                        <td>
                          <span className={`admin-badge ${role.status === 'ACTIVE' ? 'admin-badge-blue' : ''}`}>{ROLE_STATUS_LABEL[role.status as RoleStatus] ?? role.status}</span>
                        </td>
                        <td className="whitespace-nowrap">{formatDate(role.startsAt)}</td>
                        <td className="whitespace-nowrap">{role.expiresAt ? formatDate(role.expiresAt) : 'Vô thời hạn'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </RecordSection>
        )}

        {tab === 'privacy' && (
          <RecordSection icon="visibility" title="Đồng ý công khai" action={<span className="text-[14px] text-muted">Chỉ thành viên tự đổi được</span>}>
            <AsyncState loading={consentsApi.loading} error={consentsApi.error} empty={!consentsApi.data} onRetry={consentsApi.reload}>
              <div className="admin-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Áp dụng cho</th>
                      {PURPOSES.map((purpose) => (
                        <th key={purpose}>{PURPOSE_LABEL[purpose].title}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {consentsApi.data?.targets.map(({ project, consents }) => (
                      <tr key={project?.id ?? 'general'}>
                        <td>{project ? `Dự án ${project.title}` : 'Mọi nội dung công khai'}</td>
                        {PURPOSES.map((purpose) => (
                          <td key={purpose}>
                            <ConsentBadge effective={consents.some((consent) => consent.purpose === purpose && consent.effective)} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </AsyncState>
          </RecordSection>
        )}

        {tab === 'logs' && <MemberLogs id={profile.id} />}
      </RecordFrame>

      {editing && (
        <AdminModal title="Thông tin thành viên" onClose={() => setEditing(false)}>
          <MemberEditForm key={detail.profile.id} detail={detail} departments={departmentsApi.data ?? []} onReload={onReload} />
        </AdminModal>
      )}
    </>
  )
}

export function AdminMemberDetailPage() {
  const { id } = useParams<{ id: string }>()
  const member = useApi<MemberDetail>(id ? `/admin/members/${id}` : null)
  return (
    <main>
      <AsyncState loading={member.loading} error={member.error} empty={!member.data} emptyText="Không tìm thấy thông tin thành viên." onRetry={member.reload}>
        {member.data && <MemberRecord key={id} detail={member.data} onReload={member.reload} />}
      </AsyncState>
    </main>
  )
}
