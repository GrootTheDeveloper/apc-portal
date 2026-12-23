import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Icon } from '../../../components/Icon'
import { TeamMark } from '../../../components/NewsCard'
import { PostContent } from '../../../components/PostContent'
import { PostToc } from '../../../components/PostToc'
import { newsTeam } from '../../../lib/content'
import { eventIcon } from '../../../lib/eventVisual'
import { formatDate } from '../../../lib/format'
import { uploadedImage } from '../../../lib/image'
import { postHeadings } from '../../../lib/postText'

export type Article = {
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
  return (
    <article>
      <header className={`relative bg-apc-gold px-4 pt-2 text-ink md:px-8 md:pt-[18px] ${item.thumbnailUrl ? 'pb-28 md:pb-[196px]' : 'pb-8 md:pb-12'}`}>
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img alt="" src="/assets/mascot/manh_vang.webp" width={560} height={522} className="pointer-events-none absolute -right-11 -top-4 w-[230px] max-w-none md:-right-[60px] md:-top-[34px] md:w-[480px]" />
        </div>
        <div className="relative mx-auto max-w-container-max">
          <img alt="" src="/assets/mascot/song_sach.webp" width={430} height={420} className={`pointer-events-none absolute right-16 h-[236px] w-auto max-lg:hidden ${item.thumbnailUrl ? '-bottom-7' : '-bottom-12'}`} />
          <div className="relative max-w-[820px]">
            {back && (
              <Link to={back.to} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold hover:underline">
                <Icon name="arrow_back" className="text-[20px]" />
                {back.label}
              </Link>
            )}
            <h1 className="mt-2 text-balance font-display text-[30px] font-extrabold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere] md:mt-6 md:text-[56px]">{item.title}</h1>
            <p className="mt-1.5 md:mt-2">
              <span className="inline-block rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em] font-display text-[20px] font-extrabold leading-[1.1] text-paper md:text-[32px]">{item.category}</span>
            </p>
            <div className="mt-3.5 flex items-center gap-3 md:mt-5">
              <TeamMark className="h-[46px] w-[46px] md:h-14 md:w-14" />
              <p className="leading-[1.35]">
                <b>{newsTeam(item)}</b>
                <span className="block text-[15px]">
                  {item.publishedAt ? formatDate(item.publishedAt) : 'Chưa đăng'}
                  {item.readMinutes && `, đọc ${item.readMinutes} phút`}
                </span>
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="relative px-4 md:px-8">
        {item.thumbnailUrl && (
          <img alt="" width={1456} height={500} {...uploadedImage(`/api/public/files/${item.thumbnailUrl}`, '(min-width: 1520px) 1456px, 100vw')} className="mx-auto -mt-[90px] h-[210px] w-full max-w-[calc(1520px-64px)] rounded-[20px] bg-soft object-cover object-[50%_40%] md:-mt-[150px] md:h-[500px]" />
        )}
        <div className={withToc ? 'mx-auto mt-6 max-w-container-max md:mt-11 lg:grid lg:grid-cols-[250px_minmax(0,820px)] lg:justify-center lg:gap-x-[72px] xl:gap-x-[110px]' : 'mx-auto mt-6 max-w-[780px] md:mt-11'}>
          {withToc && <PostToc content={item.content} className="sticky top-[104px] self-start pt-2 max-lg:hidden" />}
          <div className="min-w-0">
            <p className="mb-8 font-display text-[19px] font-semibold leading-[1.4] [overflow-wrap:anywhere] md:mb-11 md:text-[26px]">{item.summary}</p>
            <PostContent content={item.content} />
            {item.event && (
              <Link to={`/events/${item.event.slug}`} className="mt-7 flex items-center gap-4 rounded-[20px] bg-apc-blue p-4 pr-5 text-paper hover:bg-apc-blue-deep md:mt-9 md:gap-[22px] md:pl-5 md:pr-[26px]">
                <img alt="" src={icon.src} width={icon.width} height={220} loading="lazy" className="h-[72px] w-[82px] shrink-0 object-contain md:h-24 md:w-[105px]" />
                <span className="min-w-0 flex-1">
                  <span className="block font-code text-[14px] font-bold text-apc-gold-soft md:text-[15px]">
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
            {children}
          </div>
        </div>
      </div>
    </article>
  )
}
