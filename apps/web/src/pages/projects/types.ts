// Khớp GET /public/projects/:slug (apps/api/src/modules/content/service.ts).

import type { ProjectItem } from '../../lib/content'
import { capitalize, countWord, ordinalWord, type ProjectFeature } from '../../lib/project'

/** API chỉ trả người còn đồng ý hiện tên, web không tự lọc lại. */
export type ProjectMember = {
  userId: string
  name: string
  /** phần việc trong dự án; null khi chưa ghi hoặc bạn ấy không cho hiện thông tin hồ sơ */
  part: string | null
  departmentCode: string | null
  /** null khi chưa có ảnh hoặc chưa đồng ý hiện ảnh */
  avatarUrl: string | null
  /** mã trang riêng ở Gương mặt; null khi chỉ đồng ý hiện tên trong dự án này */
  shareCode: string | null
}

export type ProjectDetail = Pick<ProjectItem, 'slug' | 'title' | 'summary' | 'stage' | 'stageNote' | 'thumbnailUrl' | 'technologies' | 'projectUrl' | 'sourceUrl'> & {
  problem: string | null
  features: ProjectFeature[]
  /** cả nhóm, gồm người chưa hiện tên */
  memberCount: number
  members: ProjectMember[]
}

/** "Chín bạn", quá mười thì "12 bạn". */
export const peopleCount = (count: number) => `${capitalize(countWord(count))} bạn`

/** "Chỗ thứ mười" sau nhóm chín bạn. */
export const nextSeat = (count: number) => `Chỗ thứ ${ordinalWord(count + 1)}`
