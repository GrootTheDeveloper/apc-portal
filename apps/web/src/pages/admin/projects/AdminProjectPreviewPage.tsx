import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { ProjectArticle } from '../../projects/detail/ProjectArticle'
import { type AdminProjectDetail, PROJECTS } from './projects'

/** Xem dự án như khách sẽ thấy, kể cả phần đang sửa chưa đưa lên web. */
export function AdminProjectPreviewPage() {
  const { id } = useParams<{ id: string }>()
  const { data: project, loading, error, reload } = useApi<AdminProjectDetail>(id ? `${PROJECTS}/${id}` : null)
  return (
    <main>
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
        {project && (
          <>
            <Seo title={`Xem trước: ${project.title}`} path={`${PROJECTS}/${project.id}/preview`} robots="noindex, nofollow" />
            <div className="admin-note admin-note-gold flex flex-wrap items-center justify-between gap-3">
              <p>Đây là bản xem trước, khách mở dự án sẽ thấy như dưới đây.</p>
              {project.canEdit && (
                <Link to={`${PROJECTS}/${project.id}`} className={buttonClass('outline')}>
                  Sửa dự án
                </Link>
              )}
            </div>
            <div className="-mx-4 lg:-mr-5">
              <ProjectArticle
                item={{
                  ...project,
                  memberCount: project.members.length,
                  // Như trang của khách: chỉ hiện người đồng ý.
                  members: project.members
                    .filter((member) => member.showsName)
                    .map((member) => ({
                      userId: member.userId,
                      name: member.fullName,
                      part: member.showsPart ? member.part : null,
                      departmentCode: member.departmentCode,
                      avatarUrl: member.showsPhoto ? member.avatarUrl : null,
                      shareCode: member.hasPage ? member.shareCode : null,
                    })),
                }}
              />
            </div>
          </>
        )}
      </AsyncState>
    </main>
  )
}
