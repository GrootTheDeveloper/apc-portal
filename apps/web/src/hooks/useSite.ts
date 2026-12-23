import { createContext, useContext } from 'react'

import { DEFAULT_SITE, type Site, SITE_TEXT, type SitePageKey } from '../lib/siteText'

/** `editing`: đang nằm trong khung của trang sửa website, bấm vào mục nào là chọn mục đó. */
export type SiteState = { site: Site; editing: boolean }

export const SiteStateContext = createContext<SiteState>({ site: DEFAULT_SITE, editing: false })

export const useSite = () => useContext(SiteStateContext)

/** Lời của một trang: ô nào chưa sửa thì dùng lời mặc định. `own` là lời đã sửa, chưa sửa thì undefined. */
export function useSiteText(page: SitePageKey) {
  const { text } = useSite().site.pages[page]
  const read = (key: string) => text[key] ?? SITE_TEXT[page][key] ?? ''
  return Object.assign(read, { own: (key: string) => text[key] })
}
