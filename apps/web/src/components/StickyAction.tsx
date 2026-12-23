import type { ReactNode } from 'react'

/** Nút việc chính: trên điện thoại dính đáy màn (nằm trên thanh menu dưới nếu có), từ 640px trở lên thì đứng yên tại chỗ. */
export function StickyAction({ children }: { children: ReactNode }) {
  return <div className="sticky-action">{children}</div>
}
