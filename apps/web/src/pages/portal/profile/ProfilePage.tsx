import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import { type ConsentPurpose, PURPOSE_LABEL } from '../../../lib/dataRequests'
import { formatDate } from '../../../lib/format'
import { type ActivityItem, type ActivityResponse, ATTENDANCE_BADGES } from '../activity/activity'
import { PostList } from '../feed/PostList'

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
  coverUrl: string | null
  coverProcessing: boolean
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

const ROLE_NAME: Record<string, string> = {
  MEMBER: 'Thành viên',
  DEPARTMENT_MANAGER: 'Quản lý ban',
  BOARD: 'Ban Chủ nhiệm',
  TECH_ADMIN: 'Quản trị viên kỹ thuật',
}

const MARK_PIECES = ['red', 'gold', 'blue']
const TAB_LABELS = { posts: 'Bài viết', about: 'Giới thiệu', activity: 'Hoạt động', privacy: 'Quyền riêng tư' } as const
type TabKey = keyof typeof TAB_LABELS
const CONSENT_PURPOSES: ConsentPurpose[] = ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE']
type ConsentItem = { purpose: ConsentPurpose; active: boolean; effective: boolean }
type ConsentsData = { targets: { project: { id: string } | null; consents: ConsentItem[] }[] }

const blockClass = 'portal-card px-5 py-4'

function Tags({ items }: { items: string[] }) {
  if (items.length === 0) return <p className="text-[14px] italic text-[#4F6178]">Chưa cập nhật</p>
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className="whitespace-nowrap rounded-md bg-[#DCE9FA] px-2 py-px text-[13px] font-bold text-[#0B4A94]">
          {item}
        </li>
      ))}
    </ul>
  )
}

function InfoRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-[#4F6178]">{label}</dt>
      <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{value || <i className="text-[14px] text-[#4F6178]">Chưa có thông tin</i>}</dd>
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
        <p className="text-[14px] text-[#4F6178]">{item.event.location || (item.event.onlineUrl ? 'Trực tuyến' : 'Chưa cập nhật')}</p>
      </div>
      <span className={`admin-badge ${badge.className}`}>{badge.label}</span>
    </li>
  )
}

/** Ba công tắc công khai Tên / Ảnh / Thông tin hồ sơ (đồng ý chung); bật tắt là lưu ngay qua API đồng ý có sẵn. */
function PrivacyTab() {
  const consents = useApi<ConsentsData>('/portal/privacy/consents')
  const [saved, setSaved] = useState<ConsentsData | null>(null)
  const [busy, setBusy] = useState<ConsentPurpose | null>(null)
  const [failed, setFailed] = useState('')
  const data = saved ?? consents.data
  const general = data?.targets.find((target) => target.project === null)

  const toggle = async (purpose: ConsentPurpose, granted: boolean) => {
    setBusy(purpose)
    setFailed('')
    try {
      setSaved(await api<ConsentsData>('/portal/privacy/consents', { method: 'PUT', body: { purpose, granted } }))
    } catch (caught) {
      setFailed(caught instanceof ApiError ? caught.message : 'Không lưu được. Vui lòng thử lại.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className={`${blockClass} max-w-[680px]`}>
      <h2 className="portal-h2">Quyền riêng tư</h2>
      <p className="mt-1 text-[#4F6178]">Chọn thông tin nào của bạn được hiện trên trang công khai. Tắt là ẩn từ lần tải trang tiếp theo.</p>
      <AsyncState loading={consents.loading} error={consents.error} empty={!general} onRetry={consents.reload}>
        {failed && (
          <p role="alert" className="admin-note admin-note-red">
            {failed}
          </p>
        )}
        <ul className="mt-2 divide-y divide-[var(--line)]">
          {CONSENT_PURPOSES.map((purpose) => {
            const item = general?.consents.find((consent) => consent.purpose === purpose)
            const on = item?.active ?? false
            const text = PURPOSE_LABEL[purpose]
            return (
              <li key={purpose} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-bold text-apc-blue underline">{text.title}</p>
                  <p className="text-[14px] text-[#4F6178]">{text.text}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`Công khai ${text.title.toLowerCase()}`}
                  disabled={busy !== null}
                  onClick={() => toggle(purpose, !on)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-[#1568C9]' : 'bg-[#9FB0C6]'}`}
                >
                  <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
                </button>
              </li>
            )
          })}
        </ul>
      </AsyncState>
      <p className="mt-2 text-[14px]">
        <Link to="/portal/privacy" className="font-bold text-apc-blue underline">
          Xem trang quyền riêng tư đầy đủ (đồng ý theo từng dự án)
        </Link>
      </p>
    </section>
  )
}

export function ProfilePage() {
  const { data: fetchedProfile, loading, error, reload } = useApi<ProfileData>('/portal/me/profile')
  const activityApi = useApi<ActivityResponse>('/portal/me/activity?page=1&pageSize=100')
  const [searchParams] = useSearchParams()
  const [overrideProfile, setOverrideProfile] = useState<ProfileData | null>(null)
  const profile = overrideProfile ?? fetchedProfile
  const [editing, setEditing] = useState(searchParams.get('edit') === '1')
  // Lưu xong form đóng lại, nên lời báo giữ ở trang.
  const [saved, setSaved] = useState(false)
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverError, setCoverError] = useState('')
  const [now] = useState(() => Date.now())

  const handleReload = () => {
    setSaved(false)
    setOverrideProfile(null)
    reload()
  }

  /** Tải ảnh lên với mục đích COVER rồi gắn vào hồ sơ; coverFileId null là gỡ ảnh. */
  const changeCover = async (file: File | null) => {
    if (!profile) return
    setCoverBusy(true)
    setCoverError('')
    try {
      let coverFileId: string | null = null
      if (file) {
        const form = new FormData()
        form.append('purpose', 'COVER') // purpose đứng trước file (server đọc tuần tự)
        form.append('file', file)
        coverFileId = (await api<{ id: string }>('/portal/files', { body: form })).id
      }
      setOverrideProfile(await api<ProfileData>('/portal/me/profile', { method: 'PATCH', body: { coverFileId, updatedAt: profile.updatedAt } }))
    } catch (caught) {
      setCoverError(caught instanceof ApiError ? caught.message : 'Không đổi được ảnh bìa. Vui lòng thử lại.')
    } finally {
      setCoverBusy(false)
    }
  }

  const registered = (activityApi.data?.items ?? []).filter((item) => item.status === 'REGISTERED')
  const held = registered.filter((item) => Date.parse(item.event.endAt) < now)
  const present = registered.filter((item) => item.attendanceStatus === 'PRESENT').length
  const rate = held.length > 0 ? `${Math.round((present / held.length) * 100)}%` : '—'
  const since = profile?.roles.find((role) => role.isBaseRole)?.startsAt
  const activeRoles = (profile?.roles ?? []).filter((role) => !role.isBaseRole && role.status === 'ACTIVE')
  const canPost = activeRoles.some((role) => role.role === 'BOARD' || role.role === 'DEPARTMENT_MANAGER')
  const roleName = ROLE_NAME[(activeRoles.find((role) => role.role === 'BOARD') ?? activeRoles[0])?.role ?? 'MEMBER'] ?? 'Thành viên'

  const tabs = (Object.keys(TAB_LABELS) as TabKey[]).filter((key) => key !== 'posts' || canPost)
  const wanted = searchParams.get('tab')
  const tab = tabs.find((key) => key === wanted) ?? tabs[0]!

  const aboutBlock = profile && (
    <section className={blockClass}>
      <h2 className="portal-h2">Giới thiệu</h2>
      <dl className="mt-2 grid gap-2">
        <InfoRow label="Khoa" value={profile.faculty} />
        {tab === 'about' && <InfoRow label="Ngành" value={profile.major} />}
        <InfoRow label="Niên khóa" value={profile.cohort} />
        <InfoRow label="Liên hệ" value={profile.contactEmail} />
      </dl>
      {tab === 'posts' ? (
        profile.skills.length > 0 && (
          <div className="mt-3">
            <Tags items={profile.skills} />
          </div>
        )
      ) : (
        <>
          <h3 className="portal-h2 mt-4">Kỹ năng</h3>
          <div className="mt-1.5">
            <Tags items={profile.skills} />
          </div>
          <h3 className="portal-h2 mt-4">Quan tâm</h3>
          <div className="mt-1.5">
            <Tags items={profile.interestAreas} />
          </div>
          <p className="mt-3 border-t border-[var(--line)] pt-2 text-[14px] text-[#4F6178]">
            Thông tin trên có chỗ sai?{' '}
            <Link to="/portal/data-requests/new" className="font-bold text-apc-blue underline">
              Gửi yêu cầu chỉnh sửa
            </Link>
          </p>
        </>
      )}
    </section>
  )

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
            <section className="portal-card overflow-hidden">
              <div className="relative h-[200px] w-full bg-[#DCE9FA]">
                {profile.coverUrl && <img src={profile.coverUrl} alt="" className="h-full w-full object-cover" />}
                <div className={profile.coverUrl ? 'absolute right-3 top-3 flex gap-2' : 'absolute inset-0 grid place-items-center'}>
                  <label className={`cursor-pointer font-bold ${profile.coverUrl ? 'rounded-md bg-white/90 px-3 py-1.5 text-[14px] text-ink' : 'text-[#0B4A94]'} ${coverBusy ? 'pointer-events-none opacity-60' : ''}`}>
                    {profile.coverUrl ? 'Đổi ảnh bìa' : 'Thêm ảnh bìa'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="sr-only"
                      disabled={coverBusy}
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null
                        event.target.value = ''
                        if (file) void changeCover(file)
                      }}
                    />
                  </label>
                  {profile.coverUrl && (
                    <button type="button" disabled={coverBusy} onClick={() => changeCover(null)} className="rounded-md bg-white/90 px-3 py-1.5 text-[14px] font-bold text-ink disabled:opacity-60">
                      Gỡ ảnh
                    </button>
                  )}
                </div>
              </div>
              {(coverError || profile.coverProcessing || profile.avatarProcessing) && (
                <p role={coverError ? 'alert' : 'status'} className={`admin-note mx-7 mt-2 ${coverError ? 'admin-note-red' : ''}`}>
                  {coverError || 'Ảnh mới đang được quét an toàn và sẽ cập nhật tự động sau khi hoàn tất.'}
                </p>
              )}
              <div className="relative flex flex-wrap items-end gap-5 px-7 pb-[18px]">
                <PersonAvatar name={profile.fullName} src={profile.avatarUrl} size={120} className="-mt-11 border-4 border-white" />
                <div className="min-w-0 flex-[1_1_320px] pb-1">
                  <h2 className="flex items-center gap-2.5 font-display text-[30px] font-bold leading-[1.15] [overflow-wrap:anywhere]">
                    {profile.fullName}
                    <span aria-hidden className="mark-stack w-[22px] shrink-0">
                      {MARK_PIECES.map((color) => (
                        <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
                      ))}
                    </span>
                  </h2>
                  <p className="mt-0.5 text-[#4F6178]">
                    {[
                      profile.department?.name ?? 'Chưa vào ban',
                      roleName,
                      since && `Thành viên từ ${formatDate(since).slice(3)}`,
                      profile.studentId && `#${profile.studentId}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="pb-1">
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
              </div>
              <nav aria-label="Hồ sơ" className="flex flex-wrap gap-1 border-t border-[var(--line)] px-5">
                {tabs.map((key) => (
                  <Link
                    key={key}
                    to={`?tab=${key}`}
                    aria-current={key === tab ? 'page' : undefined}
                    className={`inline-flex min-h-12 items-center px-3.5 font-bold ${key === tab ? 'font-extrabold text-apc-blue shadow-[inset_0_-3px_0_#1568C9]' : 'text-ink hover:text-apc-blue'}`}
                  >
                    {TAB_LABELS[key]}
                  </Link>
                ))}
              </nav>
            </section>

            {tab === 'posts' && (
              <div className="mt-4 flex flex-wrap items-start gap-4">
                <div className="grid min-w-0 flex-[1_1_320px] gap-4 lg:max-w-[380px]">
                  {aboutBlock}
                  <section className={blockClass}>
                    <h2 className="portal-h2">Tham gia</h2>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                      {[
                        ['Sự kiện', String(registered.length), 'text-apc-red'],
                        ['Có mặt', String(present), 'text-apc-gold-deep'],
                        ['Tham gia', rate, 'text-apc-blue'],
                      ].map(([label, value, color]) => (
                        <div key={label}>
                          <dd className={`font-display text-[28px] font-bold leading-[1.1] ${color}`}>{value}</dd>
                          <dt className="text-[13px] text-[#4F6178]">{label}</dt>
                        </div>
                      ))}
                    </dl>
                  </section>
                </div>
                <div className="min-w-0 max-w-[680px] flex-[999_1_480px]">
                  <PostList query={`authorId=${profile.id}`} emptyText="Bạn chưa đăng bài nào." />
                </div>
              </div>
            )}

            {tab === 'about' && <div className="mt-4 max-w-[680px]">{aboutBlock}</div>}

            {tab === 'activity' && (
              <section className={`${blockClass} mt-4`}>
                <AsyncState loading={activityApi.loading} error={activityApi.error} empty={(activityApi.data?.items.length ?? 0) === 0} emptyText="Bạn chưa đăng ký sự kiện nào." onRetry={activityApi.reload}>
                  <ul className="divide-y divide-[var(--line)]">
                    {activityApi.data?.items.map((item) => (
                      <ActivityRow key={item.id} item={item} />
                    ))}
                  </ul>
                </AsyncState>
              </section>
            )}

            {tab === 'privacy' && (
              <div className="mt-4">
                <PrivacyTab />
              </div>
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
