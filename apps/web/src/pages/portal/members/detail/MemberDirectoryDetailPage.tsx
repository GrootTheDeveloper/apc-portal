import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { NotFound } from '../../../NotFound'
import { DirectoryRoleBadges, DirectoryTagList } from '../MemberBadges'
import type { DirectoryMember } from '../types'

/** PAGE-MEM-10 — hồ sơ danh bạ (T6, MEM-10), dạng trang cá nhân: ảnh lớn, tên, ban, vai trò, kỹ năng, quan tâm. Không có MSSV/email/SĐT. */
export function MemberDirectoryDetailPage() {
  const { id } = useParams<{ id: string }>()

  const { data: member, loading, error, reload } = useApi<DirectoryMember>(id ? `/portal/members/${id}` : null)

  if (!id || error?.status === 404) {
    return <NotFound compact home="/portal/members" />
  }

  return (
    <main>
      <AsyncState loading={loading} error={error} empty={!member} emptyText="Không tìm thấy thành viên." onRetry={reload}>
        {member && (
          <article>
            <Seo title={member.fullName} description="Hồ sơ danh bạ thành viên CLB APC." path={`/portal/members/${id}`} robots="noindex, nofollow" />
            <header className="grid justify-items-center gap-2 text-center">
              <PersonAvatar name={member.fullName} src={member.avatarUrl} size={96} />
              <h1 className="font-display text-[28px] font-bold leading-tight">{member.fullName}</h1>
              <p className="text-[#4F6178]">{member.department?.name ?? 'Chưa phân ban'}</p>
              <DirectoryRoleBadges roles={member.roles} showAll />
            </header>
            <section className="portal-card mt-4 p-4">
              <h2 className="portal-h2">Kỹ năng</h2>
              <div className="mt-2">
                <DirectoryTagList items={member.skills} emptyText="Chưa cập nhật" />
              </div>
            </section>
            <section className="portal-card mt-3 p-4">
              <h2 className="portal-h2">Lĩnh vực quan tâm</h2>
              <div className="mt-2">
                <DirectoryTagList items={member.interestAreas} emptyText="Chưa cập nhật" />
              </div>
            </section>
          </article>
        )}
      </AsyncState>
    </main>
  )
}
