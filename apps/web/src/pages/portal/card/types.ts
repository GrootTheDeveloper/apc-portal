/** GET /portal/me/card: thẻ của mình, cũng là bản xem trước của trang Gương mặt. */
export type MyCard = {
  fullName: string
  title: string | null
  cohort: string | null
  tagline: string | null
  avatarUrl: string | null
  /** khách đang thấy gì; `name` tắt là cả trang ẩn */
  web: WebConsents
  invited: boolean
  shareCode: string
  shareUrl: string
  qrSvg: string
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
