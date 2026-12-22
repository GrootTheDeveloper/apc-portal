import type { ReactNode } from 'react'

import { useApi } from '../hooks/useApi'
import { SiteStateContext } from '../hooks/useSite'
import { DEFAULT_SITE, type Site } from '../lib/siteText'

/** Đọc thiết lập website cho phần nằm ngoài khung trang công khai (portal, quản trị), để bên trong gọi được `useSite()`. */
export function WithSite({ children }: { children: ReactNode }) {
  const { data } = useApi<Site>('/public/site')
  return <SiteStateContext value={{ site: data ?? DEFAULT_SITE, editing: false }}>{children}</SiteStateContext>
}
