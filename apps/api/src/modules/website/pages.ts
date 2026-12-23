import { z } from 'zod'

// Các trang sửa được và từng ô chữ, ảnh trong mỗi mục. Lời mặc định nằm ở web (`apps/web/src/lib/siteText.ts`) theo cùng khóa
// `<mục>.<ô>`; database chỉ giữ những ô khác lời mặc định.

export type SiteField = {
  key: string
  label: string
  kind: 'line' | 'text' | 'image'
  max: number
  /** kể việc đã đổi trong hộp Đưa lên web, vd "Sửa câu 1" */
  change: string
  /** để trống nghĩa là không hiện, không phải quay về lời mặc định */
  blank?: true
}
export type SiteSection = { key: string; title: string; fields: SiteField[] }

const line = (key: string, label: string, change = `Sửa ${lowerFirst(label)}`, max = 80): SiteField => ({ key, label, kind: 'line', max, change })
const text = (key: string, label: string, change = `Sửa ${lowerFirst(label)}`, max = 400): SiteField => ({ key, label, kind: 'text', max, change })
const image = (key: string, label: string, change: string): SiteField => ({ key, label, kind: 'image', max: 200, change })
const blank = (field: SiteField): SiteField => ({ ...field, blank: true })
const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1)

/** Tiêu đề hai phần: phần đầu màu thường, phần sau được tô màu. */
const heading = [line('title', 'Tiêu đề', 'Sửa tiêu đề'), line('mark', 'Phần tô màu', 'Sửa tiêu đề')]
const intro = text('text', 'Lời giới thiệu')
const ideas = (count: number, name: string) =>
  range(count).flatMap((n) => [line(`title${n}`, `Tên ${name} ${n}`, `Đổi một ${name}`), text(`text${n}`, `Lời của ${name} ${n}`, `Đổi một ${name}`)])

export const SITE_PAGES = {
  home: {
    title: 'Trang chủ',
    sections: [
      { key: 'hero', title: 'Ảnh bìa', fields: [image('image', 'Ảnh nền', 'Đổi ảnh nền'), line('alt', 'Mô tả ảnh cho bạn không nhìn thấy', 'Sửa mô tả ảnh', 200), line('eyebrow', 'Dòng chào'), ...heading, intro] },
      { key: 'banner', title: 'Dải đợt tuyển', fields: [text('text', 'Câu trên dải', 'Sửa câu trên dải', 160)] },
      { key: 'values', title: 'Ba chữ, ba tinh thần', fields: [...heading, intro, ...(['Adaptive', 'Progressive', 'Creative'] as const).map((word) => text(word.charAt(0).toLowerCase(), word, `Sửa lời của ${word}`))] },
      { key: 'activities', title: 'Cùng học, cùng làm', fields: [...heading, intro, ...ideas(4, 'chặng')] },
      { key: 'faces', title: 'Gương mặt APC', fields: heading },
      { key: 'events', title: 'Sắp diễn ra', fields: heading },
      { key: 'judge', title: 'Thử chấm một bài', fields: [...heading, intro] },
      { key: 'projects', title: 'Dự án', fields: [...heading, intro] },
      { key: 'news', title: 'Tin mới', fields: [...heading, intro] },
      { key: 'join', title: 'Vào APC', fields: [...heading, intro] },
    ],
  },
  about: {
    title: 'Giới thiệu',
    sections: [
      { key: 'hero', title: 'Đầu trang', fields: [...heading, image('image', 'Ảnh nhóm', 'Đổi ảnh nhóm'), line('alt', 'Mô tả ảnh cho bạn không nhìn thấy', 'Sửa mô tả ảnh', 200)] },
      { key: 'values', title: 'Ở APC bạn sẽ thấy', fields: ideas(3, 'ý') },
      { key: 'departments', title: 'Mỗi ban một việc', fields: heading },
      { key: 'year', title: 'Một năm ở APC', fields: [...heading, ...range(5).flatMap((n) => [line(`month${n}`, `Tháng của mốc ${n}`, 'Đổi một mốc', 8), line(`title${n}`, `Tên mốc ${n}`, 'Đổi một mốc'), line(`text${n}`, `Lời của mốc ${n}`, 'Đổi một mốc', 120)])] },
      { key: 'contact', title: 'Liên hệ', fields: heading },
    ],
  },
  join: {
    title: 'Gia nhập APC',
    sections: [
      { key: 'hero', title: 'Đầu trang', fields: heading },
      { key: 'steps', title: 'Bốn mốc', fields: [] },
      { key: 'reasons', title: 'Vào APC thì làm gì', fields: [...heading, ...ideas(3, 'ý')] },
      { key: 'needs', title: 'Cần gì để vào', fields: [...heading, line('text', 'Câu nhấn'), ...range(3).map((n) => blank(line(`need${n}`, `Ý ${n}`, 'Đổi một ý', 120)))] },
      { key: 'departments', title: 'Các ban', fields: heading },
      { key: 'faq', title: 'Câu hỏi hay gặp', fields: [...heading, ...range(8).flatMap((n) => [blank(line(`ask${n}`, `Câu hỏi ${n}`, `Sửa câu ${n}`, 160)), blank(text(`answer${n}`, `Trả lời câu ${n}`, `Sửa câu ${n}`, 800))])] },
      { key: 'apply', title: 'Nộp đơn', fields: [...heading, intro] },
    ],
  },
} satisfies Record<string, { title: string; sections: SiteSection[] }>

export type PageKey = keyof typeof SITE_PAGES
export const PAGE_KEYS = Object.keys(SITE_PAGES) as PageKey[]
export const pageKeySchema = z.enum(PAGE_KEYS as [PageKey, ...PageKey[]])

export type PageContent = { hidden: string[]; text: Record<string, string> }
export const EMPTY: PageContent = { hidden: [], text: {} }

export function lowerFirst(value: string) {
  return value.charAt(0).toLowerCase() + value.slice(1)
}

const sectionsOf = (page: PageKey): SiteSection[] => SITE_PAGES[page].sections
const fieldsOf = (page: PageKey) => new Map(sectionsOf(page).flatMap((section) => section.fields.map((field) => [`${section.key}.${field.key}`, field] as const)))

/** Ảnh tải lên từ trang quản trị; không nhận địa chỉ ảnh bên ngoài. */
export const IMAGE_PATH = /^\/api\/public\/files\/([\w-]{1,64})$/
export const imageId = (path: string) => IMAGE_PATH.exec(path)?.[1] ?? null

/** Đọc nội dung gửi lên: chỉ nhận mục và ô đã khai, lỗi nằm đúng ô `text.<khóa>`. */
export function contentSchema(page: PageKey) {
  const sections = sectionsOf(page).map((section) => section.key)
  const shape = Object.fromEntries(
    [...fieldsOf(page)].map(([key, field]) => {
      const value = z.string().trim().max(field.max)
      return [key, (field.kind === 'image' ? value.regex(IMAGE_PATH, 'Bạn chọn ảnh từ máy giúp tụi mình nhé.').or(z.literal('')) : value).optional()]
    }),
  )
  return z.object({ hidden: z.array(z.enum(sections)).max(sections.length), text: z.strictObject(shape) }).transform(({ hidden, text }) => clean(page, { hidden, text }))
}

/** Bỏ mục, ô không còn trong mã và ô để trống (trừ ô mà trống nghĩa là không hiện). Dùng cả khi đọc bản cũ. */
export function clean(page: PageKey, raw: unknown): PageContent {
  const saved = (raw ?? {}) as { hidden?: unknown; text?: unknown }
  const hidden = new Set(Array.isArray(saved.hidden) ? saved.hidden : [])
  const source = (typeof saved.text === 'object' && saved.text !== null ? saved.text : {}) as Record<string, unknown>
  const values: Record<string, string> = {}
  for (const [key, field] of fieldsOf(page)) {
    const value = source[key]
    if (typeof value === 'string' && (value !== '' || field.blank)) values[key] = value
  }
  return { hidden: sectionsOf(page).flatMap((section) => (hidden.has(section.key) ? [section.key] : [])), text: values }
}

export type Change = { title: string; note: string }

/** Những mục khác nhau giữa hai bản, theo thứ tự trên trang. */
export function changesOf(page: PageKey, from: PageContent, to: PageContent): Change[] {
  return sectionsOf(page).flatMap((section) => {
    const notes = new Set<string>()
    if (from.hidden.includes(section.key) !== to.hidden.includes(section.key)) notes.add(to.hidden.includes(section.key) ? 'Ẩn khỏi trang' : 'Hiện lại trên trang')
    for (const field of section.fields) {
      const key = `${section.key}.${field.key}`
      if (from.text[key] !== to.text[key]) notes.add(field.change)
    }
    return notes.size > 0 ? [{ title: section.title, note: [...notes].map((note, index) => (index === 0 ? note : lowerFirst(note))).join(', ') }] : []
  })
}

/** "đổi ảnh nền ở mục Ảnh bìa và 2 mục khác" */
export function noteOf(changes: Change[]) {
  const [first, ...others] = changes
  if (!first) return ''
  return `${lowerFirst(first.note)} ở mục ${first.title}${others.length > 0 ? ` và ${others.length} mục khác` : ''}`
}

/** Áp những chỗ đang sửa dở (khác giữa `live` và `draft`) lên một bản khác. */
export function rebase(page: PageKey, live: PageContent, draft: PageContent, target: PageContent): PageContent {
  const text = { ...target.text }
  for (const key of fieldsOf(page).keys()) {
    if (live.text[key] === draft.text[key]) continue
    const value = draft.text[key]
    if (value === undefined) delete text[key]
    else text[key] = value
  }
  const hidden = sectionsOf(page).flatMap(({ key }) => ((live.hidden.includes(key) === draft.hidden.includes(key) ? target : draft).hidden.includes(key) ? [key] : []))
  return { hidden, text }
}
