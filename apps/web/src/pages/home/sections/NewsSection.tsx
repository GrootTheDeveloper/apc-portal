import { type CSSProperties, useState } from 'react'
import { Link } from 'react-router-dom'

import { useSiteText } from '../../../hooks/useSite'
import { newsCategoryStyle, type NewsItem } from '../../../lib/content'
import { formatDate } from '../../../lib/format'
import { uploadedImage } from '../../../lib/image'

/** Bài đăng trong hai tuần gần đây mới gắn nhãn "mới". */
const isFresh = (publishedAt: string | null) => !!publishedAt && Date.now() - new Date(publishedAt).getTime() < 14 * 86_400_000

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** Ảnh bìa của tin mới nhất; bài chưa có ảnh, hoặc ảnh không mở được, thì linh vật trên nền màu của chuyên mục. */
function Cover({ item, field }: { item: NewsItem; field: string }) {
  const [failed, setFailed] = useState(false)
  const photo = failed ? null : item.thumbnailUrl
  return (
    <div className={`photo mt-3 h-[168px] max-sm:order-first max-sm:mt-0 max-sm:!rounded-none lg:h-[clamp(168px,24vh,240px)] ${photo ? 'bg-soft' : `grid place-items-center ${field}`}`}>
      {photo ? (
        <img alt="" loading="lazy" {...uploadedImage(`/api/public/files/${photo}`, '(min-width: 1024px) 800px, 100vw')} width={800} height={240} className="h-full" onError={() => setFailed(true)} />
      ) : (
        <img alt="" loading="lazy" src="/assets/mascot/nang_laptop.webp" width={206} height={320} className="h-[155px] !w-auto" />
      )}
    </div>
  )
}

/** Ba tin mới nhất. Đang tải, lỗi hoặc chưa có bài công bố thì ẩn cả khối (FLOW-01, QĐ-4). */
export function NewsSection({ items = [] }: { items?: NewsItem[] }) {
  const t = useSiteText('home')
  if (items.length === 0) return null

  return (
    <section className="screen flex items-center bg-paper px-4 py-[42px] lg:py-[clamp(40px,8vh,96px)] md:px-8">
      <div className="mx-auto grid w-full max-w-container-max lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:grid-rows-[1fr_1fr] lg:gap-x-16">
        <div className="lg:self-end">
          <p data-rv className="font-code text-[16px] font-bold text-apc-blue">
            <span aria-hidden className="opacity-60">
              {'$ '}
            </span>
            git log news/
          </p>
          <h2
            data-rv
            className="mt-2 font-display text-[clamp(36px,min(4.4vw,8vh),68px)] font-extrabold leading-[1.05] tracking-[-0.02em]"
            style={delay(60)}
          >
            {t('news.title')} <span className="text-apc-red">{t('news.mark')}</span>
          </h2>
          <p data-rv className="mt-3 max-w-[38ch] text-[18px] leading-normal max-lg:hidden" style={delay(120)}>
            {t('news.text')}
          </p>
        </div>

        <ol className="git-log swipe-row relative mt-4 grid grid-cols-[minmax(0,1fr)] gap-[22px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-center">
          {items.map((item, index) => {
            const color = newsCategoryStyle(item.category)
            const lead = index === 0
            return (
              <li key={item.slug} data-rv className="relative sm:pl-10" style={delay(160 + index * 100)}>
                <span aria-hidden className={`git-dot absolute left-0 top-[3px] h-5 w-5 max-sm:hidden rounded-full border-[3px] border-paper ${color.dot}`} />
                <article className="group relative max-sm:flex max-sm:h-full max-sm:flex-col max-sm:overflow-hidden max-sm:rounded-[20px] max-sm:bg-soft max-sm:pb-4">
                  <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-code max-sm:px-4 max-sm:pt-3 text-[14px] font-bold">
                    {item.publishedAt && <span className="text-muted">{formatDate(item.publishedAt)}</span>}
                    <span className={color.label}>{item.category}</span>
                    {isFresh(item.publishedAt) && <span className="rounded-md bg-apc-gold px-2 py-px text-[13px] text-ink">mới</span>}
                  </p>
                  <h3
                    className={`mt-0.5 font-display font-extrabold leading-[1.08] transition-colors group-hover:text-apc-red max-sm:px-4 max-sm:!text-[22px] ${
                      lead ? 'text-[clamp(26px,2.7vw,40px)]' : 'text-[clamp(20px,1.9vw,26px)]'
                    }`}
                  >
                    <Link className="after:absolute after:inset-0 after:content-['']" to={`/news/${item.slug}`}>
                      {item.title}
                    </Link>
                  </h3>
                  <div className={`max-sm:contents ${lead ? '' : 'sm:hidden'}`}>
                    <p className="mt-1 line-clamp-2 max-w-[70ch] text-muted max-sm:mx-4">{item.summary}</p>
                    <Cover item={item} field={color.dot} />
                  </div>
                </article>
              </li>
            )
          })}
        </ol>

        <Link
          data-rv
          className="mt-4 inline-flex min-h-11 items-center justify-self-start text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep lg:self-start"
          style={delay(180)}
          to="/news"
        >
          Đọc thêm tin tức →
        </Link>
      </div>
    </section>
  )
}
