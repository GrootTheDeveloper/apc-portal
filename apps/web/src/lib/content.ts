// Kiểu dữ liệu và hằng số cho module nội dung (Tin tức & Dự án) trên web, khớp GET /public/news, /public/projects.
// Dùng chung cho các trang danh sách, chi tiết và các section ở trang chủ.

import type { ProjectStage } from './project'

export type NewsItem = {
  id: string
  title: string
  slug: string
  summary: string
  thumbnailUrl: string | null
  category: string
  publishedAt: string | null
  /** ban viết bài; null là bài của Ban Chủ nhiệm */
  departmentName?: string | null
  /** số phút đọc; kết quả tìm kiếm không có */
  readMinutes?: number
}

export type NewsDetailItem = NewsItem & {
  content: string
  /** buổi mà bài kể về */
  event?: { slug: string; title: string; eventType: string; startAt: string } | null
  metaTitle: string | null
  metaDescription: string | null
}

export const NEWS_CATEGORIES = ['Tin CLB', 'Chuyên môn', 'Chia sẻ'] as const

export type ProjectItem = {
  id: string
  title: string
  slug: string
  /** câu trên thẻ */
  summary: string
  stage: ProjectStage
  /** "Mở cửa tháng 1/2027" */
  stageNote: string | null
  thumbnailUrl: string | null
  technologies: string[] | null
  projectUrl: string | null
  sourceUrl: string | null
  publishedAt: string | null
  /** số bạn đang làm và ảnh của vài bạn còn đồng ý hiện; kết quả tìm kiếm không có */
  memberCount?: number
  faces?: string[]
}

/** Dự án ở trang chủ. */
export type HomeProject = Pick<ProjectItem, 'id' | 'title' | 'slug' | 'summary' | 'thumbnailUrl'>

type CategoryStyle = {
  /** nhãn nền nhạt trên thẻ bài */
  chip: string
  /** chữ chuyên mục */
  label: string
  /** chấm màu (dòng thời gian ở trang chủ) */
  dot: string
}

// Mỗi chuyên mục một màu logo (class literal để Tailwind JIT nhận diện).
const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  'Tin CLB': { chip: 'bg-apc-blue-pale text-[#0B4A94]', label: 'text-apc-blue', dot: 'bg-apc-blue' },
  'Chuyên môn': { chip: 'bg-apc-gold-pale text-[#6B4700]', label: 'text-[#8A5B00]', dot: 'bg-apc-gold' },
  'Chia sẻ': { chip: 'bg-apc-red-pale text-apc-red-deep', label: 'text-apc-red', dot: 'bg-apc-red' },
}
const FALLBACK_STYLE: CategoryStyle = { chip: 'bg-soft text-muted', label: 'text-muted', dot: 'bg-ink' }

export function newsCategoryStyle(category: string): CategoryStyle {
  return CATEGORY_STYLES[category] ?? FALLBACK_STYLE
}

/** Ai viết bài này: tên ban, hoặc Ban Chủ nhiệm khi bài không gắn với ban nào. */
export const newsTeam = ({ departmentName }: { departmentName?: string | null }) => (departmentName ? `Ban ${departmentName.replace(/^Ban\s+/i, '')}` : 'Ban Chủ nhiệm')

/** Chỉ nhận link http(s) từ dữ liệu nhập tay; chặn `javascript:` và scheme lạ. */
export function safeHttpUrl(url?: string | null): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined
}
