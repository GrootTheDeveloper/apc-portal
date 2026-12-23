import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { PortalBack } from '../../../components/PortalBack'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { MarkAllRead, NoticeList } from '../../../layouts/NoticeList'
import { useNotices } from '../../../layouts/notices'
import { UpcomingCard } from '../feed/HomeCards'
import type { HomeData } from '../feed/types'

/** Trang Thông báo (PAGE-MEM-26): chuông trên điện thoại mở vào đây. */
export function NotificationsPage() {
  const { items, error, reload } = useNotices()
  // Màn rộng có thêm cột buổi sắp tới, vì phần lớn thông báo là chuyện của các buổi này.
  const [wide] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  const home = useApi<HomeData>(wide ? '/portal/me/home' : null).data
  return (
    <main className="mx-auto max-w-[640px] lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-10">
      <Seo title="Thông báo — APC Portal" robots="noindex, nofollow" path="/portal/notifications" />
      <PortalBack to="/portal/feed" className="lg:hidden">Bảng tin</PortalBack>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 lg:mb-1.5">
          <h1 className="portal-title !mb-0">Thông báo</h1>
          <MarkAllRead />
        </div>
        <div className="-mx-2 lg:mx-0">
          <AsyncState
            loading={!items && !error}
            error={error}
            empty={items?.length === 0}
            emptyText="Chưa có thông báo nào"
            emptyNote="Khi có người trả lời bạn, ban có bài mới hay buổi đổi giờ, tụi mình sẽ báo ở đây."
            onRetry={reload}
          >
            <NoticeList items={items ?? []} />
          </AsyncState>
        </div>
      </div>
      <aside className="mt-5 lg:mt-0 lg:grid lg:gap-3.5">
        {home && <UpcomingCard events={home.upcoming} className="" />}
        <Link to="/portal/announcements" className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-soft px-4 py-3 font-extrabold text-apc-blue no-underline hover:bg-apc-blue-pale">
          Xem thông báo nội bộ của CLB
          <Icon name="chevron_right" className="text-[22px]" />
        </Link>
      </aside>
    </main>
  )
}
