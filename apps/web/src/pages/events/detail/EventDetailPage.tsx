import { useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { JoinStrip } from '../../../components/JoinBand'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useSiteContext } from '../../../layouts/siteData'
import type { Page } from '../../../lib/api'
import { safeHttpUrl } from '../../../lib/content'
import { NotFound } from '../../NotFound'
import type { EventDetail, EventListItem } from '../types'
import { EventActionCard } from './EventActionCard'
import { EventView } from './EventView'

/** PAGE-PUB-06: một buổi công khai. */
export function EventDetailPage() {
  const { slug } = useParams()
  const location = useLocation()
  const { round, about } = useSiteContext()
  const fanpage = safeHttpUrl(about.data?.fanpage)
  const { data: event, loading, error, reload } = useApi<EventDetail>(slug ? `/public/events/${slug}` : null)
  // Phần phụ cuối trang: tải lỗi thì ẩn, không làm phiền người đang đọc.
  const upcoming = useApi<Page<EventListItem>>('/public/events?when=upcoming&pageSize=4')

  if (error?.status === 404) return <NotFound />
  if (!event) {
    return (
      <main className="mx-auto w-full max-w-container-max px-4 py-10 md:px-8">
        <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
          {null}
        </AsyncState>
      </main>
    )
  }

  const from = (location.state as { from?: string } | null)?.from ?? '/events'
  const others = (upcoming.data?.items ?? []).filter((item) => item.slug !== event.slug && item.status === 'PUBLISHED' && !item.isPostponed).slice(0, 3)
  return (
    <>
      <main key={event.id}>
        <Seo title={event.title} description={(event.summary ?? event.description.split('\n\n')[0]!).slice(0, 160)} path={`/events/${event.slug}`} imageUrl={event.coverImageUrl} />
        <EventView
          event={event}
          fanpage={fanpage}
          back={{ to: from, label: from.startsWith('/search') ? 'Kết quả tìm kiếm' : 'Sự kiện' }}
          others={{ items: others, from: '/events' }}
          action={<EventActionCard event={event} fanpage={fanpage} onChanged={reload} />}
        />
      </main>
      <JoinStrip band={{ lead: 'Đi buổi nào cũng vui?', mark: 'Gia nhập APC cùng tụi mình.', image: 'song_vay', width: 316, height: 420 }} round={round} />
    </>
  )
}
