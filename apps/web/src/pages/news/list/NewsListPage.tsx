import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { Eyebrow } from '../../../components/Eyebrow'
import { NewsByline, NewsCard, NewsTag } from '../../../components/NewsCard'
import { NewsCover } from '../../../components/NewsCover'
import { Pagination } from '../../../components/Pagination'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { shortDate, timeLeft, useSiteContext } from '../../../layouts/siteData'
import type { Page } from '../../../lib/api'
import { NEWS_CATEGORIES, type NewsItem, newsTeam } from '../../../lib/content'
import { pastDate } from '../../events/text'

// 1 bài lớn, 3 bài bên cạnh, rồi 3 hàng 3 bài.
const PAGE_SIZE = 13
const PINNED = 'relative z-[2] mx-auto -mt-[62px] grid max-w-container-max overflow-hidden rounded-[20px] bg-ink text-paper md:-mt-[106px] md:min-h-[350px] md:grid-cols-2'

/** Bài đang ghim: thẻ lớn đè lên mép dưới của mảng vàng. */
function PinnedPost({ item }: { item: NewsItem }) {
  const { round } = useSiteContext()
  // Bài mời nộp đơn thì nhắc luôn hạn của đợt đang mở.
  const deadline = round && /đơn|tuyển/i.test(item.title) ? `Hạn ${shortDate(round.closesAt)}, ${timeLeft(round.closesAt)}` : null
  return (
    <article className={PINNED}>
      {deadline && <p className="absolute left-3 top-3 z-[1] rounded-[7px] bg-apc-gold px-2.5 py-1 font-display text-[16px] font-bold leading-[1.1] text-ink md:left-5 md:top-5 md:px-3.5 md:text-[20px]">{deadline}</p>}
      <NewsCover fileId={item.thumbnailUrl} slug={item.slug} eager sizes="(min-width: 768px) 800px, 100vw" className="h-[138px] !rounded-none md:h-0 md:min-h-full" />
      <div className="flex flex-col justify-center px-[18px] pb-5 pt-4 md:px-[38px] md:py-8">
        <p className="mb-2.5 flex gap-[7px]">
          <span className="rounded-[7px] bg-apc-blue-pale px-[9px] py-0.5 text-[14px] font-extrabold text-[#0B4A94]">Đang ghim</span>
          <NewsTag category={item.category} />
        </p>
        <h2 className="font-display text-[26px] font-extrabold leading-[1.05] tracking-[-0.02em] md:text-[clamp(32px,3.4vw,44px)]">{item.title}</h2>
        <p className="mt-3 line-clamp-5 text-[18px] text-[#D3DEEC] max-md:hidden">{item.summary}</p>
        <div className="mt-3.5 flex flex-wrap items-center gap-5 md:mt-[18px]">
          <Link to={`/news/${item.slug}`} className={buttonClass('primary', '!px-5')}>
            Đọc bài này
            <span className="sr-only">: {item.title}</span>
          </Link>
          <span className="text-[15px] max-md:hidden">
            {newsTeam(item)}
            {item.publishedAt && `, ${pastDate({ startAt: item.publishedAt })}`}
            {item.readMinutes && `, đọc ${item.readMinutes} phút`}
          </span>
        </div>
      </div>
    </article>
  )
}

/** Trang tin: bài đang ghim, lọc theo mục, một bài lớn cạnh ba bài nhỏ rồi tới lưới các bài còn lại. */
export function NewsListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get('category') ?? ''
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (category) query.set('category', category)
  const { data, loading, refreshing, error, reload } = useApi<Page<NewsItem> & { pinned?: NewsItem | null }>(`/public/news?${query}`, undefined, { keepPrevious: true })
  const pinned = data?.pinned
  const [lead, ...others] = data?.items ?? []

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(searchParams)
    next.delete('page')
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next)
  }

  const overlap = !!pinned
  return (
    <main>
      <Seo title="Tin tức" description="Thông báo và bài viết của CLB APC." path="/news" />
      <section className={`relative bg-apc-gold px-4 pt-[22px] text-ink md:px-8 md:pt-[46px] ${overlap ? 'pb-[88px] md:pb-[150px]' : 'pb-9 md:pb-14'}`}>
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img alt="" src="/assets/mascot/manh_vang.webp" width={560} height={522} className="pointer-events-none absolute -right-11 -top-4 w-[230px] max-w-none md:-right-[60px] md:-top-[34px] md:w-[480px]" />
        </div>
        <div className="relative mx-auto max-w-container-max">
          <img alt="" src="/assets/mascot/lua_viec.webp" width={276} height={320} className={`pointer-events-none absolute right-0 h-[138px] w-auto md:right-[138px] md:h-[300px] ${overlap ? '-bottom-[26px] md:-bottom-[43px]' : '-bottom-9 md:-bottom-14'}`} />
          <div className="relative max-w-[680px]">
            <Eyebrow className="!text-[15px] text-[#5A3B00]">tin tức</Eyebrow>
            <h1 className="mt-1.5 font-display text-[43px] font-extrabold leading-[1.02] tracking-[-0.025em] md:mt-2 md:text-[76px]">
              Có gì mới
              <br />
              <span className="mt-[0.09em] inline-block rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em] text-paper">ở APC?</span>
            </h1>
            <p className="mt-[13px] max-w-[230px] text-[16.5px] leading-normal md:mt-[18px] md:max-w-[300px] md:text-[19px]">
              <span className="md:hidden">Thông báo và bài viết từ tụi mình.</span>
              <span className="max-md:hidden">Thông báo và bài viết từ tụi mình.</span>
            </p>
          </div>
        </div>
      </section>

      <div className="px-4 md:px-8">
        {pinned && <PinnedPost item={pinned} />}

        <div className="mx-auto max-w-container-max pt-6 md:pt-10">
          <div role="group" aria-label="Lọc theo mục" className="flex flex-wrap gap-2">
            {['', ...NEWS_CATEGORIES].map((option) => (
              <button key={option} type="button" aria-pressed={category === option} onClick={() => update({ category: option })} className={pillClass(category === option) + ' !min-h-11 shrink-0'}>
                {option || 'Tất cả'}
              </button>
            ))}
          </div>

          <div className="mt-5 md:mt-7">
            <AsyncState
              loading={loading}
              error={error}
              refreshing={refreshing}
              empty={!lead}
              emptyText={pinned ? 'Chưa có bài nào khác' : 'Chưa có bài viết nào'}
              emptyNote={category ? `Bạn đang xem mục ${category}.` : 'Khi có bài mới, tụi mình sẽ đăng ở đây.'}
              emptyAction={
                category && (
                  <Button variant="outline" onClick={() => update({ category: '' })}>
                    Xem tất cả bài
                  </Button>
                )
              }
              onRetry={reload}
            >
              {lead && (
                <div className="grid items-start gap-4 sm:gap-7 lg:grid-cols-[1.06fr_1fr] lg:gap-11">
                  <Link to={`/news/${lead.slug}`} className={`news-card block min-w-0 ${pinned ? 'max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_88px] max-sm:items-center max-sm:gap-x-3.5' : ''}`}>
                    <NewsCover
                      fileId={lead.thumbnailUrl}
                      slug={lead.slug}
                      eager
                      sizes={pinned ? '(min-width: 640px) 800px, 88px' : '(min-width: 768px) 800px, 100vw'}
                      className={`h-[206px] md:h-[356px] ${pinned ? 'max-sm:order-last max-sm:h-[88px]' : ''}`}
                    />
                    <div className={`mt-4 ${pinned ? 'max-sm:mt-0' : ''}`}>
                      <NewsTag category={lead.category} />
                      <h2 className={`mt-2 font-display text-[26px] font-extrabold leading-[1.08] tracking-[-0.015em] [overflow-wrap:anywhere] md:text-[34px] ${pinned ? 'max-sm:mt-1.5 max-sm:line-clamp-2 max-sm:text-[18px] max-sm:font-bold max-sm:leading-[1.18]' : ''}`}>
                        {lead.title}
                      </h2>
                      <p className={`mt-2 text-[16px] md:text-[17px] ${pinned ? 'max-sm:hidden' : ''}`}>{lead.summary}</p>
                      <NewsByline item={lead} className={`mt-2.5 ${pinned ? 'max-sm:hidden' : ''}`} />
                    </div>
                  </Link>
                  <div className="grid gap-4 sm:gap-5 md:gap-7">
                    {others.slice(0, 3).map((item) => (
                      <NewsCard key={item.id} item={item} row />
                    ))}
                  </div>
                </div>
              )}
              {others.length > 3 && (
                <div className="mt-4 grid gap-x-[26px] gap-y-4 sm:mt-5 sm:gap-y-5 md:mt-12 md:grid-cols-2 md:gap-y-12 lg:grid-cols-3">
                  {others.slice(3).map((item) => (
                    <NewsCard key={item.id} item={item} />
                  ))}
                </div>
              )}
              {data && data.total > PAGE_SIZE && (
                <div className="mt-12">
                  <Pagination currentPage={page} totalPages={Math.ceil(data.total / PAGE_SIZE)} onPageChange={(next) => update({ page: next > 1 ? String(next) : '' })} />
                </div>
              )}
            </AsyncState>
          </div>
        </div>
      </div>
    </main>
  )
}
