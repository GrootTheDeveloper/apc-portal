import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { useApi } from '../hooks/useApi'
import { api, type ApiError, type Page } from '../lib/api'
import { yearLabel } from '../lib/clubYear'
import { formatTime } from '../lib/format'
import { daysUntil } from '../lib/vnTime'
import { dayMonth, weekday, weekdayDate } from '../lib/when'
import { departmentLabel, shortName } from '../pages/portal/feed/text'

type NoticeData = {
  COMMENT_REPLY: { postId: string; body: string }
  DEPARTMENT_POST: { postId: string; body: string; departmentName: string | null }
  EVENT_TIME_CHANGED: { eventId: string; title: string; startAt: string; previousStartAt: string | null; postponed: boolean; /** false: hoãn rồi mở lại đúng giờ cũ */ moved: boolean }
  EVENT_CANCELLED: { eventId: string; title: string; reason: string | null }
  FEATURE_INVITE: Record<string, never>
  CERTIFICATE_READY: { certificateId: string; title: string | null; startAt: string | null; /** chỉ có khi là giấy khen */ praise: { year: number; term: number } | null }
  DATA_REQUEST_DONE: { requestId: string; requestType: 'EXPORT' | 'CORRECTION' | 'DELETION' | 'PHOTO_REMOVAL'; status: 'COMPLETED' | 'REJECTED'; note: string | null }
  APPEAL_ANSWERED: { eventId: string; title: string; accepted: boolean }
  ACHIEVEMENT_APPROVED: { title: string }
  ACHIEVEMENT_RETURNED: { title: string; note?: string | null }
  TASK_ASSIGNED: { title: string; dueAt: string | null; eventTitle: string | null }
  /** `waiting`: số phần đang chờ bấm Đã nhận */
  HANDOVER_ASSIGNED: { year: number; effectiveAt: string; waiting: number }
}

/** Một dòng của GET /portal/notifications. */
export type Notice = {
  [T in keyof NoticeData]: { id: string; type: T; data: NoticeData[T]; read: boolean; createdAt: string; actor: { name: string; avatarUrl: string | null } | null }
}[keyof NoticeData]

type NoticeView = { icon: string; tone: 'gold' | 'blue' | 'red' | 'ink'; title: string; text: string; action: string; to: string }

const REQUEST_NAMES = { EXPORT: 'Yêu cầu xuất dữ liệu', CORRECTION: 'Yêu cầu sửa thông tin', DELETION: 'Yêu cầu xóa dữ liệu', PHOTO_REMOVAL: 'Yêu cầu gỡ ảnh' }

/** "19:00 thứ Sáu, trễ 30 phút so với giờ cũ" */
function newTimeText({ startAt, previousStartAt, moved }: NoticeData['EVENT_TIME_CHANGED'], now: Date): string {
  const days = daysUntil(startAt, now)
  const day = days >= 0 && days < 7 ? weekday(startAt) : weekdayDate(startAt)
  if (!moved) return `Giờ vẫn là ${formatTime(startAt)} ${day}.`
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
      if (notice.data.postponed)
        return { icon: 'schedule', tone: 'gold', title: `${notice.data.title} đang tạm hoãn`, text: 'Khi có giờ mới, tụi mình sẽ báo bạn ngay nhé.', action: 'Mở buổi', to: `/portal/events/${notice.data.eventId}` }
      return { icon: 'schedule', tone: 'gold', title: `${notice.data.title} ${notice.data.moved ? 'đổi giờ' : 'vẫn diễn ra'}`, text: newTimeText(notice.data, now), action: 'Mở buổi', to: `/portal/events/${notice.data.eventId}` }
    case 'EVENT_CANCELLED':
      return { icon: 'event_busy', tone: 'red', title: `${notice.data.title} đã hủy`, text: notice.data.reason ?? '', action: 'Mở buổi', to: `/portal/events/${notice.data.eventId}` }
    case 'FEATURE_INVITE':
      return { icon: 'face', tone: 'gold', title: 'Lời mời lên trang Gương mặt', text: 'Ban Chủ nhiệm mời bạn xuất hiện trên web của CLB.', action: 'Trả lời', to: '/portal/featured-invite' }
    case 'CERTIFICATE_READY':
      return {
        icon: 'workspace_premium',
        tone: 'blue',
        title: notice.data.praise ? 'Bạn được tặng giấy khen' : 'Giấy của bạn đã sẵn sàng',
        text: notice.data.praise ? `Học kỳ ${notice.data.praise.term}, năm học ${yearLabel(notice.data.praise.year)}` : [notice.data.title, notice.data.startAt && dayMonth(notice.data.startAt)].filter(Boolean).join(', '),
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
    case 'ACHIEVEMENT_APPROVED':
      return { icon: 'workspace_premium', tone: 'blue', title: 'Thành tích của bạn đã được xác nhận', text: notice.data.title, action: 'Xem thành tích', to: '/portal/profile/achievements' }
    case 'ACHIEVEMENT_RETURNED':
      return {
        icon: 'undo',
        tone: 'gold',
        title: `Bạn xem lại “${notice.data.title}” nhé`,
        text: notice.data.note ?? '',
        action: 'Sửa và gửi lại',
        to: '/portal/profile/achievements',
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
    case 'HANDOVER_ASSIGNED':
      return {
        icon: 'handshake',
        tone: 'gold',
        title: `Bạn được giao việc cho nhiệm kỳ ${yearLabel(notice.data.year)}`,
        text: notice.data.waiting > 0 ? `Có ${notice.data.waiting} phần chờ bạn bấm Đã nhận, bắt đầu từ ${dayMonth(notice.data.effectiveAt)}.` : 'Bạn đã nhận đủ các phần rồi, cảm ơn bạn nhé.',
        action: 'Xem phần của bạn',
        to: '/portal/feed',
      }
  }
}

type Notices = {
  items: Notice[] | undefined
  total: number
  unread: number
  error: ApiError | undefined
  reload: () => void
  /** đánh dấu đã đọc một thông báo, hoặc tất cả khi không truyền */
  markRead: (id?: string) => void
}

/** Chuông và trang Thông báo dùng chung một danh sách nên số luôn khớp. */
export const NoticesContext = createContext<Notices>({ items: undefined, total: 0, unread: 0, error: undefined, reload: () => {}, markRead: () => {} })
export const useNotices = () => useContext(NoticesContext)

/** Số dòng trong khung xổ xuống; còn nữa thì sang trang Thông báo. */
export const BELL_ROWS = 8
/** Đổi trang trong khoảng này thì dùng lại danh sách vừa tải. */
const FRESH_MS = 30_000

/**
 * Chuông chỉ cần số chưa đọc và vài dòng đầu, trang Thông báo thì tải cả danh sách. Tải lại khi quay lại tab, và khi đổi trang
 * mà danh sách đã cũ. `enabled` tắt khi người dùng không có chuông.
 */
export function useLoadNotices(enabled: boolean): Notices {
  const { pathname } = useLocation()
  const path = enabled ? `/portal/notifications?pageSize=${pathname === '/portal/notifications' ? 100 : BELL_ROWS}` : null
  const { data, error, reload } = useApi<Page<Notice> & { unreadCount: number }>(path, undefined, { keepPrevious: true })
  /** đã bấm đọc nhưng API chưa trả danh sách mới */
  const [read, setRead] = useState<readonly string[] | 'all'>([])
  const latest = useRef(reload)
  useEffect(() => {
    latest.current = reload
  })

  const asked = useRef<{ path: string | null; at: number }>({ path: null, at: 0 })
  useEffect(() => {
    if (!path) return
    const now = Date.now()
    const changed = asked.current.path !== path
    if (!changed && now - asked.current.at < FRESH_MS) return
    asked.current = { path, at: now }
    // Đổi `path` thì useApi tự tải rồi.
    if (!changed) latest.current()
  }, [pathname, path])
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
  const justRead = data?.items.filter((item) => !item.read && read.includes(item.id)).length ?? 0
  const unread = !data || read === 'all' ? 0 : data.unreadCount - justRead
  return { items, total: data?.total ?? 0, unread, error, reload, markRead }
}
