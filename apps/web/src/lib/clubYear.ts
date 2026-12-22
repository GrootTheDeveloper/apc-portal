// Năm học từ 01/09, tính theo ngày Việt Nam (BR-14). Năm 2026 nghĩa là 2026-2027. Khoảng năm và nhiệm kỳ do API tính:
// apps/api/src/lib/clubYear.ts.

const SCHOOL_YEAR_MONTH = 9
const VN_OFFSET = 7 * 60 * 60 * 1000

export function schoolYearOf(value: Date | string) {
  const vn = new Date(new Date(value).getTime() + VN_OFFSET)
  return vn.getUTCMonth() + 1 >= SCHOOL_YEAR_MONTH ? vn.getUTCFullYear() : vn.getUTCFullYear() - 1
}

/** Năm học đầu tiên CLB có hoạt động: ô chọn năm lùi tới đây. */
const FIRST_SCHOOL_YEAR = 2023

/** 2026 → "2026-2027" */
export const yearLabel = (year: number) => `${year}-${year + 1}`

/** `?year=2026` trên URL; trống hoặc sai dạng thì là năm học hiện tại. */
export const parseSchoolYear = (value: string | null, now = new Date()) => (/^20\d{2}$/.test(value ?? '') ? Number(value) : schoolYearOf(now))

/** Các năm trong ô chọn, mới nhất trước: từ năm học kế tiếp (cuối năm đã phải lo buổi của năm sau) lùi về năm đầu. */
export function schoolYearOptions(selected: number, now = new Date()) {
  const newest = schoolYearOf(now) + 1
  const years = Array.from({ length: Math.max(newest - FIRST_SCHOOL_YEAR, 0) + 1 }, (_, index) => newest - index)
  return [...new Set([...years, selected])].sort((a, b) => b - a)
}
