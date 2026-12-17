import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError } from '../../../lib/api'
import { formatDate } from '../../../lib/format'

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

export function ProfilePage() {
  const { data: fetchedProfile, loading, error, reload } = useApi<ProfileData>('/portal/me/profile')
  const [overrideProfile, setOverrideProfile] = useState<ProfileData | null>(null)
  const profile = overrideProfile ?? fetchedProfile
  // Lưu xong form dựng lại theo `updatedAt`, nên lời báo phải giữ ở ngoài form.
  const [saved, setSaved] = useState(false)

  const handleReload = () => {
    setSaved(false)
    setOverrideProfile(null)
    reload()
  }

  return (
    <main>
      <h1 className="sr-only">Hồ sơ của tôi</h1>
      <AsyncState loading={loading} error={error} empty={!profile} onRetry={handleReload}>
        {profile && (
          <ProfileEditor
            key={profile.updatedAt}
            profile={profile}
            saved={saved}
            onEditAgain={() => setSaved(false)}
            onProfileUpdated={(updated) => {
              setOverrideProfile(updated)
              setSaved(true)
            }}
            onReloadRequired={handleReload}
          />
        )}
      </AsyncState>
    </main>
  )
}

function ProfileEditor({
  profile,
  saved,
  onEditAgain,
  onProfileUpdated,
  onReloadRequired,
}: {
  profile: ProfileData
  /** vừa lưu xong: hiện lời báo cho tới lần sửa kế tiếp */
  saved: boolean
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

  const statusInfo = MEMBER_STATUS_LABELS[profile.memberStatus] ?? {
    label: profile.memberStatus,
    className: '',
  }

  const readOnlyRows: [string, string][] = [
    ['Ban', profile.department?.name ?? '—'],
    ['MSSV', profile.studentId ?? '—'],
    ['Email tài khoản', profile.email],
    ['Khoa / Ngành', [profile.faculty, profile.major].filter(Boolean).join(' • ') || '—'],
    ['Niên khóa', profile.cohort ?? '—'],
    ['Cập nhật lần cuối', formatDate(profile.updatedAt)],
  ]

  return (
    <div className="grid items-start gap-2 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Cột trái: định danh, chỉ đọc */}
      <div className="min-w-0">
        <AdminPanel>
          <div className="admin-body">
            <div className="mb-3 flex items-center gap-3">
              {avatarPreviewUrl ? (
                <img
                  src={avatarPreviewUrl}
                  alt={profile.fullName}
                  className="h-16 w-16 shrink-0 rounded-md bg-soft object-cover"
                  onError={(e) => {
                    ;(e.target as HTMLImageElement).src =
                      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23081F3D"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>'
                  }}
                />
              ) : (
                <div aria-hidden className="grid h-16 w-16 shrink-0 place-items-center rounded-md bg-soft text-xl font-bold">
                  {profile.fullName.slice(0, 1)}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="admin-title">{profile.fullName}</h2>
                <p className="break-all text-muted">@{profile.username}</p>
              </div>
            </div>

            {profile.avatarProcessing && (
              <p className="admin-note">Ảnh đại diện đang được quét an toàn mã độc và sẽ cập nhật tự động sau khi hoàn tất.</p>
            )}

            <dl className="grid gap-2">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Trạng thái</dt>
                <dd>
                  <span className={`admin-badge ${statusInfo.className}`}>{statusInfo.label}</span>
                </dd>
              </div>
              {readOnlyRows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted">{label}</dt>
                  <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p className="border-t border-[var(--line)] px-3 py-2 text-[14px] text-muted">
            Thông tin trên có chỗ sai?{' '}
            <Link to="/portal/data-requests/new" className="font-bold text-apc-blue hover:underline">
              Gửi yêu cầu chỉnh sửa
            </Link>
          </p>
        </AdminPanel>
      </div>

      {/* Cột phải: các trường tự sửa */}
      <form onSubmit={handleSubmit} className="min-w-0">
        <AdminPanel>
          <h2 className="admin-h2">Thông tin tự cập nhật</h2>
          <div className="admin-body">
            {saved && (
              <p role="status" className="admin-note">
                Cập nhật hồ sơ thành công!
              </p>
            )}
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
          <div className="admin-actions">
            <Button type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </Button>
          </div>
        </AdminPanel>
      </form>
    </div>
  )
}
