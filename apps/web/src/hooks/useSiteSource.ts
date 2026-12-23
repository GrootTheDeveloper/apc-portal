import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { DEFAULT_SITE, type PageContent, type Site, type SitePageKey } from '../lib/siteText'
import type { AboutData } from '../pages/about/types'
import { useApi } from './useApi'

export type SiteVersion = {
  id: string
  page: SitePageKey
  pageTitle: string
  note: string
  publishedAt: string
  publishedBy: { fullName: string; avatarUrl: string | null } | null
  running: boolean
  updatedAt: string
}

/** Tin nhắn giữa trang sửa website và khung xem trước nằm trong nó, cùng một nguồn. */
export type EditorMessage = { type: 'apc-site-draft'; page: SitePageKey; content: PageContent; section: string | null; /** tên mục, hiện ở góc viền */ label: string }
export type FrameMessage = { type: 'apc-site-ready' } | { type: 'apc-site-section'; section: string }

const CACHE = 'apc-site'
const cached = (): Site | undefined => {
  try {
    const site = JSON.parse(localStorage.getItem(CACHE) ?? 'null') as Site | null
    return site?.pages?.home && site.settings ? site : undefined
  } catch {
    return undefined
  }
}

/**
 * Nội dung website cho khung trang công khai. `?preview=draft` xem bản nháp, `?preview=<id>` xem một bản cũ, `?preview=edit` là khung
 * trong trang sửa: nhận từng chữ đang gõ qua tin nhắn. Đi sang trang khác vẫn giữ chế độ xem cho tới khi vào khu có khung riêng.
 */
export function useSiteSource(ownFrame: boolean) {
  const param = new URLSearchParams(useLocation().search).get('preview')
  const [mode, setMode] = useState(param)
  if (param && param !== mode) setMode(param)
  if (ownFrame && mode) setMode(null)
  const editing = mode === 'edit' && window.parent !== window

  const live = useApi<Site>(ownFrame || mode ? null : '/public/site')
  const drafted = useApi<Site & { about?: Partial<AboutData> }>(ownFrame ? null : mode === 'draft' || mode === 'edit' ? '/admin/website/preview' : null)
  const old = useApi<{ version: SiteVersion; site: Site }>(ownFrame || !mode || mode === 'draft' || mode === 'edit' ? null : `/admin/website/versions/${encodeURIComponent(mode)}`)
  const [typing, setTyping] = useState<EditorMessage | null>(null)
  // Lời lần trước dùng ngay lúc mở trang, để khách quen không thấy lời mặc định chớp qua.
  const [remembered] = useState(cached)

  useEffect(() => {
    if (!live.data) return
    try {
      localStorage.setItem(CACHE, JSON.stringify(live.data))
    } catch {
      // Trình duyệt không cho lưu thì lần sau tải lại như thường.
    }
  }, [live.data])

  useEffect(() => {
    if (!editing) return
    const post = (message: FrameMessage) => window.parent.postMessage(message, window.location.origin)
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== window.parent) return
      if ((event.data as EditorMessage | null)?.type === 'apc-site-draft') setTyping(event.data as EditorMessage)
    }
    // Trong khung sửa, bấm vào đâu cũng là chọn mục, không đi sang trang khác.
    function onClick(event: MouseEvent) {
      const target = event.target as Element
      if (target.closest('a, button[type="submit"]')) event.preventDefault()
      const section = target.closest<HTMLElement>('[data-site-section]')?.dataset.siteSection
      if (section) post({ type: 'apc-site-section', section })
    }
    window.addEventListener('message', onMessage)
    document.addEventListener('click', onClick, true)
    post({ type: 'apc-site-ready' })
    return () => {
      window.removeEventListener('message', onMessage)
      document.removeEventListener('click', onClick, true)
    }
  }, [editing])

  const section = editing ? (typing?.section ?? null) : null
  const label = typing?.label ?? ''
  useEffect(() => {
    if (!section) return
    const element = document.querySelector(`[data-site-section="${CSS.escape(section)}"]`)
    element?.setAttribute('data-on', label)
    // Mục cao gần bằng khung thì canh mép trên, để thấy tên mục và phần đầu.
    const target = element?.firstElementChild
    target?.scrollIntoView({ block: target.clientHeight > window.innerHeight - 160 ? 'start' : 'center', behavior: 'smooth' })
    return () => element?.removeAttribute('data-on')
  }, [section, label])

  const base = (mode ? (drafted.data ?? old.data?.site) : (live.data ?? remembered)) ?? DEFAULT_SITE
  const site: Site = editing && typing ? { ...base, pages: { ...base.pages, [typing.page]: typing.content } } : base
  return {
    state: { site, editing },
    /** Thiết lập đang sửa dở (tên, liên hệ, người phụ trách), đè lên `/public/about` khi xem bản nháp. */
    about: drafted.data?.about,
    preview: mode && !editing ? { mode, version: old.data?.version, error: drafted.error ?? old.error } : null,
  }
}
