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

/** Ba bài khác: cuối bài, hoặc cột phải trên màn rộng. */
function MoreNews({ slug }: { slug: string }) {
  const { data, loading, error, reload } = useApi<Page<NewsItem> & { pinned?: NewsItem | null }>('/public/news?pageSize=4')
  const items = [...(data?.items ?? []), ...(data?.pinned ? [data.pinned] : [])].filter((item) => item.slug !== slug).slice(0, 3)
  return (
    <section aria-labelledby="more-news" className="col-span-full pt-8 md:pt-16 xl:pt-7">
      <div className="mx-auto max-w-container-max">
        <div className="mb-4 flex items-end justify-between gap-5 md:mb-6 xl:mb-4">
          <h2 id="more-news" className="font-display text-[27px] font-extrabold leading-[1.04] tracking-[-0.02em] md:text-[44px] xl:text-[24px]">
            Đọc tiếp <span className="text-apc-red">bài khác</span>
          </h2>
          <Link to="/news" className="inline-flex min-h-11 items-center whitespace-nowrap text-[17px] font-extrabold text-apc-red underline underline-offset-4 max-md:hidden xl:hidden">
            Về Tin tức →
          </Link>
        </div>
        <AsyncState compact loading={loading} error={error} empty={items.length === 0} emptyText="Hiện chưa có bài nào khác để đọc." onRetry={reload}>
          <div className="grid gap-x-[26px] gap-y-4 md:grid-cols-3 xl:grid-cols-1">
            {items.map((item) => (
              <NewsCard key={item.id} item={item} sidebar />
            ))}
          </div>
        </AsyncState>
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

  if (!item)
    return (
      <main>
        <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
          {null}
        </AsyncState>
      </main>
    )

  return (
    <main className="max-sm:-mt-[72px]">
      <Seo title={item.metaTitle || item.title} description={item.metaDescription || item.summary} path={`/news/${slug}`} />
      <NewsArticle item={item} back={from ? { to: from, label: 'Kết quả tìm kiếm' } : { to: '/news', label: 'Tin tức' }}>
        <div className="mt-6 flex items-center justify-between gap-6 md:mt-[30px] xl:mt-4 xl:[&>div]:flex-wrap">
          <p className="font-display text-[22px] font-bold leading-[1.12] max-md:hidden xl:hidden">Gửi bài này cho bạn bè cùng đọc</p>
          <ShareButtons title={item.title} path={`/news/${slug}`} />
        </div>
        <MoreNews slug={slug} />
      </NewsArticle>
    </main>
  )
}
