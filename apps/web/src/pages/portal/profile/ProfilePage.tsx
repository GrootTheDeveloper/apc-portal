import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import { formatDate } from '../../../lib/format'
import { type ActivityItem, type ActivityResponse, ATTENDANCE_BADGES } from '../activity/activity'

type RoleItem = {
  id: string
  role: string
  department?: { id: string; name: string; code: string } | null
  status: string
  startsAt: string
  expiresAt: string | null
  isBaseRole: boolean
}

type ProfileData = {
  id: string
  username: string
  fullName: string
  email: string
  contactEmail: string | null
  avatarUrl: string | null
  avatarProcessing: boolean
  studentId: string | null
  faculty: string | null
  major: string | null
  cohort: string | null
  phoneNumber: string | null
  skills: string[]
  interestAreas: string[]
  departmentId: string | null
  department: { id: string; name: string; code: string } | null
  memberStatus: 'ACTIVE' | 'PAUSED' | 'LEFT'
  roles: RoleItem[]
  updatedAt: string
  editableFields: readonly string[]
}

const MEMBER_STATUS_LABELS: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: 'Đang hoạt động', className: 'admin-badge-blue' },
  PAUSED: { label: 'Tạm ngưng', className: 'admin-badge-gold' },
  LEFT: { label: 'Ngừng tham gia', className: '' },
}

const ROLE_NAME: Record<string, string> = {
  MEMBER: 'Thành viên',
  DEPARTMENT_MANAGER: 'Quản lý ban',
  BOARD: 'Ban Chủ nhiệm',
  TECH_ADMIN: 'Quản trị viên kỹ thuật',
}

const TABS = [
  { key: '', label: 'Giới thiệu' },
  { key: 'activity', label: 'Hoạt động' },
]

function Tags({ items, tone }: { items: string[]; tone: 'blue' | 'soft' }) {
  if (items.length === 0) return <p className="text-[14px] italic text-muted">Chưa cập nhật</p>
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className={`admin-badge ${tone === 'blue' ? 'admin-badge-blue' : ''}`}>
          {item}
        </li>
      ))}
    </ul>
  )
}

function InfoRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{value || <i className="text-[14px] text-muted">Chưa có thông tin</i>}</dd>
    </div>
  )
}

function ActivityRow({ item }: { item: ActivityItem }) {
  const badge = item.status === 'CANCELLED' ? { label: 'Đã hủy', className: '' } : ATTENDANCE_BADGES[item.attendanceStatus]!
  return (
    <li className="flex items-center gap-3.5 py-2.5">
      <div className="w-14 shrink-0 rounded-md bg-soft py-1 text-center text-apc-blue-deep">
        <p className="font-display text-[24px] font-bold leading-none">{formatDate(item.event.startAt).slice(0, 2)}</p>
        <p className="text-[12px] font-bold">Th{Number(formatDate(item.event.startAt).slice(3, 5))}</p>
      </div>
      <div className="min-w-0 flex-1">
        <Link to={`/portal/events/${item.event.id}`} className="font-bold text-apc-blue hover:underline">
          {item.event.title}
        </Link>
        <p className="text-[14px] text-muted">{item.event.location || (item.event.onlineUrl ? 'Trực tuyến' : 'Chưa cập nhật')}</p>
      </div>
      <span className={`admin-badge ${badge.className}`}>{badge.label}</span>
    </li>
  )
}

export function ProfilePage() {
  const { data: fetchedProfile, loading, error, reload } = useApi<ProfileData>('/portal/me/profile')
  const activityApi = useApi<ActivityResponse>('/portal/me/activity?page=1&pageSize=100')
  const [searchParams] = useSearchParams()
  const [overrideProfile, setOverrideProfile] = useState<ProfileData | null>(null)
  const profile = overrideProfile ?? fetchedProfile
  const [editing, setEditing] = useState(false)
  // Lưu xong form đóng lại, nên lời báo giữ ở trang.
  const [saved, setSaved] = useState(false)
  const [now] = useState(() => Date.now())

  const handleReload = () => {
    setSaved(false)
    setOverrideProfile(null)
    reload()
  }

  const wanted = searchParams.get('tab') ?? ''
  const tab = TABS.some((item) => item.key === wanted) ? wanted : ''
  const registered = (activityApi.data?.items ?? []).filter((item) => item.status === 'REGISTERED')
  const held = registered.filter((item) => Date.parse(item.event.endAt) < now)
  const present = registered.filter((item) => item.attendanceStatus === 'PRESENT').length
  const rate = held.length > 0 ? `${Math.round((present / held.length) * 100)}%` : '—'
  const since = profile?.roles.find((role) => role.isBaseRole)?.startsAt
  const statusInfo = MEMBER_STATUS_LABELS[profile?.memberStatus ?? 'ACTIVE'] ?? { label: '', className: '' }
  const roleChips = (profile?.roles ?? []).filter((role) => !role.isBaseRole && role.status === 'ACTIVE')

  return (
    <main>
      <h1 className="sr-only">Hồ sơ của tôi</h1>
      <AsyncState loading={loading} error={error} empty={!profile} onRetry={handleReload}>
        {profile && (
          <>
            {saved && (
              <p role="status" className="admin-note">
                Cập nhật hồ sơ thành công!
              </p>
            )}
            <section className="admin-panel">
              <div className="flex flex-wrap items-center gap-5 p-5">
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt="" className="h-28 w-28 rounded-full bg-soft object-cover" />
                ) : (
                  <span aria-hidden className="grid h-28 w-28 place-items-center rounded-full bg-apc-blue-pale font-display text-[46px] font-bold text-apc-blue-deep">
                    {profile.fullName.trim().split(' ').at(-1)?.charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1 basis-72">
                  <h2 className="font-display text-[30px] font-bold leading-tight [overflow-wrap:anywhere]">{profile.fullName}</h2>
                  <p className="text-muted">
                    {profile.department?.name ?? 'Chưa vào ban'}
                    {since && ` · Thành viên từ ${formatDate(since).slice(3)}`}
                    {profile.studentId && ` · #${profile.studentId}`}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    <li className={`admin-badge ${statusInfo.className}`}>{statusInfo.label}</li>
                    {roleChips.map((role) => (
                      <li key={role.id} className="admin-badge admin-badge-gold">
                        {ROLE_NAME[role.role] ?? role.role}
                        {role.expiresAt && ` · đến ${formatDate(role.expiresAt)}`}
                      </li>
                    ))}
                  </ul>
                  {profile.avatarProcessing && <p className="admin-note mt-2">Ảnh đại diện đang được quét an toàn mã độc và sẽ cập nhật tự động sau khi hoàn tất.</p>}
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSaved(false)
                    setEditing(true)
                  }}
                >
                  Chỉnh sửa hồ sơ
                </Button>
              </div>
              <nav aria-label="Hồ sơ của tôi" className="flex flex-wrap gap-1 border-t border-[var(--line)] px-3">
                {TABS.map((item) => (
                  <Link
                    key={item.key}
                    to={item.key ? `?tab=${item.key}` : '?'}
                    aria-current={item.key === tab ? 'page' : undefined}
                    className={`inline-flex min-h-12 items-center px-3.5 font-bold ${item.key === tab ? 'text-apc-blue shadow-[inset_0_-3px_0_var(--blue)]' : 'text-ink hover:text-apc-blue'}`}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </section>

            {tab === '' && (
              <div className="mt-2 flex flex-wrap items-start gap-2">
                <div className="grid min-w-0 flex-1 basis-72 gap-2 lg:max-w-[380px]">
                  <section className="admin-panel p-4">
                    <h3 className="text-[14px] font-extrabold uppercase text-muted">Giới thiệu</h3>
                    <dl className="mt-1">
                      <InfoRow label="Khoa" value={profile.faculty} />
                      <InfoRow label="Ngành" value={profile.major} />
                      <InfoRow label="Niên khóa" value={profile.cohort} />
                      <InfoRow label="Email liên hệ" value={profile.contactEmail} />
                    </dl>
                    <h3 className="mt-3 text-[14px] font-extrabold uppercase text-muted">Kỹ năng</h3>
                    <div className="mt-1.5">
                      <Tags items={profile.skills} tone="blue" />
                    </div>
                    <h3 className="mt-3 text-[14px] font-extrabold uppercase text-muted">Quan tâm</h3>
                    <div className="mt-1.5">
                      <Tags items={profile.interestAreas} tone="soft" />
                    </div>
                    <p className="mt-3 border-t border-[var(--line)] pt-2 text-[14px] text-muted">
                      Thông tin trên có chỗ sai?{' '}
                      <Link to="/portal/data-requests/new" className="font-bold text-apc-blue hover:underline">
                        Gửi yêu cầu chỉnh sửa
                      </Link>
                    </p>
                  </section>
                </div>
                <div className="grid min-w-0 flex-[999] basis-96 gap-2">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      ['Sự kiện', String(registered.length), 'text-apc-red'],
                      ['Có mặt', String(present), 'text-apc-gold-deep'],
                      ['Tham gia', rate, 'text-apc-blue'],
                    ].map(([label, value, color]) => (
                      <div key={label} className="admin-panel !mt-0 px-2 py-3">
                        <p className={`font-display text-[32px] font-bold leading-none ${color}`}>{value}</p>
                        <p className="text-[14px] text-muted">{label}</p>
                      </div>
                    ))}
                  </div>
                  <section className="admin-panel p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[14px] font-extrabold uppercase text-muted">Hoạt động gần đây</h3>
                      <Link to="?tab=activity" className="font-bold text-apc-blue hover:underline">
                        Xem tất cả
                      </Link>
                    </div>
                    <AsyncState loading={activityApi.loading} error={activityApi.error} empty={registered.length === 0} emptyText="Bạn chưa đăng ký sự kiện nào." onRetry={activityApi.reload}>
                      <ul className="divide-y divide-[var(--line)]">
                        {registered.slice(0, 5).map((item) => (
                          <ActivityRow key={item.id} item={item} />
                        ))}
                      </ul>
                    </AsyncState>
                  </section>
                </div>
              </div>
            )}

            {tab === 'activity' && (
              <section className="admin-panel mt-2 p-4">
                <AsyncState loading={activityApi.loading} error={activityApi.error} empty={(activityApi.data?.items.length ?? 0) === 0} emptyText="Bạn chưa đăng ký sự kiện nào." onRetry={activityApi.reload}>
                  <ul className="divide-y divide-[var(--line)]">
                    {activityApi.data?.items.map((item) => (
                      <ActivityRow key={item.id} item={item} />
                    ))}
                  </ul>
                </AsyncState>
              </section>
            )}

            {editing && (
              <AdminModal title="Chỉnh sửa hồ sơ" onClose={() => setEditing(false)}>
                <ProfileEditor
                  key={profile.updatedAt}
                  profile={profile}
                  onEditAgain={() => setSaved(false)}
                  onProfileUpdated={(updated) => {
                    setOverrideProfile(updated)
                    setSaved(true)
                    setEditing(false)
                  }}
                  onReloadRequired={handleReload}
                />
              </AdminModal>
            )}
          </>
        )}
      </AsyncState>
    </main>
  )
}

function ProfileEditor({
  profile,
  onEditAgain,
  onProfileUpdated,
  onReloadRequired,
}: {
  profile: ProfileData
  onEditAgain: () => void
  onProfileUpdated: (updated: ProfileData) => void
  onReloadRequired: () => void
}) {
  const [avatarFileId, setAvatarFileId] = useState<string | null | undefined>(undefined)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(profile.avatarUrl)
  const [contactEmail, setContactEmail] = useState(profile.contactEmail ?? '')
  const [skillsText, setSkillsText] = useState(profile.skills.join(', '))
  const [interestAreasText, setInterestAreasText] = useState(profile.interestAreas.join(', '))

  const [saving, setSaving] = useState(false)
  const [conflictError, setConflictError] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleAvatarUploaded = (fileId: string) => {
    setAvatarFileId(fileId)
    // Tạm thời hiển thị preview qua endpoint API file nội bộ
    setAvatarPreviewUrl(`/api/portal/files/${fileId}`)
    onEditAgain()
  }

  const handleRemoveAvatar = () => {
    setAvatarFileId(null)
    setAvatarPreviewUrl(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setConflictError(null)
    setErrorMessage(null)
    onEditAgain()

    const skills = skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const interestAreas = interestAreasText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    const payload: {
      avatarFileId?: string | null
      contactEmail: string | null
      skills: string[]
      interestAreas: string[]
      updatedAt: string
    } = {
      contactEmail: contactEmail.trim() || null,
      skills,
      interestAreas,
      updatedAt: profile.updatedAt, // STATE-09: Kiểm tra xung đột phiên bản
    }

    if (avatarFileId !== undefined) {
      payload.avatarFileId = avatarFileId
    }

    try {
      const updated = await api<ProfileData>('/portal/me/profile', {
        method: 'PATCH',
        body: payload,
      })
      onProfileUpdated(updated)
      setAvatarFileId(undefined)
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setConflictError(err.message)
        } else {
          setErrorMessage(err.message)
        }
      } else {
        setErrorMessage('Không thể lưu thông tin. Vui lòng thử lại.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
      <form onSubmit={handleSubmit}>
        <div className="admin-body">
          <div>
            {conflictError && (
              <div role="alert" className="admin-note admin-note-red flex flex-wrap items-center justify-between gap-2">
                <p>{conflictError}</p>
                <Button type="button" variant="outline" onClick={onReloadRequired}>
                  Tải lại dữ liệu mới nhất
                </Button>
              </div>
            )}
            {errorMessage && (
              <p role="alert" className="admin-note admin-note-red">
                {errorMessage}
              </p>
            )}

            <div className="admin-form">
              <div className="admin-wide">
                <p className={labelClass}>Ảnh đại diện</p>
                <div className="mt-1 flex flex-wrap items-center gap-3 [&_label]:px-4 [&_label]:py-3">
                  <FileUpload purpose="AVATAR" label="Tải ảnh mới" onUploaded={handleAvatarUploaded} />
                  {avatarPreviewUrl && (
                    <Button type="button" variant="outline" onClick={handleRemoveAvatar}>
                      Xóa ảnh hiện tại
                    </Button>
                  )}
                </div>
                <span className="mt-1 block text-[13px] text-muted">Ảnh được quét mã độc trước khi hiện trên hồ sơ.</span>
              </div>

              <div className="admin-wide">
                <label htmlFor="field-contactEmail" className={labelClass}>
                  Email liên hệ
                </label>
                <input
                  id="field-contactEmail"
                  type="email"
                  maxLength={254}
                  placeholder="name@example.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className={inputClass}
                />
                <span className="mt-1 block text-[13px] text-muted">Nhận thông tin liên lạc nội bộ từ ban chuyên môn.</span>
              </div>

              <div>
                <label htmlFor="field-skills" className={labelClass}>
                  Kỹ năng chuyên môn
                </label>
                <input
                  id="field-skills"
                  type="text"
                  placeholder="vd: React, TypeScript, Python, Figma"
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                  className={inputClass}
                />
                <span className="mt-1 block text-[13px] text-muted">
                  Phân cách bằng dấu phẩy. Tối đa 20 kỹ năng, mỗi kỹ năng tối đa 50 ký tự.
                </span>
              </div>

              <div>
                <label htmlFor="field-interestAreas" className={labelClass}>
                  Lĩnh vực quan tâm
                </label>
                <input
                  id="field-interestAreas"
                  type="text"
                  placeholder="vd: Web Development, Trí tuệ nhân tạo, Thiết kế UI/UX"
                  value={interestAreasText}
                  onChange={(e) => setInterestAreasText(e.target.value)}
                  className={inputClass}
                />
                <span className="mt-1 block text-[13px] text-muted">
                  Phân cách bằng dấu phẩy. Tối đa 20 lĩnh vực, mỗi lĩnh vực tối đa 50 ký tự.
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="admin-actions">
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>
  )
}
