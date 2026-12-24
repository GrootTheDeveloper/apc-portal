// Hình dạng phản hồi của /public/members (apps/api/src/modules/faces/people.ts).
import { schoolYearOf, yearLabel } from '../../lib/clubYear'
import { vnParts } from '../../lib/format'
import type { ProjectStage } from '../portal/members/types'

/** Trường nào bạn ấy chưa đồng ý hiện thì API trả null. */
export type Face = {
  shareCode: string
  fullName: string
  /** vai: "Phó Chủ nhiệm chuyên môn", "Trưởng ban", "Tiểu ban Nội dung"; thành viên thường thì trống */
  title: string | null
  cohort: string | null
  major: string | null
  quote: string | null
  /** phần đang làm trong một dự án, dùng khi chưa có câu nói */
  work: string | null
  avatarUrl: string | null
}

export type DepartmentFaces = { code: string; name: string; description: string; /** cả người chưa hiện trên web */ memberCount: number; items: Face[] }

export type Alumnus = Omit<Face, 'shareCode' | 'work'> & { currentJob: string | null; link: string | null; /** trống khi không có trang riêng */ shareCode: string | null }

export type People = { memberCount: number; board: Face[]; /** năm của Ban Chủ nhiệm đang hiện khi nhiệm kỳ này chưa có ai */ boardYear?: number | null; advisors?: Face[]; departments: DepartmentFaces[]; alumni: Alumnus[] }

export type Person = Omit<Face, 'work'> & {
  isAlumnus: boolean
  department: { code: string; name: string; description: string } | null
  skills: string[]
  links?: string[]
  projects: { title: string; slug: string; stage: ProjectStage; thumbnailUrl: string | null; part: string | null }[]
  doneItems: string[]
  peers: Omit<Face, 'quote' | 'work'>[]
  // Các trường dưới có thể vắng: trang vẫn phải dựng được.
  /** ảnh đại diện đã tách nền */
  avatarCutout?: boolean
  /** chỉ có khi bạn ấy đồng ý hiện ảnh */
  coverUrl?: string | null
  office?: { title: string; year: number } | null
  joinedAt?: string | null
  journey?: Journey
}

export type JourneyAward = { key: string; title: string; organizer: string; year: number; month: number | null; fromClub: boolean }
export type JourneyProject = { key: string; slug: string; title: string; summary: string; stage: ProjectStage; stageNote: string | null; thumbnailUrl: string | null; part: string | null }
export type JourneyEvent = { key: string; slug: string; title: string; eventType: string; coverImageUrl: string | null; label: string; note: string | null }
export type JourneyYear = { year: number; title: string | null; organized: JourneyEvent[]; joined: { at: string; department: string | null } | null }
/** `pins` là khóa của các mục đang ghim, theo đúng thứ tự. */
export type Journey = { pins: string[]; awards: JourneyAward[]; projects: JourneyProject[]; years: JourneyYear[] }

/** Mục đang ghim đứng trước theo thứ tự ghim, còn lại giữ nguyên thứ tự. */
export function pinnedFirst<T extends { key: string }>(items: T[], pins: string[]) {
  const rank = (item: T) => (pins.includes(item.key) ? pins.indexOf(item.key) : pins.length)
  return [...items].sort((a, b) => rank(a) - rank(b))
}

const RANK = /^(?:giải (?:đặc biệt|nhất|nhì|ba|tư|khuyến khích|vàng|bạc|đồng)|khuyến khích|vô địch|á quân|quý quân|hạng (?:nhất|nhì|ba|\d+)|huy chương (?:vàng|bạc|đồng)|top \d+)(?![\p{L}\p{N}])(?:\s*\([^)]*\))?/iu

/** Tách cụm hạng ở đầu tên giải: "Giải Ba Olympic Toán" → ["Giải Ba", "Olympic Toán"]; không nhận ra thì hạng để trống. */
export function splitRank(title: string): [string, string] {
  const text = title.trim().normalize('NFC')
  const rank = RANK.exec(text)?.[0] ?? ''
  return [rank, text.slice(rank.length).replace(/^[\s,:–-]+/, '')]
}

/** Chức danh đang giữ, không có thì chức danh đã qua kèm nhiệm kỳ, không nữa thì là thành viên. */
export const roleTag = ({ title, office, isAlumnus }: Pick<Person, 'title' | 'office' | 'isAlumnus'>) =>
  title ?? (office ? `${office.title} nhiệm kỳ ${yearLabel(office.year)}` : isAlumnus ? 'Cựu thành viên APC' : 'Thành viên APC')

/** "tháng 10/2023", theo giờ Việt Nam. */
export const monthLabel = (value: string) => `tháng ${vnParts(value).month}/${vnParts(value).year}`

/** Mới có năm nay, chưa có giải hay buổi nào: trang gộp lại thành một mục "Đang góp sức". */
export const isNewcomer = ({ awards, years }: Journey, now = new Date()) =>
  awards.length === 0 && years.length === 1 && years[0]!.year === schoolYearOf(now) && years[0]!.organized.length === 0

const NUMBERS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười']
/** 4 → "bốn", từ 11 trở lên thì giữ số. */
export const numberWord = (value: number) => NUMBERS[value] ?? String(value)

/** API gom người chưa vào ban nào thành một nhóm riêng; nhóm đó không phải là ban. */
export function splitUnplaced(groups: DepartmentFaces[]) {
  const isUnplaced = ({ code }: DepartmentFaces) => code === 'chua-vao-ban'
  return { departments: groups.filter((group) => !isUnplaced(group)), unplaced: groups.find(isUnplaced)?.items ?? [] }
}

/** "Ban Chuyên môn" → "Chuyên môn" */
export const plainDepartment = (name: string) => name.replace(/^ban\s+/i, '')

/** Tên gọi một chữ: "Trương Hữu Nghĩa" → "Nghĩa" */
export const givenName = (fullName: string) => fullName.trim().split(/\s+/).at(-1) ?? fullName

/**
 * Lưới sáu cột, mỗi ban là một ô tên và những người đứng sau. Trả chỉ số các ban phải xuống hàng mới vì phần còn lại của
 * hàng không đủ chỗ, để người của một ban không bị ngắt giữa chừng.
 */
export function breakBefore(sizes: readonly number[], columns = 6): ReadonlySet<number> {
  const breaks = new Set<number>()
  let used = 0
  sizes.forEach((size, index) => {
    if (used > 0 && used + size > columns) {
      breaks.add(index)
      used = 0
    }
    used = (used + size) % columns
  })
  return breaks
}
