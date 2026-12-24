// Kiểu của GET /portal/me/showcase và cách đổi ghim, ẩn.

export type ShowcaseItem = {
  key: string
  kind: 'AWARD' | 'PROJECT' | 'EVENT'
  /** chỉ giải tự thêm */
  id: string | null
  title: string
  detail: string
  /** năm dương lịch */
  year: number
  /** chỉ giải mới có */
  month: number | null
  source: 'CLUB' | 'SELF'
  status: 'PENDING' | 'APPROVED' | 'RETURNED'
  proofUrl: string | null
  proofs: { id: string; fileId: string }[]
  reviewNote: string | null
}

export type Showcase = {
  items: ShowcaseItem[]
  pins: string[]
  hidden: string[]
  publicProfile: boolean
  shareCode: string | null
}

export type Picks = Pick<Showcase, 'pins' | 'hidden'>

export const MAX_PINS = 3

/** Các mục đang ghim, đúng thứ tự; bỏ mục đã ẩn, đã mất hay chưa được xác nhận. */
export function pinnedItems({ items, pins, hidden }: Pick<Showcase, 'items' | 'pins' | 'hidden'>): ShowcaseItem[] {
  return pins.flatMap((key) => items.filter((item) => item.key === key && item.status === 'APPROVED' && !hidden.includes(key)))
}

/** Ghim hoặc bỏ ghim; đã đủ số thì không ghim thêm. */
export function togglePin({ pins, hidden }: Picks, key: string): Picks {
  if (pins.includes(key)) return { pins: pins.filter((pin) => pin !== key), hidden }
  if (pins.length >= MAX_PINS || hidden.includes(key)) return { pins, hidden }
  return { pins: [...pins, key], hidden }
}

/** Đưa một mục đang ghim lên đầu; mục đầu hiện to nhất trên trang công khai. */
export const pinFirst = ({ pins, hidden }: Picks, key: string): Picks => ({ pins: pins.includes(key) ? [key, ...pins.filter((pin) => pin !== key)] : pins, hidden })

/** Năm chọn được cho một giải, mới tới cũ (giờ Việt Nam). */
export function awardYears(now = new Date()) {
  const current = new Date(now.getTime() + 7 * 60 * 60 * 1000).getUTCFullYear()
  return Array.from({ length: current - 1999 }, (_, index) => current - index)
}

/** Hiện hoặc ẩn; ẩn thì bỏ ghim luôn. */
export function setShown({ pins, hidden }: Picks, key: string, shown: boolean): Picks {
  const rest = hidden.filter((item) => item !== key)
  return shown ? { pins, hidden: rest } : { pins: pins.filter((pin) => pin !== key), hidden: [...rest, key] }
}
