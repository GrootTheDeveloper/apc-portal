import { describe, expect, it } from 'vitest'

import { type Notice, noticeView } from './notices'

const NOW = new Date('2026-12-22T03:00:00Z') // thứ Ba 22/12, 10:00 giờ Việt Nam
const base = { id: 'n', read: false, createdAt: NOW.toISOString(), actor: null }
const view = (notice: Pick<Notice, 'type' | 'data'> & Partial<Notice>) => noticeView({ ...base, ...notice } as Notice, NOW)

describe('noticeView', () => {
  it('trả lời bình luận: tên gọi của người trả lời, mở đúng bài', () => {
    const data = { postId: 'p1', body: 'Tối nay nha' }
    expect(view({ type: 'COMMENT_REPLY', data, actor: { name: 'Dương Thành Đạt', avatarUrl: null } })).toMatchObject({ title: 'Thành Đạt trả lời bạn', text: '“Tối nay nha”', to: '/portal/feed?post=p1' })
    expect(view({ type: 'COMMENT_REPLY', data }).title).toBe('Có bạn trả lời bạn')
  })

  it('đổi giờ: nói giờ mới và chênh bao nhiêu; đổi sang ngày khác thì nhắc giờ cũ', () => {
    const text = (startAt: string, previousStartAt: string | null) => view({ type: 'EVENT_TIME_CHANGED', data: { eventId: 'e', title: 'Workshop Git', startAt, previousStartAt, postponed: false, moved: true } }).text
    expect(text('2026-12-25T12:00:00Z', '2026-12-25T11:30:00Z')).toBe('Giờ mới là 19:00 thứ Sáu, trễ 30 phút so với giờ cũ.')
    expect(text('2026-12-25T10:00:00Z', '2026-12-25T11:30:00Z')).toBe('Giờ mới là 17:00 thứ Sáu, sớm 1 giờ 30 phút so với giờ cũ.')
    expect(text('2026-12-30T12:00:00Z', '2026-12-25T12:00:00Z')).toBe('Giờ mới là 19:00 thứ Tư 30/12, giờ cũ là 19:00 thứ Sáu 25/12.')
    expect(text('2026-12-25T12:00:00Z', null)).toBe('Giờ mới là 19:00 thứ Sáu.')
    const postponed = view({ type: 'EVENT_TIME_CHANGED', data: { eventId: 'e', title: 'Workshop Git', startAt: '2026-12-25T12:00:00Z', previousStartAt: null, postponed: true, moved: true } })
    expect(postponed).toMatchObject({ title: 'Workshop Git đang tạm hoãn', to: '/portal/events/e' })
    const kept = view({ type: 'EVENT_TIME_CHANGED', data: { eventId: 'e', title: 'Workshop Git', startAt: '2026-12-25T12:00:00Z', previousStartAt: '2026-12-24T12:00:00Z', postponed: false, moved: false } })
    expect(kept).toMatchObject({ title: 'Workshop Git vẫn diễn ra', text: 'Giờ vẫn là 19:00 thứ Sáu.' })
  })

  it('giấy khen nói học kỳ, giấy của buổi nói tên buổi', () => {
    const data = { certificateId: 'c', title: null, startAt: null, praise: { year: 2026, term: 1 } }
    expect(view({ type: 'CERTIFICATE_READY', data })).toMatchObject({ title: 'Bạn được tặng giấy khen', text: 'Học kỳ 1, năm học 2026-2027', to: '/portal/certificates/c' })
    expect(view({ type: 'CERTIFICATE_READY', data: { ...data, title: 'Workshop Git', startAt: '2026-12-13T11:00:00Z', praise: null } })).toMatchObject({ title: 'Giấy của bạn đã sẵn sàng', text: 'Workshop Git, 13/12' })
  })

  it('yêu cầu dữ liệu: sửa xong thì mở hồ sơ, bị từ chối thì mở yêu cầu', () => {
    const data = { requestId: 'r', requestType: 'CORRECTION', status: 'COMPLETED', note: 'Đã sửa MSSV' } as const
    expect(view({ type: 'DATA_REQUEST_DONE', data })).toMatchObject({ title: 'Yêu cầu sửa thông tin đã được xử lý', to: '/portal/profile' })
    expect(view({ type: 'DATA_REQUEST_DONE', data: { ...data, status: 'REJECTED' } })).toMatchObject({ title: 'Yêu cầu sửa thông tin chưa được chấp nhận', to: '/portal/privacy#requests' })
  })
})
