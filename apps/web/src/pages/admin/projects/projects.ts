import type { WebState } from '../../../components/WebState'
import type { ProjectLog } from '../../../components/ProjectLogBox'
import type { Page } from '../../../lib/api'
import type { ProjectFeature, ProjectStage } from '../../../lib/project'
import { formatDate, toVnDatetimeInput } from '../../../lib/format'

// Kiểu dữ liệu quản trị dự án, khớp apps/api/src/modules/content/admin-projects.service.ts và project-internal.service.ts.

export const PROJECTS = '/admin/content/projects'

export type ProjectStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
export type PersonOption = { id: string; fullName: string }

export type AdminProjectRow = {
  id: string
  title: string
  slug: string
  status: ProjectStatus
  stage: ProjectStage
  summary: string
  /** mã tệp ảnh */
  thumbnailUrl: string | null
  updatedAt: string
  /** đang trên web mà còn chỗ sửa chưa đưa lên */
  hasEdits: boolean
  /** nằm trong ba dự án của trang chủ */
  onHome: boolean
  people: { userId: string; fullName: string; avatarUrl: string | null }[]
  /** số người web hiện tên */
  namedCount: number
}
export type AdminProjectPage = Page<AdminProjectRow>

/** Phần hiện trên web. */
export type ProjectValues = {
  title: string
  summary: string
  problem: string
  stage: ProjectStage
  stageNote: string | null
  features: ProjectFeature[]
  technologies: string[]
  thumbnailUrl: string | null
  projectUrl: string | null
  sourceUrl: string | null
}

export type AdminProjectDetail = ProjectValues & {
  id: string
  slug: string
  status: ProjectStatus
  departmentId: string | null
  departmentName: string | null
  publishedAt: string | null
  updatedAt: string
  members: { userId: string; fullName: string; avatarUrl: string | null; part: string | null; departmentCode: string | null; shareCode: string | null; showsName: boolean; showsPhoto: boolean; showsPart: boolean; hasPage: boolean }[]
  /** bản khách đang xem; null là chưa lên web */
  live: ProjectValues | null
  canPublish: boolean
  canEdit: boolean
}

const VALUE_LABELS: readonly (readonly [title: string, keys: readonly (keyof ProjectValues)[]])[] = [
  ['Tên dự án', ['title']],
  ['Câu trên thẻ dự án', ['summary']],
  ['Dự án giải quyết vấn đề gì', ['problem']],
  ['Dự án có gì', ['features']],
  ['Công nghệ', ['technologies']],
  ['Link dùng thử', ['projectUrl']],
  ['Link mã nguồn', ['sourceUrl']],
  ['Ảnh dự án', ['thumbnailUrl']],
  ['Tình trạng', ['stage', 'stageNote']],
]

export const EMPTY_PROJECT: ProjectValues = { title: '', summary: '', problem: '', stage: 'BUILDING', stageNote: null, features: [], technologies: [], thumbnailUrl: null, projectUrl: null, sourceUrl: null }

export const projectValues = (project: ProjectValues): ProjectValues =>
  Object.fromEntries(Object.keys(EMPTY_PROJECT).map((key) => [key, project[key as keyof ProjectValues]])) as ProjectValues

const trimmed = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim() || null : Array.isArray(value) ? value.map(trimmed) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, trimmed(item)])) : (value ?? null)

/** Những chỗ khác với bản khách đang xem, để liệt kê trong hộp hỏi lại. */
export function projectChanges(values: ProjectValues, live: ProjectValues): { title: string }[] {
  const same = (key: keyof ProjectValues) => JSON.stringify(trimmed(values[key])) === JSON.stringify(trimmed(live[key]))
  return VALUE_LABELS.filter(([, keys]) => !keys.every(same)).map(([title]) => ({ title }))
}

/** Chữ gõ trong ô Công nghệ, ngăn nhau bằng dấu phẩy; bỏ trùng, không phân biệt hoa thường. */
export function addTechnologies(current: readonly string[], text: string): string[] {
  const next = [...current]
  for (const item of text.split(',').map((part) => part.trim())) if (item && !next.some((known) => known.toLowerCase() === item.toLowerCase())) next.push(item)
  return next
}

/** "Web hiện tên 3 bạn, 1 bạn không muốn hiện" */
export function namesText(total: number, named: number): string {
  if (total === 0) return 'Chưa có bạn nào trong nhóm'
  if (named === total) return total === 1 ? 'Web hiện tên bạn này' : `Web hiện tên cả ${total} bạn`
  const hidden = `${total - named} bạn không muốn hiện`
  return named === 0 ? `Web chưa hiện tên bạn nào, ${hidden}` : `Web hiện tên ${named} bạn, ${hidden}`
}

// ─── NỘI BỘ ──────────────────────────────────────────────────────────────────

export type Milestone = { id: string; title: string; date: string; doneAt: string | null }
export type InternalMember = {
  userId: string
  fullName: string
  avatarUrl: string | null
  part: string | null
  doneItems: string[]
  isMentor: boolean
  isAlumnus: boolean
  since: string | null
  leftAt: string | null
  /** null: đã rời nhóm */
  web: WebState | null
}
export type Keeper = { id: string; fullName: string; cohort: string | null }
export type Operations = {
  repository: string | null
  host: string | null
  keeper: Keeper | null
  backupKeeper: Keeper | null
  domainExpiresAt: string | null
  backupNote: string | null
  setupGuideUrl: string | null
}
export type ProjectInternal = {
  id: string
  slug: string
  title: string
  summary: string
  stage: ProjectStage
  status: ProjectStatus
  projectUrl: string | null
  milestones: Milestone[]
  members: InternalMember[]
  logs: ProjectLog[]
  operations: Operations
  canLog: boolean
}

/** "2026-11-05T..." → "11/2026" */
export const monthOf = (value: string) => formatDate(value).slice(3)

/** "cựu thành viên, từ 11/2026" hoặc "09/2025 tới 10/2026" */
export function memberTime(member: Pick<InternalMember, 'isAlumnus' | 'since' | 'leftAt'>): string {
  const time = member.leftAt ? (member.since ? `${monthOf(member.since)} tới ${monthOf(member.leftAt)}` : `rời nhóm ${monthOf(member.leftAt)}`) : member.since ? `từ ${monthOf(member.since)}` : ''
  return [member.isAlumnus ? 'cựu thành viên' : '', time].filter(Boolean).join(', ')
}

/** Ô ngày ↔ API: ngày lưu là 0 giờ sáng theo giờ Việt Nam. */
export const dayInput = (value: string | null) => toVnDatetimeInput(value).slice(0, 10)
export const fromDayInput = (value: FormDataEntryValue | null) => (value ? new Date(`${value}T00:00:00+07:00`).toISOString() : null)

export type MissingKey = 'repository' | 'host' | 'keeperId' | 'backupKeeperId' | 'setupGuideUrl'

/** Những thứ nhóm cần có để bạn khác tiếp quản được. Dự án chưa chạy ở đâu thì chỉ cần kho mã nguồn. */
export function missingOperations({ stage, operations }: Pick<ProjectInternal, 'stage' | 'operations'>, shortName: (name: string) => string): { key: MissingKey; label: string; action: string }[] {
  const { keeper } = operations
  const running = stage === 'RUNNING' || !!operations.host
  return [
    ...(operations.repository ? [] : [{ key: 'repository' as const, label: 'Kho mã nguồn', action: 'Dán link' }]),
    ...(running && !operations.host ? [{ key: 'host' as const, label: 'Dự án đang chạy ở đâu', action: 'Ghi' }] : []),
    ...(running && !keeper ? [{ key: 'keeperId' as const, label: 'Người phụ trách máy chủ', action: 'Chọn' }] : []),
    ...(running && !operations.backupKeeper ? [{ key: 'backupKeeperId' as const, label: keeper ? `Người phụ trách máy chủ thay ${shortName(keeper.fullName)}` : 'Người phụ trách máy chủ dự phòng', action: 'Chọn' }] : []),
    ...(running && !operations.setupGuideUrl ? [{ key: 'setupGuideUrl' as const, label: 'Hướng dẫn cài đặt lại từ đầu', action: 'Dán link' }] : []),
  ]
}
