import type { ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { FacePhoto } from '../../components/FacePhoto'
import { type FormGuide, FormScreen } from '../../components/FormScreen'
import { Icon } from '../../components/Icon'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { SiteSearch } from '../../layouts/SiteSearch'
import type { NewsItem, ProjectItem } from '../../lib/content'
import { departmentLook } from '../../lib/departmentLook'
import { eventIcon } from '../../lib/eventVisual'
import { formatDate, formatTime } from '../../lib/format'
import { daysUntil } from '../../lib/vnTime'
import { capitalize, weekdayDate } from '../../lib/when'
import type { EventListItem } from '../events/types'
import { type People, plainDepartment } from '../people/types'
import { fold, matchPages } from './sitePages'

type SearchResponse = { news: NewsItem[]; events: EventListItem[]; projects: ProjectItem[] }
type Row = { key: string; to: string; title: string; note: string; picture?: ReactNode }

const SHOWN_PEOPLE = 10
const searchGuide: FormGuide = {
  tone: 'blue',
  mascot: 'nang_laptop',
  title: 'Bạn muốn tìm gì?',
  tips: [
    'Bạn gõ tên sự kiện, bài viết, dự án, ban hoặc thành viên rồi nhấn Enter để tìm.',
    'Bạn có thể gõ không dấu, chẳng hạn “chuyen mon” để tìm Ban Chuyên môn.',
  ],
}
const suggestions = [
  { to: '/events', label: 'Sự kiện', icon: 'event' },
  { to: '/news', label: 'Tin tức', icon: 'article' },
  { to: '/projects', label: 'Dự án', icon: 'code' },
  { to: '/people', label: 'Gương mặt', icon: 'groups' },
  { to: '/recruitment', label: 'Gia nhập', icon: 'person_add' },
]

const roundClass = 'h-[46px] w-[46px] shrink-0 overflow-hidden rounded-full bg-apc-blue-pale'

/** "Thứ Sáu 25/12, 19:00, Phòng 501"; buổi đã qua thì ghi đủ ngày. */
function eventNote({ startAt, status, location, isOnline }: EventListItem) {
  const when = daysUntil(startAt) < 0 ? formatDate(startAt) : `${capitalize(weekdayDate(startAt))}, ${formatTime(startAt)}`
  return [status === 'CANCELLED' && 'Đã hủy', when, location ?? (isOnline && 'Online')].filter(Boolean).join(', ')
}

/** Ban và người khớp tên, không phân biệt dấu. Danh sách công khai chỉ có người đã đồng ý. */
function matchPeople({ board, advisors = [], departments, alumni }: People, query: string): Row[] {
  const hit = (name: string) => fold(name).includes(fold(query))
  const faces = [
    ...board.map((face) => ({ ...face, note: face.title ?? 'Ban Chủ nhiệm' })),
    ...advisors.map((face) => ({ ...face, note: face.title ?? 'Ban Cố vấn' })),
    ...departments.flatMap(({ name, items }) => items.map((face) => ({ ...face, note: [face.title, name].filter(Boolean).join(', ') }))),
    ...alumni.map((face) => ({ ...face, note: face.title ?? 'Cựu thành viên' })),
  ]
  return [
    ...departments
      .filter(({ name }) => hit(name))
      .map(({ code, name, description, memberCount }, index) => ({
        key: code,
        to: `/people?ban=${encodeURIComponent(code)}`,
        title: /^(ban|cả nhà) /i.test(name) ? name : `Ban ${plainDepartment(name)}`,
        note: [`${memberCount} bạn`, description && description.charAt(0).toLowerCase() + description.slice(1)].filter(Boolean).join(', '),
        picture: (
          <span className={roundClass}>
            <img alt="" src={`/assets/mascot/${departmentLook(code, index).image}.webp`} className="h-full w-full object-cover object-top" />
          </span>
        ),
      })),
    ...faces
      .filter(({ fullName }) => hit(fullName))
      .map((face) => ({
        key: face.shareCode ?? face.fullName,
        to: face.shareCode ? `/people/${face.shareCode}` : '/people?ban=cuu',
        title: face.fullName,
        note: face.note,
        picture: (
          <span className={roundClass}>
            <FacePhoto src={face.avatarUrl} sizes="46px" seed={face.fullName} />
          </span>
        ),
      })),
  ].slice(0, SHOWN_PEOPLE)
}

function Results({ title, rows, from }: { title: string; rows: Row[]; from: string }) {
  if (rows.length === 0) return null
  return (
    <section className="mt-5 lg:first:mt-0">
      <h2 className="mb-1.5 flex items-center justify-between font-display text-[21px] font-bold leading-[1.12]">
        {title}
        <span className="font-body text-[14.5px] font-normal text-muted">
          {rows.length}
          <span className="sr-only"> kết quả</span>
        </span>
      </h2>
      <ul>
        {rows.map((row) => (
          <li key={row.key}>
            <Link to={row.to} state={{ from }} className="group flex min-h-[62px] items-center gap-3 border-t border-[#D5DDE8] py-2 text-ink hover:text-ink">
              {row.picture}
              <span className="min-w-0 flex-1 leading-[1.3] [overflow-wrap:anywhere]">
                <b className="block group-hover:text-apc-red">{row.title}</b>
                {row.note && <span className="line-clamp-2 text-[14.5px] text-muted">{row.note}</span>}
              </span>
              <Icon name="chevron_right" className="text-[24px] text-[#9FB0C6]" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** PAGE-PUB-17: tìm trên web khách. Chưa gõ gì thì chưa gọi API. */
export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { pathname, search } = useLocation()
  const query = (searchParams.get('q') ?? '').trim()
  const found = useApi<SearchResponse>(query ? `/public/search?${new URLSearchParams({ q: query })}` : null)
  const people = useApi<People>(query ? '/public/members' : null)
  const { events = [], news = [], projects = [] } = found.data ?? {}

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Trang',
      rows: matchPages(query).map(({ to, title, note, icon }) => ({
        key: to,
        to,
        title,
        note,
        picture: (
          <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-xl bg-apc-gold-pale text-[#6B4700]">
            <Icon name={icon} className="text-[26px]" />
          </span>
        ),
      })),
    },
    {
      title: 'Sự kiện',
      rows: events.map((event) => ({
        key: event.slug,
        to: `/events/${event.slug}`,
        title: event.title,
        note: eventNote(event),
        picture: (
          <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-xl bg-apc-blue-pale">
            <img alt="" src={eventIcon(event.eventType).src} className="h-9 max-w-10 object-contain" />
          </span>
        ),
      })),
    },
    { title: 'Tin tức', rows: news.map((item) => ({ key: item.id, to: `/news/${item.slug}`, title: item.title, note: [item.category, item.publishedAt && formatDate(item.publishedAt)].filter(Boolean).join(', ') })) },
    { title: 'Dự án', rows: projects.map((item) => ({ key: item.id, to: `/projects/${item.slug}`, title: item.title, note: item.summary })) },
    { title: 'Ban và thành viên', rows: people.data ? matchPeople(people.data, query) : [] },
  ]

  return (
    <>
      <Seo title="Tìm kiếm" path="/search" robots="noindex, follow" />
      <FormScreen
        guide={query ? undefined : searchGuide}
        className={query ? 'lg:min-h-[60svh]' : 'search-start'}
        contentClassName={`mx-auto w-full max-w-[760px] px-4 pb-16 pt-4 md:px-8 md:pt-12 ${query ? 'lg:grid lg:max-w-[1584px] lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start lg:gap-x-16' : ''}`}
      >
        <div className={query ? 'lg:sticky lg:top-24' : ''}>
          <h1 className="mb-2.5 font-display text-[30px] font-extrabold leading-[1.05] md:mb-5 md:text-[44px]">Tìm kiếm trong APC</h1>
          {/* key: bấm Lùi, bấm Xóa từ khóa thì ô tìm theo địa chỉ mới. */}
          <SiteSearch key={query} defaultValue={query} autoFocus={!query} />
        </div>
        <div className="min-w-0">
          {query ? (
            <AsyncState
              loading={found.loading || people.loading}
              error={found.error ?? people.error}
              empty={groups.every((group) => group.rows.length === 0)}
              filtered
              emptyText={`Không tìm thấy “${query}”`}
              emptyNote="Bạn thử từ ngắn hơn hoặc kiểm tra lại dấu nhé."
              emptyAction={
                <Button variant="outline" onClick={() => setSearchParams({})}>
                  Xóa từ khóa
                </Button>
              }
              onRetry={() => {
                found.reload()
                people.reload()
              }}
            >
              {groups.map((group) => (
                <Results key={group.title} {...group} from={`${pathname}${search}`} />
              ))}
            </AsyncState>
          ) : (
            <>
              <p className="mt-4 text-muted lg:hidden">Bạn nhập tên một sự kiện, bài viết, dự án, ban hoặc tên một bạn trong CLB nhé.</p>
              <nav aria-label="Gợi ý khám phá APC" className="mt-6 hidden grid-cols-5 gap-1.5 lg:grid">
                {suggestions.map(({ to, label, icon }) => (
                  <Link key={to} to={to} className="flex flex-col items-center gap-2 rounded-xl bg-soft py-4 text-center text-[14px] font-extrabold hover:bg-apc-blue hover:text-paper xl:text-[16px]">
                    <Icon name={icon} className="text-[26px]" />
                    {label}
                  </Link>
                ))}
              </nav>
            </>
          )}
        </div>
      </FormScreen>
    </>
  )
}
