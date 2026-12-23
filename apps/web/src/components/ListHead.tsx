import type { ReactNode } from 'react'

import { StickyAction } from './StickyAction'

type ListHeadProps = {
  /** hàng một, bên trái: `<SubTabs>`; trang không có tab cấp hai thì đặt nhóm viên lọc ở đây */
  tabs?: ReactNode
  /** hàng một, bên phải: ô năm */
  extra?: ReactNode
  /** nút đỏ duy nhất của trang; điện thoại thì dính đáy màn */
  action?: ReactNode
  /** nút ba chấm `<ActionMenu compact>`, đứng sau nút đỏ */
  more?: ReactNode
  /** hàng hai: ô tìm, viên lọc, ô chọn */
  children?: ReactNode
}

/** Hai hàng đầu của mọi trang danh sách ở quản trị. */
export function ListHead({ tabs, extra, action, more, children }: ListHeadProps) {
  return (
    <div className="list-head">
      <div className="list-head-row">
        {/* Điện thoại: nội dung hai bên xếp chung một dòng chảy, không giành chỗ của nhau. */}
        <div className="min-w-0 max-w-full grow max-sm:contents sm:shrink-0">{tabs}</div>
        {extra && <div className="flex flex-wrap items-center gap-2">{extra}</div>}
        {action && <StickyAction>{action}</StickyAction>}
        {more}
      </div>
      {children && <div className="list-head-row">{children}</div>}
    </div>
  )
}
