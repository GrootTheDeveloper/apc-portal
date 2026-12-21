// Dữ liệu và hàm thuần cho tấm thẻ poster (MemberPoster.tsx vẽ bằng DOM, exportCard.ts vẽ bằng Canvas): dùng chung để hai bản khớp nhau.

export const MARK_PIECES = ['/assets/home/mark/mark-red.png', '/assets/home/mark/mark-gold.png', '/assets/home/mark/mark-blue.png']

/** Bóng người khi chưa có ảnh (hệ toạ độ 260×330, khớp hàm silhouette trong thiết kế). */
export const SILHOUETTE = [
  { d: 'M0 330C0 258 52 222 112 214h36c60 8 112 44 112 116Z', fill: '#0B2F63' },
  { d: 'M104 196c0 20-8 34-22 44l48 40 48-40c-14-10-22-24-22-44Z', fill: '#9CC2F0' },
  { d: 'M96 220l34 52 34-52', fill: 'none', stroke: '#DCEAFB', strokeWidth: 10 },
  { d: 'M74 124a56 66 0 1 0 112 0a56 66 0 1 0 -112 0Z', fill: '#9CC2F0' },
  { d: 'M72 122c-8-58 28-84 62-80 36 4 62 30 52 82-6-22-16-34-30-40-14 12-40 18-70 8-6 8-12 20-14 30Z', fill: '#0B2F63' },
] as const

/** Tên gọi trên thẻ: hai từ cuối của họ tên, chữ hoa ("Nguyễn Minh Anh" → "MINH ANH"). */
export const posterName = (fullName: string) => fullName.trim().split(/\s+/).slice(-2).join(' ').toUpperCase()

/** Năm học theo ngày hiện tại: từ tháng 9 sang năm mới ("2026–2027"). */
export function schoolYear(now = new Date()) {
  const month = now.getMonth() + 1
  const start = month >= 9 ? now.getFullYear() : now.getFullYear() - 1
  return `${start}–${start + 1}`
}

/** Cỡ chữ tên (px trên thẻ rộng 400): 40, co lại khi tên dài hơn 11 ký tự để vừa khung. */
export const nameFontSize = (name: string) => Math.min(40, (40 * 11) / Math.max(name.length, 1))

/** Dòng "#MSSV · niên khóa" (chỉ thẻ của chính mình có MSSV). */
export const idLine = (studentId?: string | null, cohort?: string | null) =>
  [studentId ? `#${studentId}` : null, cohort].filter(Boolean).join(' · ')

/** Vòng tròn thứ hai: vàng hoặc đỏ, ổn định theo tên để mỗi người một màu. */
export const accentOf = (name: string) =>
  [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 2 === 1 ? '#F0A202' : '#C23B22'
