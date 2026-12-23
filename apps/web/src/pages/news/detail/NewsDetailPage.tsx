import { Link, useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { NewsCard } from '../../../components/NewsCard'
import { Seo } from '../../../components/Seo'
import { ShareButtons } from '../../../components/ShareButtons'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import type { NewsDetailItem, NewsItem } from '../../../lib/content'
import { NotFound } from '../../NotFound'
import { NewsArticle } from './NewsArticle'

/** Ba bài khác ở cuối bài; đang tải, lỗi hay chưa có bài nào khác thì không hiện. */
function MoreNews({ slug }: { slug: string }) {
  const { data } = useApi<Page<NewsItem> & { pinned?: NewsItem | null }>('/public/news?pageSize=4')
  const items = [...(data?.items ?? []), ...(data?.pinned ? [data.pinned] : [])].filter((item) => item.slug !== slug).slice(0, 3)
  if (items.length === 0) return null
  return (
    <section aria-labelledby="more-news" className="px-4 pt-10 md:px-8 md:pt-16">
      <div className="mx-auto max-w-container-max">
        <div className="mb-4 flex items-end justify-between gap-5 md:mb-6">
          <h2 id="more-news" className="font-display text-[27px] font-extrabold leading-[1.04] tracking-[-0.02em] md:text-[44px]">
            Đọc tiếp <span className="text-apc-red">bài khác</span>
          </h2>
          <Link to="/news" className="inline-flex min-h-11 items-center whitespace-nowrap text-[17px] font-extrabold text-apc-red underline underline-offset-4 max-md:hidden">
            Về Tin tức →
          </Link>
        </div>
        <div className="grid gap-x-[26px] gap-y-5 md:grid-cols-3">
          {items.map((item) => (
            <NewsCard key={item.id} item={item} />
          ))}
        </div>
      </div>
    </section>
  )
}

/** Trang đọc một bài. */
export function NewsDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const from = (useLocation().state as { from?: string } | null)?.from
  const { data: item, loading, error, reload } = useApi<NewsDetailItem>(slug ? `/public/news/${slug}` : null)

  // Bài không tồn tại, nháp, đã cất hay nội bộ đều trả 404 (docs/02 §12)
  if (!slug || error?.status === 404) return <NotFound />

  return (
    <main>
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
        {item && (
          <>
            {/* metaTitle/metaDescription để trống thì dùng tiêu đề/câu mở đầu */}
            <Seo
              title={item.metaTitle || item.title}
              description={item.metaDescription || item.summary}
              path={`/news/${slug}`}
              imageUrl={item.thumbnailUrl ? `/api/public/files/${item.thumbnailUrl}` : null}
            />
            <NewsArticle item={item} back={from ? { to: from, label: 'Kết quả tìm kiếm' } : { to: '/news', label: 'Tin tức' }}>
              <div className="mt-6 flex items-center justify-between gap-6 md:mt-[30px]">
                <p className="font-display text-[22px] font-bold leading-[1.12] max-md:hidden">Nếu thấy bài viết hay, bạn gửi cho bạn bè cùng đọc nhé.</p>
                <ShareButtons title={item.title} path={`/news/${slug}`} />
              </div>
            </NewsArticle>
            <MoreNews slug={slug} />
          </>
        )}
      </AsyncState>
    </main>
  )
}
