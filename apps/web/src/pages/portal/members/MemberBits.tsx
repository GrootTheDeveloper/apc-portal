import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Icon } from '../../../components/Icon'
import { SubTabs } from '../../../components/SubTabs'
import { type MemberProject, PROJECT_STAGES } from './types'

/** Hai tab của mục Ban; `total` là số người trong danh bạ. */
export const ClubTabs = ({ total }: { total: number | undefined }) => (
  <div className="min-w-0 max-sm:w-full max-sm:[&>.sub-tabs]:w-full">
    <SubTabs
      label="Ban và CLB"
      tabs={[
        { to: '/portal/department', label: 'Ban của mình' },
        { to: '/portal/members', label: 'Cả CLB', ...(total === undefined ? {} : { count: total }) },
      ]}
    />
  </div>
)

/** Nhãn nhỏ góc vuông mềm: kỹ năng, khóa, chức danh, giai đoạn dự án. */
export const TAG = 'inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold'
export const TAG_BLUE = `${TAG} bg-apc-blue-pale text-[#0B4A94]`

/** Nền nhạt bo góc của một dòng trong khối (dự án, liên hệ). */
export const ROW = 'flex items-center gap-3 rounded-xl bg-soft px-3.5 py-2.5'

/** Một khối có tên trên trang hồ sơ. */
export const Block = ({ title, className = '', children }: { title: string; className?: string; children: ReactNode }) => (
  <section className={className}>
    <h2 className="mb-2 font-display text-[23px] font-bold leading-[1.12]">{title}</h2>
    {children}
  </section>
)

export const SkillPills = ({ items }: { items: readonly string[] }) => (
  <ul className="flex flex-wrap gap-[7px]">
    {items.map((item) => (
      <li key={item} className="max-w-full rounded-full bg-apc-blue-pale px-[13px] py-[5px] text-[15.5px] font-extrabold text-[#0B4A94] [overflow-wrap:anywhere]">
        {item}
      </li>
    ))}
  </ul>
)

/** Dự án đang tham gia. `linked`: mỗi dòng mở phần nội bộ của dự án, chỉ dùng ở hồ sơ của chính mình. `wide`: hai cột từ 1280px. */
export function ProjectRows({ projects, linked = false, wide = false }: { projects: readonly MemberProject[]; linked?: boolean; wide?: boolean }) {
  return (
    <ul className={`grid gap-2 ${wide ? 'xl:grid-cols-2' : ''}`}>
      {projects.map((project) => {
        const stage = PROJECT_STAGES[project.stage]
        const content = (
          <>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <b className="block font-extrabold">{project.title}</b>
              {project.part && <span className="text-[14.5px] text-muted">{project.part}</span>}
            </span>
            <span className={`shrink-0 ${TAG} ${stage.className}`}>{stage.label}</span>
            {linked && <Icon name="chevron_right" className="text-[24px] text-muted" />}
          </>
        )
        return (
          <li key={project.id}>
            {linked ? (
              <Link to={`/portal/projects/${project.id}`} className={`${ROW} hover:bg-apc-blue-pale`}>
                {content}
              </Link>
            ) : (
              <div className={ROW}>{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
