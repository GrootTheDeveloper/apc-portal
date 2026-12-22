import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { useApi } from '../hooks/useApi'
import { api, type ApiError, type Page } from '../lib/api'
import { formatTime } from '../lib/format'
import { daysUntil } from '../lib/vnTime'
import { dayMonth, weekday, weekdayDate } from '../lib/when'
import { departmentLabel, shortName } from '../pages/portal/feed/text'

type NoticeData = {
  COMMENT_REPLY: { postId: string; body: string }
  DEPARTMENT_POST: { postId: string; body: string; departmentName: string | null }
  EVENT_TIME_CHANGED: { eventId: string; title: string; startAt: string; previousStartAt: string | null }
  EVENT_CANCELLED: { eventId: string; title: string; reason: string | null }
  FEATURE_INVITE: Record<string, never>
  CERTIFICATE_READY: { certificateId: string; title: string | null; startAt: string | null }
  DATA_REQUEST_DONE: { requestId: string; requestType: 'EXPORT' | 'CORRECTION' | 'DELETION' | 'PHOTO_REMOVAL'; status: 'COMPLETED' | 'REJECTED'; note: string | null }
  APPEAL_ANSWERED: { eventId: string; title: string; accepted: boolean }
  TASK_ASSIGNED: { title: string; dueAt: string | null; eventTitle: string | null }
}

/** Một dòng của GET /portal/notifications. */
export type Notice = {
  [T in keyof NoticeData]: { id: string; type: T; data: NoticeData[T]; read: boolean; createdAt: string; actor: { name: string; avatarUrl: string | null } | null }
}[keyof NoticeData]

type NoticeView = { icon: string; tone: 'gold' | 'blue' | 'red' | 'ink'; title: string; text: string; action: string; to: string }

const REQUEST_NAMES = { EXPORT: 'Yêu cầu xuất dữ liệu', CORRECTION: 'Yêu cầu sửa thông tin', DELETION: 'Yêu cầu xóa dữ liệu', PHOTO_REMOVAL: 'Yêu cầu gỡ ảnh' }

/** "19:00 thứ Sáu, trễ 30 phút so với giờ cũ" */
function newTimeText({ startAt, previousStartAt }: NoticeData['EVENT_TIME_CHANGED'], now: Date): string {
  const days = daysUntil(startAt, now)
  const day = days >= 0 && days < 7 ? weekday(startAt) : weekdayDate(startAt)
  const text = `Giờ mới là ${formatTime(startAt)} ${day}`
  if (!previousStartAt) return `${text}.`
  const minutes = Math.round((new Date(startAt).getTime() - new Date(previousStartAt).getTime()) / 60_000)
  if (daysUntil(startAt, new Date(previousStartAt)) !== 0 || minutes === 0) return `${text}, giờ cũ là ${formatTime(previousStartAt)} ${weekdayDate(previousStartAt)}.`
  const size = Math.abs(minutes)
  const gap = [size >= 60 && `${Math.floor(size / 60)} giờ`, size % 60 && `${size % 60} phút`].filter(Boolean).join(' ')
  return `${text}, ${minutes > 0 ? 'trễ' : 'sớm'} ${gap} so với giờ cũ.`
}

/** Chữ, màu, chỗ mở của một thông báo. API chỉ gửi dữ liệu, chữ nằm ở đây. */
export function noticeView(notice: Notice, now = new Date()): NoticeView {
  switch (notice.type) {
    case 'COMMENT_REPLY':
      return {
        icon: 'chat_bubble',
        tone: 'blue',
        title: `${notice.actor ? shortName(notice.actor.name) : 'Có bạn'} trả lời bạn`,
        text: `“${notice.data.body}”`,
        action: 'Trả lời',
        to: `/portal/feed?post=${notice.data.postId}`,
      }
    case 'DEPARTMENT_POST':
      return {
        icon: 'article',
        tone: 'red',
        title: `Có bài mới của ${notice.data.departmentName ? departmentLabel(notice.data.departmentName) : 'ban'}`,
        text: notice.data.body.split('\n')[0]!,
        action: 'Đọc bài',
        to: `/portal/feed?post=${notice.data.postId}`,
      }
    case 'EVENT_TIME_CHANGED':
      return { icon: 'schedule', tone: 'gold', title: `${notice.data.title} đổi giờ`, text: newTimeText(notice.data, now), action: 'Mở buổi', to: `/portal/events/${notice.data.eventId}` }
    case 'EVENT_CANCELLED':
      return { icon: 'event_busy', tone: 'red', title: `${notice.data.title} đã hủy`, text: notice.data.reason ?? '', action: 'Mở buổi', to: `/portal/events/${notice.data.eventId}` }
    case 'FEATURE_INVITE':
      return { icon: 'face', tone: 'gold', title: 'Lời mời lên trang Gương mặt', text: 'Ban Chủ nhiệm mời bạn xuất hiện trên web của CLB.', action: 'Trả lời', to: '/portal/featured-invite' }
    case 'CERTIFICATE_READY':
      return {
        icon: 'workspace_premium',
        tone: 'blue',
        title: 'Giấy của bạn đã sẵn sàng',
        text: [notice.data.title, notice.data.startAt && dayMonth(notice.data.startAt)].filter(Boolean).join(', '),
        action: 'Tải giấy',
        to: `/portal/certificates/${notice.data.certificateId}`,
      }
    case 'DATA_REQUEST_DONE': {
      const fixed = notice.data.requestType === 'CORRECTION' && notice.data.status === 'COMPLETED'
      return {
        icon: 'task_alt',
        tone: 'ink',
        title: `${REQUEST_NAMES[notice.data.requestType]} ${notice.data.status === 'COMPLETED' ? 'đã được xử lý' : 'chưa được chấp nhận'}`,
        text: notice.data.note ?? '',
        action: fixed ? 'Xem hồ sơ' : 'Xem yêu cầu',
        to: fixed ? '/portal/profile' : '/portal/privacy#requests',
      }
    }
    case 'APPEAL_ANSWERED':
      return {
        icon: 'how_to_reg',
        tone: notice.data.accepted ? 'blue' : 'ink',
        title: notice.data.accepted ? 'Bạn đã được ghi có mặt' : 'Lời báo của bạn đã có kết quả',
        text: notice.data.title,
        action: 'Xem kết quả',
        to: `/portal/events/${notice.data.eventId}/appeal`,
      }
    case 'TASK_ASSIGNED':
      return {
        icon: 'assignment_ind',
        tone: 'ink',
        title: `Bạn có việc mới: ${notice.data.title}`,
        text: [notice.data.eventTitle, notice.data.dueAt && `hạn ${weekdayDate(notice.data.dueAt)}`].filter(Boolean).join(', '),
        action: 'Xem việc',
        to: '/portal/feed',
      }
  }
}

type Notices = {
  items: Notice[] | undefined
  unread: number
  error: ApiError | undefined
  reload: () => void
  /** đánh dấu đã đọc một thông báo, hoặc tất cả khi không truyền */
  markRead: (id?: string) => void
}

/** Khung thành viên tải thông báo một lần, chuông và trang Thông báo dùng chung nên số luôn khớp. */
export const NoticesContext = createContext<Notices>({ items: undefined, unread: 0, error: undefined, reload: () => {}, markRead: () => {} })
export const useNotices = () => useContext(NoticesContext)

/** Tải lại khi đổi trang và khi quay lại tab, để số chưa đọc không cũ. */
export function useLoadNotices(): Notices {
  const { pathname } = useLocation()
  const { data, error, reload } = useApi<Page<Notice> & { unreadCount: number }>('/portal/notifications?pageSize=100')
  /** đã bấm đọc nhưng API chưa trả danh sách mới */
  const [read, setRead] = useState<readonly string[] | 'all'>([])
  const latest = useRef(reload)
  useEffect(() => {
    latest.current = reload
  })

  const first = useRef(true)
  useEffect(() => {
    if (first.current) first.current = false
    else latest.current()
  }, [pathname])
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && latest.current()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  const markRead = useCallback((id?: string) => {
    setRead((current) => (id === undefined ? 'all' : current === 'all' ? current : [...current, id]))
    api('/portal/notifications/read', { body: id === undefined ? { all: true } : { ids: [id] } })
      .catch(() => setRead([]))
      .finally(() => latest.current())
  }, [])

  const [seen, setSeen] = useState(data)
  if (seen !== data) {
    // Danh sách mới từ API đã có trạng thái đúng.
    setSeen(data)
    setRead([])
  }
  const items = data?.items.map((item) => (read === 'all' || read.includes(item.id) ? { ...item, read: true } : item))
  return { items, unread: items?.filter((item) => !item.read).length ?? 0, error, reload, markRead }
}
