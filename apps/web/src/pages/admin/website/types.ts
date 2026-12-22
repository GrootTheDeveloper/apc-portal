import type { SiteVersion } from '../../../hooks/useSiteSource'
import type { PageContent, SitePageKey } from '../../../lib/siteText'

export const WEBSITE = '/admin/website'

export type Change = { title: string; note: string }
export type PageState = { key: SitePageKey | 'settings'; title: string; changes: Change[]; updatedAt: string | null }
export type WebsiteOverview = { pages: PageState[]; versions: Omit<SiteVersion, 'updatedAt'>[] }

export type SiteField = { key: string; label: string; kind: 'line' | 'text' | 'image'; max: number; blank?: true }
export type SiteSectionInfo = { key: string; title: string; fields: SiteField[] }
export type PageDetail = PageContent & { key: SitePageKey; title: string; sections: SiteSectionInfo[]; changes: Change[]; updatedAt: string | null }

export type Settings = {
  name: string
  description: string
  fanpage: string
  contactEmail: string
  place: string
  office: string
  foundedYear: number | null
  umtojUrl: string
  logo: string
  zaloUrl: string
  fanpageOwnerId: string
  fanpageBackupId: string
  dataOwnerId: string
  dataBackupId: string
  shareTitle: string
  shareText: string
  shareImage: string
  indexable: boolean
}
export type SettingsDetail = { values: Settings; changes: Change[]; updatedAt: string | null; people: { id: string; fullName: string; named: boolean }[] }

/**
 * Nội dung gửi lên từ những gì đang gõ: ô trùng lời mặc định, hoặc để trắng mà không được trống, thì bỏ ra để web dùng lời mặc định.
 */
export function contentOf(typed: Record<string, string>, hidden: string[], sections: SiteSectionInfo[], defaults: Record<string, string>): PageContent {
  const text: Record<string, string> = {}
  for (const section of sections) {
    for (const field of section.fields) {
      const key = `${section.key}.${field.key}`
      const value = typed[key]?.trim()
      if (value === undefined || value === (defaults[key] ?? '') || (value === '' && !field.blank)) continue
      text[key] = value
    }
  }
  return { hidden, text }
}

export const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((item) => item !== key) : [...list, key])
