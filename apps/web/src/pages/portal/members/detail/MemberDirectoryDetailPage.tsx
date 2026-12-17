import { useParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { NotFound } from '../../../NotFound'
import { DirectoryRoleBadges, DirectoryTagList, MemberAvatar } from '../MemberBadges'
import type { DirectoryMember } from '../types'

/** PAGE-MEM-10 — Hồ sơ danh bạ thành viên (T6, MEM-10): chỉ hiển thị thông tin cơ bản, không có MSSV/email/SĐT. */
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
            <Seo
              title={member.fullName}
              description="Hồ sơ danh bạ thành viên CLB APC."
              path={`/portal/members/${id}`}
              robots="noindex, nofollow"
            />

            <AdminPanel
              filters={
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                  <MemberAvatar fullName={member.fullName} avatarUrl={member.avatarUrl} size="lg" />
                  <h1 className="admin-title">{member.fullName}</h1>
                  <span className="admin-badge">{member.department?.name ?? 'Chưa phân ban'}</span>
                </div>
              }
            >
              <dl className="admin-body admin-fields">
                <div>
                  <dt>Vai trò</dt>
                  <dd>
                    <DirectoryRoleBadges roles={member.roles} showAll />
                  </dd>
                </div>
                <div>
                  <dt>Kỹ năng</dt>
                  <dd>
                    <DirectoryTagList items={member.skills} emptyText="Chưa cập nhật" />
                  </dd>
                </div>
                <div>
                  <dt>Lĩnh vực quan tâm</dt>
                  <dd>
                    <DirectoryTagList items={member.interestAreas} emptyText="Chưa cập nhật" />
                  </dd>
                </div>
              </dl>
            </AdminPanel>
          </article>
        )}
      </AsyncState>
    </main>
  )
}
