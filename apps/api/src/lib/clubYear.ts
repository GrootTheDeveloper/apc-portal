// Hai mốc năm của CLB, tính theo ngày Việt Nam (BR-14). Năm 2026 nghĩa là 2026-2027. Bản của web: apps/web/src/lib/clubYear.ts.
// - Năm học, từ 01/09: xếp sự kiện, bài viết, tài liệu, số liệu, giấy xác nhận.
// - Nhiệm kỳ, từ 01/11: vai trò, Ban Chủ nhiệm, bàn giao.

const SCHOOL_YEAR_MONTH = 9
const TERM_MONTH = 11
const VN_OFFSET = 7 * 60 * 60 * 1000

function yearFrom(month: number, value: Date | string) {
  const vn = new Date(new Date(value).getTime() + VN_OFFSET)
  return vn.getUTCMonth() + 1 >= month ? vn.getUTCFullYear() : vn.getUTCFullYear() - 1
}

/** Từ `from` tới ngay trước `to` (0 giờ Việt Nam của ngày đầu năm sau). */
const rangeFrom = (month: number, year: number) => ({
  from: new Date(Date.UTC(year, month - 1, 1) - VN_OFFSET),
  to: new Date(Date.UTC(year + 1, month - 1, 1) - VN_OFFSET),
})

export const schoolYearOf = (value: Date | string) => yearFrom(SCHOOL_YEAR_MONTH, value)
export const schoolYearRange = (year: number) => rangeFrom(SCHOOL_YEAR_MONTH, year)
export const termYearOf = (value: Date | string) => yearFrom(TERM_MONTH, value)
export const termYearRange = (year: number) => rangeFrom(TERM_MONTH, year)
