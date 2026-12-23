import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { type ProjectLog, ProjectLogBox } from '../../../components/ProjectLogBox'
import { PageTitle } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { milestonesText, type MyMilestone, type MyTeammate, roleText, teamText } from './myProject'

type MyProject = {
  id: string
  slug: string
  title: string
  status: 'DRAFT' | 'PUBLISHED'
  milestones: MyMilestone[]
  members: MyTeammate[]
  logs: ProjectLog[]
  me: { fullName: string; part: string | null; isMentor: boolean } | null
  canLog: boolean
}

/** Phần nội bộ của dự án, bản cho người đang làm: mốc, ai làm phần nào và nhật ký. */
export function MyProjectPage() {
  const { id } = useParams<{ id: string }>()
  const { data: project, loading, error, reload } = useApi<MyProject>(id ? `/portal/projects/${id}` : null)
  return (
    <main className="max-lg:max-w-[806px]">
      <Link data-back to="/portal/profile" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
        <Icon name="arrow_back" className="text-[20px]" />
        Hồ sơ của tôi
      </Link>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {project && (
          <>
            <PageTitle title={`Thông tin nội bộ ${project.title}`} />
            <h1 className="font-display text-[clamp(26px,4vw,31px)] font-extrabold leading-[1.1] [overflow-wrap:anywhere]">Thông tin nội bộ {project.title}</h1>
            {project.me && <p className="mt-1 text-muted lg:max-w-prose lg:[overflow-wrap:anywhere]">{roleText(project.me)}</p>}
            <div className="max-lg:contents lg:mt-6 lg:grid lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] lg:items-start lg:gap-8">
              <div className="max-lg:contents lg:rounded-2xl lg:bg-soft lg:p-6">
                <section className="max-lg:mt-4">
                  <h2 className="font-extrabold">Mốc</h2>
                  <p className="[overflow-wrap:anywhere]">{milestonesText(project.milestones)}</p>
                </section>
                <section className="mt-3 lg:mt-6">
                  <h2 className="font-extrabold">Ai làm phần nào</h2>
                  <p className="[overflow-wrap:anywhere]">{teamText(project.members)}</p>
                </section>
                {project.status === 'PUBLISHED' && (
                  <Link to={`/projects/${project.slug}`} className="mt-1 inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-4">
                    Xem trang dự án trên web
                  </Link>
                )}
              </div>
              <section aria-label="Nhật ký dự án" className="min-w-0 max-lg:mt-2">
                <h2 className="mb-3 font-display text-[24px] font-bold leading-tight max-lg:hidden">Nhật ký dự án</h2>
                <ProjectLogBox projectId={project.id} logs={project.logs} canLog={project.canLog} onDone={reload} variant="blue" />
              </section>
            </div>
          </>
        )}
      </AsyncState>
    </main>
  )
}
