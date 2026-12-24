import { Link } from 'react-router-dom'

import { newsCategoryStyle, type NewsItem, newsTeam } from '../lib/content'
import { pastDate } from '../pages/events/text'
import { NewsCover } from './NewsCover'

export function NewsTag({ category }: { category: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold ${newsCategoryStyle(category).chip}`}>{category}</span>
}

/** Logo APC trong vòng tròn, đứng cạnh tên ban viết bài. */
export function TeamMark({ className }: { className: string }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-paper ${className}`}>
      <span className="mark-stack w-[62%]">
        {['red', 'gold', 'blue'].map((color) => (
          <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
        ))}
      </span>
    </span>
  )
}

/** "Ban Truyền thông · 20/05 · 4 phút đọc" */
export function NewsByline({ item, className = '' }: { item: NewsItem; className?: string }) {
  return (
    <p className={`flex items-center gap-2 text-[15px] text-muted ${className}`}>
      <TeamMark className="h-7 w-7" />
      <span>
        <b className="text-ink">{newsTeam(item)}</b>
        {item.publishedAt && ` · ${pastDate({ startAt: item.publishedAt })}`}
        {item.readMinutes && ` · ${item.readMinutes} phút đọc`}
      </span>
    </p>
  )
}

type NewsCardProps = {
  item: NewsItem
  linkState?: { from: string }
  /** Giữ dạng hàng ngang trên màn rộng. */
  row?: boolean
  sidebar?: boolean
}

/** Thẻ bài viết: ảnh bìa, chuyên mục, tiêu đề, câu mở đầu, ai viết và ngày đăng. Cả thẻ là một link. */
export function NewsCard({ item, linkState, row = false, sidebar = false }: NewsCardProps) {
  return (
    <Link
      to={`/news/${item.slug}`}
      state={linkState}
      className={`news-card group grid min-w-0 grid-cols-[minmax(0,1fr)_88px] items-center gap-x-3.5 sm:grid-cols-[118px_minmax(0,1fr)] ${row ? 'md:grid-cols-[196px_minmax(0,1fr)] md:gap-x-5' : 'md:block'} ${sidebar ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_72px]' : ''}`}
    >
      <NewsCover
        fileId={item.thumbnailUrl}
        slug={item.slug}
        sizes={sidebar ? '(min-width: 1280px) 72px, (min-width: 768px) 33vw, 118px' : '(min-width: 768px) 480px, 118px'}
        className={`h-[88px] max-sm:order-last sm:h-28 ${row ? 'md:h-[148px]' : 'md:h-[200px]'} ${sidebar ? 'xl:order-last xl:h-[72px]' : ''}`}
      />
      <div className={`min-w-0 ${row ? '' : 'md:mt-3.5'} ${sidebar ? 'xl:mt-0' : ''}`}>
        <NewsTag category={item.category} />
        <h3 className={`mt-1.5 font-display text-[18px] font-bold leading-[1.18] [overflow-wrap:anywhere] group-hover:text-apc-red max-sm:line-clamp-2 ${row ? 'md:text-[22px]' : 'md:text-[24px] md:leading-[1.12]'} ${sidebar ? 'xl:line-clamp-2 xl:text-[18px]' : ''}`}>
          {item.title}
        </h3>
        {!row && <p className={`mt-1.5 line-clamp-2 text-muted max-md:hidden ${sidebar ? 'xl:hidden' : ''}`}>{item.summary}</p>}
        {!row && <NewsByline item={item} className={`mt-2.5 max-md:hidden ${sidebar ? 'xl:hidden' : ''}`} />}
        <p className={`mt-1.5 text-[15px] text-muted max-sm:hidden ${row ? '' : 'md:hidden'}`}>
          {newsTeam(item)}
          {item.publishedAt && `, ${pastDate({ startAt: item.publishedAt })}`}
        </p>
      </div>
    </Link>
  )
}
