import type { ReactNode } from 'react'

const MASCOTS = {
  /** chưa có gì */
  empty: ['nang_hop', 292],
  /** tìm, lọc không ra */
  search: ['song_tim', 288],
  /** không vào được */
  denied: ['lua_chan', 254],
  /** rớt mạng */
  offline: ['song_day', 274],
  /** web hỏng */
  broken: ['lua_sua', 306],
  /** đang cập nhật */
  updating: ['lua_viec', 276],
  /** hết việc */
  rest: ['nang_ngu', 277],
} as const

export type MascotKind = keyof typeof MASCOTS

type MascotStateProps = {
  kind: MascotKind
  title: string
  text?: ReactNode
  action?: ReactNode
  /** `h1` khi màn này là cả trang */
  heading?: 'h1' | 'h2'
}

/** Màn trống, lỗi, hết việc: linh vật, một câu tiêu đề, một câu giải thích và nút đi tiếp. */
export function MascotState({ kind, title, text, action, heading: Heading = 'h2' }: MascotStateProps) {
  const [file, width] = MASCOTS[kind]
  return (
    <div className="mascot-state">
      {/* Đang rớt mạng thì hình cũng không tải được: ẩn đi thay vì để khung hình vỡ. */}
      <img src={`/assets/mascot/${file}.webp`} alt="" width={width} height={320} onError={(event) => (event.currentTarget.style.display = 'none')} />
      <Heading>{title}</Heading>
      {text && <p>{text}</p>}
      {action && <div>{action}</div>}
    </div>
  )
}
