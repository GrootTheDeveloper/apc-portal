/** GET /portal/me/card: thẻ của mình, cũng là bản xem trước của trang Gương mặt. */
export type MyCard = {
  fullName: string
  title: string | null
  cohort: string | null
  tagline: string | null
  avatarUrl: string | null
  /** ảnh đã tách nền */
  avatarCutout: boolean
  major: string | null
  /** gen của CLB; null khi chưa biết ngày vào */
  gen: number | null
  /** chọn màu thẻ: `board`, `advisor`, mã ban; null khi chưa vào ban */
  team: string | null
  /** trưởng ban, Ban Chủ nhiệm, Ban Cố vấn */
  lead: boolean
  /** khách đang thấy gì; `name` tắt là cả trang ẩn */
  web: WebConsents
  invited: boolean
  /** ba dòng dưới trống khi trang Gương mặt đang ẩn */
  shareCode: string | null
  shareUrl: string | null
  qrSvg: string | null
}

export type WebConsents = { name: boolean; photo: boolean; profile: boolean }
export type WebLevel = 'OFF' | 'NAME_PHOTO' | 'FULL'

/** Mức đang chọn; null khi đồng ý từ trước chỉ có tên, không khớp mức nào. */
export const webLevel = ({ name, photo, profile }: WebConsents): WebLevel | null => (!name ? 'OFF' : !photo ? null : profile ? 'FULL' : 'NAME_PHOTO')

export const LEVEL_WEB: Record<WebLevel, WebConsents> = {
  OFF: { name: false, photo: false, profile: false },
  NAME_PHOTO: { name: true, photo: true, profile: false },
  FULL: { name: true, photo: true, profile: true },
}
