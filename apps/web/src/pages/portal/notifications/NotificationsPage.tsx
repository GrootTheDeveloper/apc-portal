import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { MarkAllRead, NoticeList } from '../../../layouts/NoticeList'
import { useNotices } from '../../../layouts/notices'

/** Trang Thông báo (PAGE-MEM-26): chuông trên điện thoại mở vào đây. */
export function NotificationsPage() {
  const { items, error, reload } = useNotices()
  return (
    <main className="mx-auto max-w-[640px] lg:grid lg:max-w-none lg:grid-cols-[320px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:pt-2">
      <Seo title="Thông báo — APC Portal" robots="noindex, nofollow" path="/portal/notifications" />
      <Link data-back to="/portal/feed" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline lg:hidden">
        <Icon name="arrow_back" className="text-[20px]" />
        Bảng tin
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-x-3 lg:block">
        <h1 className="font-display text-[31px] font-extrabold leading-[1.05] lg:mb-2 lg:text-[44px]">Thông báo</h1>
        <div className="max-lg:w-full">
          <MarkAllRead />
        </div>
      </div>
      <div className="-mx-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:max-w-[900px]">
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
      <p className="mt-5 lg:mt-0">
        <Link to="/portal/announcements" className="inline-flex min-h-11 items-center font-extrabold text-apc-blue">
          Xem thông báo nội bộ của CLB
        </Link>
      </p>
    </main>
  )
}
