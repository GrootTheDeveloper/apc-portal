// Hình dạng phản hồi của /public/members (apps/api/src/modules/faces/people.ts).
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

export type People = { memberCount: number; board: Face[]; departments: DepartmentFaces[]; alumni: Alumnus[] }

export type Person = Omit<Face, 'work'> & {
  isAlumnus: boolean
  department: { code: string; name: string; description: string } | null
  skills: string[]
  projects: { title: string; slug: string; stage: ProjectStage; thumbnailUrl: string | null; part: string | null }[]
  doneItems: string[]
  peers: Omit<Face, 'quote' | 'work'>[]
}

const NUMBERS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười']
/** 4 → "bốn", từ 11 trở lên thì giữ số. */
export const numberWord = (value: number) => NUMBERS[value] ?? String(value)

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
