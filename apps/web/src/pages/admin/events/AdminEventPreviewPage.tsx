import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { visibleQuestions } from '../../../lib/questions'
import { EventActionCard } from '../../events/detail/EventActionCard'
import { EventView } from '../../events/detail/EventView'
import type { EventDetail } from '../../events/types'
import { type AdminEvent, type AdminEventStatus, CONTEST_TYPE } from './types'

const STATUS_NOTES: Record<AdminEventStatus, string> = {
  DRAFT: 'Buổi này còn là bản nháp. Đây là trang khách sẽ thấy sau khi bạn công bố.',
  PUBLISHED: 'Đây là trang khách đang thấy.',
  CANCELLED: 'Buổi này đã hủy. Đây là trang khách đang thấy.',
  ENDED: 'Buổi này đã xong. Đây là trang khách đang thấy.',
  ARCHIVED: 'Buổi này đã lưu trữ nên khách không mở được nữa. Đây là trang trước lúc lưu trữ.',
}

/**
 * PAGE-ADM-EVT-04 — xem trước sự kiện cho quản trị: vẽ trang công khai từ GET /admin/events/:id, vì DRAFT không bao giờ lộ
 * qua API công khai.
 */
export function AdminEventPreviewPage() {
  const { id } = useParams<{ id: string }>()
  const { data: event, loading, error, reload } = useApi<AdminEvent>(id ? `/admin/events/${id}` : null)

  return (
    <main>
      <AsyncState
        loading={loading}
        error={error}
        empty={!event}
        emptyText="Không tìm thấy sự kiện để xem trước."
        onRetry={reload}
      >
        {event && (
          <>
            <Seo
              title={event.title}
              description={event.description.split('\n\n')[0].slice(0, 160)}
              path={`/admin/events/${event.id}/preview`}
              imageUrl={event.coverImageUrl}
              robots="noindex, nofollow"
            />
            <p className="admin-note admin-note-gold">
              {event.audience !== 'PUBLIC' ? 'Buổi này chỉ hiện trong khu thành viên. Nội dung trang thì giống như dưới đây.' : STATUS_NOTES[event.status]}
            </p>
            <PublicEvent event={event} />
          </>
        )}
      </AsyncState>
    </main>
  )
}

/** Buổi như API công khai sẽ trả. Bản nháp xem như đã công bố để thấy đúng khối giữ chỗ khách sẽ gặp. */
function PublicEvent({ event }: { event: AdminEvent }) {
  const { department, onlineUrl, postponedAt, ...rest } = event
  const shown: EventDetail = {
    ...rest,
    status: event.status === 'DRAFT' ? 'PUBLISHED' : event.status,
    isOnline: onlineUrl !== null,
    isPostponed: postponedAt !== null,
    needsSeat: event.capacity !== null || onlineUrl !== null || event.eventType === CONTEST_TYPE || visibleQuestions(event.questions).length > 0,
    questions: visibleQuestions(event.questions),
    departmentName: department?.name ?? null,
    departmentDescription: null,
    recapSlug: null,
  }
  // `inert`: nút giữ chỗ, link chỉ để xem, bấm ở đây sẽ thao tác nhầm lên buổi thật.
  return (
    <div inert>
      <EventView event={shown} action={<EventActionCard preview event={shown} fanpage={undefined} onChanged={() => undefined} />} />
    </div>
  )
}
