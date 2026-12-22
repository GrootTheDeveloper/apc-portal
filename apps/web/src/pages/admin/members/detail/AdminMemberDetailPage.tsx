import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { ROLE_STATUS_LABEL, type RoleStatus } from '../../accounts/accountTypes'
import { AccountAction } from '../../accounts/shared'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { RecordBar, RecordFrame, RecordHead, RecordRow, RecordSection, RecordTimeline } from '../../../../components/Record'
import { PageTitle } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useToast } from '../../../../hooks/useToast'
import { api, type Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { type ConsentPurpose, PURPOSE_LABEL } from '../../../../lib/dataRequests'
import { formatDate, formatDateTime, formatTime } from '../../../../lib/format'
import { uploadedImage } from '../../../../lib/image'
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
import { MemberEditForm } from '../MemberEditForm'

const DAY_MS = 86_400_000
const MEMBER_STATUS_BADGE: Record<MemberStatus, string> = { ACTIVE: 'admin-badge-blue', PAUSED: 'admin-badge-gold', LEFT: '', ALUMNI: '' }
const ACCOUNT_STATUS_BADGE: Record<AccountStatus, string> = { ACTIVE: 'admin-badge-blue', PENDING_ACTIVATION: 'admin-badge-gold', LOCKED: 'admin-badge-red', INACTIVE: '' }
const ATTENDANCE_BADGE: Record<AttendanceStatus, string> = { PRESENT: 'admin-badge-blue', EXCUSED: 'admin-badge-blue', ABSENT: 'admin-badge-red', NOT_MARKED: '' }
const PURPOSES = ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] as const

/** Các bước đổi tình trạng, mở từ nút Thao tác. */
const STATUS_CHANGES = {
  PAUSED: {
    title: (name: string) => `Cho ${name} tạm nghỉ?`,
    effect: 'Bạn ấy vẫn đăng nhập được và vẫn ở trong ban. Những buổi trong lúc nghỉ không tính là vắng.',
    confirm: 'Cho tạm nghỉ',
    done: (name: string) => `Đã cho ${name} tạm nghỉ`,
  },
  ACTIVE: {
    title: (name: string) => `${name} đi lại rồi?`,
    effect: 'Từ buổi tới, bạn ấy được tính có mặt và vắng như mọi người.',
    confirm: 'Đi lại rồi',
    done: (name: string) => `${name} đã đi lại`,
  },
  LEFT: {
    title: (name: string) => `${name} rời CLB?`,
    effect: 'Việc này không lấy lại được. Bạn ấy bị đăng xuất khỏi mọi máy, không đăng nhập được nữa và thôi mọi vai đang giữ. Tên, ban và các buổi đã tới vẫn còn.',
    confirm: 'Cho rời CLB',
    done: (name: string) => `${name} đã rời CLB`,
  },
} as const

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
  const toast = useToast()
  const [dialog, setDialog] = useState<'edit' | 'password' | keyof typeof STATUS_CHANGES | null>(null)
  const change = dialog === 'PAUSED' || dialog === 'ACTIVE' || dialog === 'LEFT' ? { status: dialog, ...STATUS_CHANGES[dialog] } : null
  const [now] = useState(() => Date.now())
  const consentsApi = useApi<Consents>(`/admin/members/${detail.profile.id}/consents`)
  const departmentsApi = useApi<{ id: string; name: string }[]>(isBoard ? '/admin/accounts/departments' : null)
  const { profile, organization } = detail
  const base = `/admin/members/${profile.id}`
  // Không ai tự sửa hồ sơ, tình trạng của chính mình ở đây.
  const canManage = isBoard && user?.id !== profile.id
  const inClub = organization.memberStatus === 'ACTIVE' || organization.memberStatus === 'PAUSED'
  const registrations = detail.activity.eventRegistrations
  const registered = registrations.filter((item) => item.status === 'REGISTERED')
  const upcoming = registered.filter((item) => item.event.status === 'PUBLISHED' && Date.parse(item.event.endAt) > now).sort((a, b) => a.event.startAt.localeCompare(b.event.startAt))
  const latest = registered.filter((item) => Date.parse(item.event.startAt) <= now).sort((a, b) => b.event.startAt.localeCompare(a.event.startAt))[0]
  const attendance = (status: AttendanceStatus) => registered.filter((item) => item.attendanceStatus === status).length
  const activeRoles = organization.roles.filter((role) => role.status === 'ACTIVE')
  const roleLabel = ROLE_LABEL[(activeRoles.find((role) => role.role === 'BOARD') ?? activeRoles[0])?.role ?? 'MEMBER']
  const todos = todoItems(detail, now)
  const generalConsents = consentsApi.data?.targets.find((target) => !target.project)?.consents

  const tabs = [
    { key: '', label: 'Hồ sơ', icon: 'person' },
    { key: 'events', label: 'Sự kiện', icon: 'event', count: registrations.length },
    { key: 'roles', label: 'Vai trò', icon: 'key', count: organization.roles.length },
    { key: 'privacy', label: 'Quyền riêng tư', icon: 'shield_person' },
    ...(isBoard ? [{ key: 'logs', label: 'Nhật ký', icon: 'history' }] : []),
  ]
  const wanted = searchParams.get('tab') ?? ''
  const tab = tabs.some((item) => item.key === wanted) ? wanted : ''

  return (
    <>
      <PageTitle title={profile.fullName} />
      <RecordBar tabs={tabs.map(({ key, ...item }) => ({ ...item, to: key ? `${base}?tab=${key}` : base, active: key === tab }))} />
      <RecordHead
        boxed
        media={
          profile.avatarUrl ? (
            <img {...uploadedImage(profile.avatarUrl, '104px')} alt="" width={104} height={124} className="h-[124px] w-[104px] shrink-0 rounded-[14px] object-cover max-sm:h-[84px] max-sm:w-[72px]" />
          ) : (
            <PersonAvatar name={profile.fullName} size={84} />
          )
        }
        title={profile.fullName}
        sub={[organization.department?.name ?? 'Chưa vào ban', roleLabel, profile.cohort, profile.studentId && `MSSV ${profile.studentId}`].filter(Boolean).join(' · ')}
        badge={<span className={`admin-badge ${MEMBER_STATUS_BADGE[organization.memberStatus]}`}>{MEMBER_STATUS_LABEL[organization.memberStatus]}</span>}
        actions={
          isBoard
            ? [
                { group: 'Tài khoản', label: 'Tài khoản đăng nhập', icon: 'manage_accounts', to: `${base}/account` },
                ...(canManage && profile.accountStatus !== 'INACTIVE' ? [{ group: 'Tài khoản', label: 'Cấp lại mật khẩu', icon: 'key', onClick: () => setDialog('password') }] : []),
                { group: 'Tài khoản', label: 'Vai trò và phạm vi', icon: 'badge', to: `${base}/account/roles` },
                ...(canManage && organization.memberStatus === 'ACTIVE' ? [{ group: 'Nghỉ hay rời', label: 'Cho tạm nghỉ', icon: 'pause_circle', onClick: () => setDialog('PAUSED') }] : []),
                ...(canManage && organization.memberStatus === 'PAUSED' ? [{ group: 'Nghỉ hay rời', label: 'Đi lại rồi', icon: 'play_circle', onClick: () => setDialog('ACTIVE') }] : []),
                ...(canManage && inClub ? [{ group: 'Nghỉ hay rời', label: 'Rời CLB', icon: 'logout', danger: true, onClick: () => setDialog('LEFT') }] : []),
              ]
            : []
        }
      >
        {canManage && (
          <Button variant="outline" onClick={() => setDialog('edit')}>
            <Icon name="edit" className="text-[20px]" />
            Sửa hồ sơ
          </Button>
        )}
      </RecordHead>
      <RecordFrame
        strip={
          tab === '' ? undefined : (
            <dl className="flex gap-6">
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
          )
        }
        side={
          <>
            <dl className="record-group">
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
              <RecordRow label="Lớp">{profile.className}</RecordRow>
              <RecordRow label="Khóa">{profile.cohort}</RecordRow>
              <RecordRow label="Người kèm">{profile.mentor?.fullName}</RecordRow>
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

      {dialog === 'edit' && (
        <AdminModal narrow title={`Sửa hồ sơ ${profile.fullName}`} onClose={() => setDialog(null)}>
          <MemberEditForm
            detail={detail}
            departments={departmentsApi.data ?? []}
            onSaved={() => {
              setDialog(null)
              toast(`Đã lưu hồ sơ ${profile.fullName}`)
              onReload()
            }}
            onReload={() => {
              setDialog(null)
              onReload()
            }}
          />
        </AdminModal>
      )}
      <AccountAction
        target={dialog === 'password' ? { key: 'reset-password', account: { ...profile, department: organization.department } } : null}
        onClose={() => setDialog(null)}
        onChanged={onReload}
      />
      <ConfirmDialog
        open={!!change}
        danger={dialog === 'LEFT'}
        title={change?.title(profile.fullName) ?? ''}
        description={change?.effect}
        confirmLabel={change?.confirm ?? ''}
        onConfirm={async ({ reason }) => {
          await api(base, { method: 'PATCH', body: { memberStatus: change!.status, reason, updatedAt: profile.updatedAt } })
          toast(change!.done(profile.fullName))
          onReload()
        }}
        onClose={() => setDialog(null)}
        onReload={onReload}
      />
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
