import type { DocumentItem } from '../pages/admin/documents/types'
import { schoolYearOf } from './clubYear'
import { vnParts } from './format'

// Hàm thuần của thư viện tài liệu, dùng chung cho quản trị và khu thành viên.

const DAY = 24 * 60 * 60 * 1000

/** Sáu mục cố định, theo thứ tự của khu thành viên. */
export const DOCUMENT_CATEGORIES = [
  { name: 'Slide buổi học', icon: 'slideshow' },
  { name: 'Đề và lời giải', icon: 'quiz' },
  { name: 'Biên bản và văn bản', icon: 'gavel' },
  { name: 'Mẫu giấy tờ', icon: 'contract' },
  { name: 'Quy trình', icon: 'account_tree' },
  { name: 'Truyền thông', icon: 'campaign' },
] as const

const categoryIcon = (name: string) => DOCUMENT_CATEGORIES.find((category) => category.name === name)?.icon ?? 'folder'

/** Thứ tự nhóm ở trang quản trị và thứ tự viên chọn khi tải lên. */
export const ADMIN_GROUP_ORDER = ['Biên bản và văn bản', 'Quy trình', 'Mẫu giấy tờ', 'Đề và lời giải', 'Slide buổi học', 'Truyền thông']
export const UPLOAD_CATEGORY_ORDER = ['Biên bản và văn bản', 'Quy trình', 'Mẫu giấy tờ', 'Slide buổi học', 'Đề và lời giải', 'Truyền thông']

export const documentDate = (document: DocumentItem) => document.currentVersion?.createdAt ?? document.createdAt
export const documentAuthor = (document: DocumentItem) => document.currentVersion?.uploadedBy.fullName ?? document.createdBy.fullName

/** Xếp theo mục, mục lạ (tài liệu cũ) nằm cuối; trong mục thì bản mới trước. */
export function groupByCategory(documents: readonly DocumentItem[], order: readonly string[]) {
  const names = [...new Set(documents.map((document) => document.category))]
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length)
  return names
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'vi'))
    .map((category) => ({
      category,
      icon: categoryIcon(category),
      items: documents.filter((document) => document.category === category).sort((a, b) => documentDate(b).localeCompare(documentDate(a))),
    }))
}

const KINDS = [
  { test: 'pdf', icon: 'picture_as_pdf', label: 'PDF', tone: 'red' },
  { test: 'wordprocessingml', icon: 'description', label: 'Word', tone: 'blue' },
  { test: 'spreadsheetml', icon: 'table_chart', label: 'Excel', tone: 'blue' },
  { test: 'presentationml', icon: 'slideshow', label: 'PowerPoint', tone: 'gold' },
  { test: 'image/', icon: 'image', label: 'Ảnh', tone: 'blue' },
] as const

export type FileKind = { icon: string; label: string; tone: 'red' | 'blue' | 'gold' }

export function fileKind(mimeType: string | undefined): FileKind {
  if (!mimeType) return { icon: 'link', label: 'Liên kết', tone: 'blue' }
  return KINDS.find(({ test }) => mimeType.includes(test)) ?? { icon: 'draft', label: 'Tệp', tone: 'blue' }
}

/** 389120 → "380 KB", 2516582 → "2,4 MB" */
export function fileSize(size: number) {
  if (size < 1024 * 1024) return `${Math.ceil(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1).replace('.0', '').replace('.', ',')} MB`
}

/** Ngày gọn: "21/12", khác năm thì "08/02/2025". */
export function shortDate(value: string, now = new Date()) {
  const { day, month, year } = vnParts(value)
  const text = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
  return year === vnParts(now).year ? text : `${text}/${year}`
}

export const isNew = (value: string, now = new Date()) => now.getTime() - new Date(value).getTime() < 7 * DAY

/** Còn mấy ngày để lấy lại; 0 là đã quá hạn. */
export const daysLeft = (until: string, now = new Date()) => Math.max(0, Math.ceil((new Date(until).getTime() - now.getTime()) / DAY))

/** `leads`: chỉ trưởng ban và Ban Chủ nhiệm, không có trong ba lựa chọn khi tải lên. */
export type Audience = 'club' | 'department' | 'board' | 'leads'
export type AudienceValue = { audience: Audience; departmentId: string }

/** Ba lựa chọn "Ai xem được" đổi ra đúng ba cột phạm vi của API. */
export const audienceBody = ({ audience, departmentId }: AudienceValue) => ({
  scope: audience === 'department' ? ('DEPARTMENT' as const) : ('CLUB' as const),
  departmentId: audience === 'department' ? departmentId || null : null,
  allowedRoles: audience === 'board' ? (['BOARD'] as const) : audience === 'leads' ? (['DEPARTMENT_MANAGER', 'BOARD'] as const) : [],
})

export function audienceOf(document: Pick<DocumentItem, 'scope' | 'allowedRoles'>): Audience {
  const roles = document.allowedRoles
  if (roles.length > 0 && !roles.includes('MEMBER')) return roles.every((role) => role === 'BOARD') ? 'board' : 'leads'
  return document.scope === 'CLUB' ? 'club' : 'department'
}

export const departmentLabel = (name: string) => (name.startsWith('Ban ') ? name : `Ban ${name}`)

export function audienceBadge(document: DocumentItem) {
  const audience = audienceOf(document)
  if (audience === 'club') return { icon: 'public', label: 'Cả CLB' }
  if (audience === 'board') return { icon: 'lock', label: 'Ban Chủ nhiệm' }
  if (audience === 'leads') return { icon: 'lock', label: 'Trưởng ban và Ban Chủ nhiệm' }
  return { icon: document.department?.code === 'truyen-thong' ? 'campaign' : 'groups', label: departmentLabel(document.department?.name ?? 'của bạn') }
}

/** Bỏ dấu để gõ "bien ban" vẫn ra "Biên bản". */
const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()

export type DocumentFilter = { q?: string; year?: string; audience?: string }

/** `audience` là 'club', 'board' hoặc mã ban. */
export function filterDocuments(documents: readonly DocumentItem[], { q = '', year = '', audience = '' }: DocumentFilter) {
  const needle = fold(q.trim())
  return documents.filter(
    (document) =>
      fold(document.title).includes(needle) &&
      (!year || schoolYearOf(documentDate(document)) === Number(year)) &&
      (!audience || (audience === 'club' || audience === 'board' ? audienceOf(document) === audience : audienceOf(document) === 'department' && document.departmentId === audience)),
  )
}

/** "Slide-Git_buoi-1.pdf" → "Slide Git buoi 1" */
export const titleFromFileName = (name: string) =>
  name
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .slice(0, 160)
