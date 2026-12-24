import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Icon } from '../../../components/Icon'
import { TeamMark } from '../../../components/NewsCard'
import { NewsCover } from '../../../components/NewsCover'
import { PostContent } from '../../../components/PostContent'
import { PostToc } from '../../../components/PostToc'
import { newsTeam } from '../../../lib/content'
import { eventIcon } from '../../../lib/eventVisual'
import { formatDate } from '../../../lib/format'
import { postHeadings } from '../../../lib/postText'

export type Article = {
  slug: string
  title: string
  summary: string
  content: string
  category: string
  thumbnailUrl: string | null
  publishedAt: string | null
  departmentName?: string | null
  readMinutes?: number
  event?: { slug: string; title: string; eventType?: string; startAt: string } | null
}

/** Một bài viết như khách đọc; trang "Xem như khách" của quản trị dùng lại nguyên khối này. */
export function NewsArticle({ item, back, children }: { item: Article; back?: { to: string; label: string }; children?: ReactNode }) {
  // Bài ngắn thì khỏi mục lục.
  const withToc = postHeadings(item.content).length > 1
  const icon = eventIcon(item.event?.eventType ?? '')
  const byline = (
    <div className="flex items-center gap-3">
      <TeamMark className="h-[46px] w-[46px] md:h-14 md:w-14" />
      <p className="min-w-0 leading-[1.35]">
        <b>{newsTeam(item)}</b>
        <span className="block text-[15px]">
          {item.publishedAt ? formatDate(item.publishedAt) : 'Chưa đăng'}
          {item.readMinutes && `, đọc ${item.readMinutes} phút`}
        </span>
      </p>
    </div>
  )
  return (
    <article className="flex flex-col">
      {/* Điện thoại: ảnh bìa đứng yên dưới thanh đầu trang, bài viết là tấm thẻ trượt đè lên. */}
      <div className="sticky top-0 z-0 pt-[72px] sm:contents">
        <div className={`h-[clamp(160px,calc(66vw-72px),248px)] sm:relative sm:z-0 sm:px-4 md:px-8 ${item.thumbnailUrl ? 'sm:-mt-[90px] sm:h-[210px] md:-mt-[150px] md:h-[500px]' : 'sm:hidden'}`}>
          <NewsCover
            fileId={item.thumbnailUrl}
            slug={item.slug}
            eager={!!item.thumbnailUrl}
            sizes="(min-width: 1584px) 1520px, 100vw"
            className={`mx-auto h-full max-w-container-max max-sm:absolute max-sm:inset-0 max-sm:!rounded-none ${item.thumbnailUrl ? (back ? 'below-nav' : '') : '!items-end pb-6 [&>img]:h-[clamp(136px,38vw,224px)]'}`}
          />
        </div>
      </div>
      <header className={`relative bg-apc-gold px-4 pt-2 text-ink max-sm:z-10 max-sm:-mt-6 max-sm:rounded-t-[24px] max-sm:pb-5 sm:order-first md:px-8 md:pt-[18px] ${item.thumbnailUrl ? 'sm:pb-28 md:pb-[196px]' : 'sm:pb-8 md:pb-12'}`}>
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[inherit]">
          <img alt="" src="/assets/mascot/manh_vang.webp" width={560} height={522} className="pointer-events-none absolute -right-11 -top-4 w-[230px] max-w-none md:-right-[60px] md:-top-[34px] md:w-[480px]" />
        </div>
        <div className="relative mx-auto max-w-container-max xl:min-h-[210px]">
          <img alt="" loading="lazy" src="/assets/mascot/song_sach.webp" width={430} height={420} className={`pointer-events-none absolute right-16 h-[236px] w-auto max-lg:hidden ${item.thumbnailUrl ? '-bottom-7' : '-bottom-12'}`} />
          <div className="relative max-w-[820px]">
            {back && (
              <Link data-back to={back.to} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold hover:underline">
                <Icon name="arrow_back" className="text-[20px]" />
                {back.label}
              </Link>
            )}
            <h1 className="mt-2 text-balance font-display text-[30px] font-extrabold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere] md:mt-6 md:text-[56px]">{item.title}</h1>
            <p className="mt-1.5 md:mt-2">
              <span className="inline-block rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em] font-display text-[20px] font-extrabold leading-[1.1] text-paper md:text-[32px]">{item.category}</span>
            </p>
            <div className="mt-3.5 md:mt-5 xl:hidden">{byline}</div>
          </div>
        </div>
      </header>

      <div className="relative bg-paper px-4 pt-4 max-sm:z-10 sm:pt-6 md:px-8 md:pt-11">
        <div className={`mx-auto max-w-container-max lg:grid lg:justify-center ${withToc ? 'lg:grid-cols-[250px_minmax(0,820px)] lg:gap-x-[72px] xl:grid-cols-[minmax(280px,1fr)_minmax(0,72ch)_minmax(280px,1fr)] xl:gap-x-8' : 'lg:grid-cols-[minmax(0,780px)] xl:grid-cols-[minmax(0,780px)_minmax(280px,380px)] xl:justify-between xl:gap-x-12'}`}>
          {withToc && <PostToc key={item.slug} content={item.content} className="mb-4 min-w-0 self-start lg:sticky lg:top-[104px] lg:row-span-2 lg:max-h-[calc(100vh-128px)] lg:overflow-y-auto lg:p-2 xl:row-span-1" />}
          <div className="min-w-0 max-sm:[&_.post-content]:leading-[1.6] max-sm:[&_.post-content>*+*]:mt-3 max-sm:[&_.post-content>h2:not(:first-child)]:mt-6">
            <p className="mb-4 font-display text-[19px] font-semibold leading-[1.4] [overflow-wrap:anywhere] sm:mb-8 md:mb-11 md:text-[26px]">{item.summary}</p>
            <PostContent content={item.content} />
            {item.event && (
              <Link to={`/events/${item.event.slug}`} className="mt-7 flex items-center gap-4 rounded-[20px] bg-apc-blue p-4 pr-5 text-paper hover:bg-apc-blue-deep md:mt-9 md:gap-[22px] md:pl-5 md:pr-[26px]">
                <img alt="" src={icon.src} width={icon.width} height={220} loading="lazy" className="h-[72px] w-[82px] shrink-0 object-contain md:h-24 md:w-[105px]" />
                <span className="min-w-0 flex-1">
                  <span className="block font-code text-[14px] font-bold text-paper md:text-[15px]">
                    <span aria-hidden className="opacity-60">
                      {'// '}
                    </span>
                    bài này kể về buổi
                  </span>
                  <b className="mt-0.5 block font-display text-[19px] font-bold leading-[1.12] md:text-[26px]">
                    {item.event.title}, {formatDate(item.event.startAt)}
                  </b>
                </span>
                <Icon name="arrow_forward" className="text-[26px]" />
              </Link>
            )}
          </div>
          <aside className="min-w-0 self-start max-xl:contents xl:sticky xl:top-[104px] xl:max-h-[calc(100vh-128px)] xl:overflow-y-auto xl:p-2">
            <div className="hidden rounded-[20px] bg-soft p-3 xl:block">{byline}</div>
            {children}
          </aside>
        </div>
      </div>
    </article>
  )
}
