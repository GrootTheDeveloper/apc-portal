import { z } from 'zod'

import type { AppConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { publicPost } from '../content/service.js'
import { escapeHtml } from '../email/layout.js'
import { publicVisible } from '../events/service.js'
import { shareSettings } from '../website/settings.js'

// Thẻ xem trước khi dán link (SEO-01). Zalo, Facebook đọc HTML mà không chạy JavaScript, nên Nginx của web chèn đoạn này vào
// <head> của mọi trang (apps/web/nginx.conf). Tên tab, mô tả cho máy tìm kiếm và robots vẫn do <Seo> của web đặt.

const SITE_NAME = 'CLB APC'
const DEFAULT_IMAGE = '/assets/home/photos/hero.jpg'

type Card = { title: string; description?: string; image?: string | null }

/** Trang không đổi theo dữ liệu: cùng chữ với <Seo> của trang đó. */
const PAGES: Record<string, Card> = {
  '/about': { title: 'Giới thiệu' },
  '/about/years': { title: 'APC qua các năm', description: 'Hành trình từ GDSC-UMT đến APC: mỗi năm ai điều hành, có những gì đáng nhớ.' },
  '/contests': { title: 'APC Contest', description: 'Cuộc thi lập trình cá nhân của CLB APC. Bạn làm được tới đâu sẽ có điểm tới đó.' },
  '/events': { title: 'Sự kiện', description: 'Workshop, tech talk, training, giao lưu và cuộc thi của CLB APC. Sinh viên UMT nào cũng có thể tham gia.' },
  '/news': { title: 'Tin tức', description: 'Chuyện trong nhà, chuyện nghề và những điều tụi mình vừa học được ở APC.' },
  '/people': { title: 'Gương mặt APC', description: 'Những người làm nên CLB Lập trình Ứng dụng: Ban Chủ nhiệm, các ban và những người đi trước.' },
  '/privacy': { title: 'Quyền riêng tư', description: 'APC giữ thông tin gì của bạn, để làm gì, giữ bao lâu và bạn có những quyền gì.' },
  '/projects': { title: 'Dự án', description: 'Mỗi dự án bắt đầu từ ý tưởng của một bạn, khi hoàn thiện thì có người dùng thật.' },
  '/recruitment': { title: 'Gia nhập APC', description: 'Vào APC với tụi mình: các mốc của đợt tuyển, bốn ban đang tìm bạn và cách nộp đơn.' },
  '/recruitment/remind': { title: 'Nhắc mình khi mở đợt tuyển', description: 'Để lại tên và số Zalo, khi mở đợt tuyển mới APC sẽ nhắn bạn.' },
}

const uploaded = (fileId: string | null) => fileId && `/api/public/files/${fileId}`

async function eventCard(slug: string): Promise<Card | null> {
  const event = await db.event.findFirst({ where: { slug, ...publicVisible }, select: { title: true, summary: true, description: true, coverImageUrl: true } })
  return event && { title: event.title, description: event.summary || event.description, image: event.coverImageUrl }
}

/** Trang chi tiết; nội dung nháp, nội bộ hay đã cất thì như không có. */
const DETAILS: Record<string, (slug: string) => Promise<Card | null>> = {
  contests: eventCard,
  events: eventCard,
  async news(slug) {
    const post = await db.post.findFirst({ where: { slug, ...publicPost }, select: { title: true, summary: true, metaTitle: true, metaDescription: true, thumbnailUrl: true } })
    return post && { title: post.metaTitle || post.title, description: post.metaDescription || post.summary, image: uploaded(post.thumbnailUrl) }
  },
  async projects(slug) {
    const project = await db.project.findFirst({ where: { slug, status: 'PUBLISHED' }, select: { title: true, summary: true, description: true, thumbnailUrl: true } })
    return project && { title: project.title, description: project.summary || project.description, image: uploaded(project.thumbnailUrl) }
  },
  recruitment: (slug) => db.recruitmentRound.findFirst({ where: { slug, status: { in: ['OPEN', 'CLOSED'] } }, select: { title: true, description: true } }),
}

function short(text: string) {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length <= 200 ? line : `${line.slice(0, 199).replace(/\s\S*$/, '')}…`
}

/** Nginx chỉ gửi đường dẫn của trang công khai; trang khác để trống và nhận thẻ chung. */
const querySchema = z.object({ path: z.string().max(300).regex(/^\/([a-z0-9-]+(\/[a-z0-9-]+)?)?$/).catch('') })

export async function buildPageHead(config: AppConfig, rawQuery: unknown): Promise<string> {
  const { path } = querySchema.parse(rawQuery)
  const [, section = '', slug] = path.split('/')
  const [site, page] = await Promise.all([shareSettings(), PAGES[path] ?? (slug ? (DETAILS[section]?.(slug) ?? null) : null)])

  const base = config.WEB_URL.replace(/\/$/, '')
  const image = page?.image || site.shareImage || DEFAULT_IMAGE
  const tags = {
    'og:site_name': SITE_NAME,
    'og:type': 'website',
    'og:title': page ? `${page.title} — ${SITE_NAME}` : site.shareTitle,
    'og:description': short(page?.description || site.shareText),
    'og:image': base + image + (image.startsWith('/api/') ? '/share.jpg' : ''),
    ...((page || path === '/') && { 'og:url': base + path }),
  }
  return Object.entries(tags).map(([property, content]) => `<meta property="${property}" content="${escapeHtml(content)}">`).join('\n')
}
