import type { ReactNode } from 'react'

import { useSite } from '../hooks/useSite'
import type { SitePageKey } from '../lib/siteText'

/** Một mục sửa được của trang công khai: ẩn ở quản trị thì không vẽ. Trong khung sửa thì có thêm dấu để bấm chọn và viền. */
export function SiteSection({ page, name, children }: { page: SitePageKey; name: string; children: ReactNode }) {
  const { site, editing } = useSite()
  if (site.pages[page].hidden.includes(name)) return null
  return editing ? (
    <div className="contents" data-site-section={name}>
      {children}
    </div>
  ) : (
    children
  )
}
