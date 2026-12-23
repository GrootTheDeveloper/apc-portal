// Thẻ SEO cho trang chi tiết (SEO-01, CMS-04): title, description, canonical, Open Graph.
// Không dùng thư viện ngoài (react-helmet-async chưa có trong danh sách đã duyệt), chỉnh thẳng <head> trong useEffect.

import { useEffect } from 'react'

export interface SeoProps {
  /** Tiêu đề trang, tự thêm "— CLB APC" phía sau */
  title: string
  /** `title` đã là tên đầy đủ, không nối thêm tên CLB */
  fullTitle?: boolean
  /** Mô tả ngắn cho description và og:description */
  description?: string | null
  /** Đường dẫn trang, vd. `/news/abc` (tự ghép origin cho canonical và og:url) */
  path: string
  /** Ảnh cho og:image, tương đối hoặc tuyệt đối */
  imageUrl?: string | null
  /** Nội dung thẻ robots cho trang riêng tư (form, tra cứu, đăng nhập, portal, admin): vd. "noindex, nofollow" (Sitemap §16) */
  robots?: string
}

const SITE_NAME = 'CLB APC'

function addTag(tag: 'meta' | 'link', attrs: Record<string, string>) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  document.head.appendChild(el)
  return el
}

// Tiêu đề của mọi trang đang mở, trang mở sau nằm cuối: modal chi tiết đè lên danh sách, đóng lại thì về tên danh sách.
const open: { title: string; description?: string }[] = []
const descriptionTag = () => document.head.querySelector('meta[name="description"]')
const base = typeof document === 'undefined' ? undefined : { title: document.title, description: descriptionTag()?.getAttribute('content') ?? '' }

function show(entry: (typeof open)[number]) {
  const apply = () => {
    document.title = open.at(-1)?.title ?? base?.title ?? ''
    // index.html luôn có sẵn <meta name="description">: sửa rồi trả lại, không tạo thẻ trùng.
    descriptionTag()?.setAttribute('content', open.findLast((item) => item.description !== undefined)?.description ?? base?.description ?? '')
  }
  open.push(entry)
  apply()
  return () => {
    open.splice(open.indexOf(entry), 1)
    apply()
  }
}

/** Chỉ đặt tên tab, cho trang không cần thẻ chia sẻ. Trang portal, quản trị đã có sẵn tên theo menu (routes.tsx). */
export function PageTitle({ title }: { title: string }) {
  useEffect(() => show({ title: `${title} — ${SITE_NAME}` }), [title])
  return null
}

/**
 * Đặt thẻ <head> cho trang đang xem; rời trang thì trả <head> về như cũ để trang sau không mang thẻ của bài trước.
 *   <Seo title={item.metaTitle || item.title} description={item.metaDescription || item.summary}
 *        path={`/news/${slug}`} imageUrl={item.thumbnailUrl} />
 */
export function Seo({ title, fullTitle: whole = false, description, path, imageUrl, robots }: SeoProps) {
  useEffect(() => {
    const fullTitle = whole ? title : `${title} — ${SITE_NAME}`
    const url = new URL(path, window.location.origin).href
    const desc = description ?? ''
    const hide = show({ title: fullTitle, description: desc })
    const added = [
      addTag('link', { rel: 'canonical', href: url }),
      addTag('meta', { property: 'og:title', content: fullTitle }),
      addTag('meta', { property: 'og:description', content: desc }),
      addTag('meta', { property: 'og:type', content: 'article' }),
      addTag('meta', { property: 'og:url', content: url }),
      addTag('meta', { property: 'og:site_name', content: SITE_NAME }),
      ...(imageUrl ? [addTag('meta', { property: 'og:image', content: new URL(imageUrl, window.location.origin).href })] : []),
      ...(robots ? [addTag('meta', { name: 'robots', content: robots })] : []),
    ]

    return () => {
      hide()
      for (const el of added) el.remove()
    }
  }, [title, whole, description, path, imageUrl, robots])

  return null
}
