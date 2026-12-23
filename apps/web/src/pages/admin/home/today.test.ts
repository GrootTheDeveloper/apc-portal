import { describe, expect, it } from 'vitest'

import { liveLine, liveNote, liveWhen, mostUrgent, namesText, nextWhen, personNote, type TaskLine, taskLine, type TodayEvent, type TodayPerson, type TodayTask } from './today'

// 22/12/2026 là thứ Ba; giờ ghi theo UTC, 03:00Z là 10:00 ở Việt Nam.
const now = new Date('2026-12-22T03:00:00Z')
const club = { now, ready: () => true }
const department = { ...club, departments: ['Ban Truyền thông'] }
const line = (task: TodayTask, reader: Parameters<typeof taskLine>[1] = club) => taskLine(task, reader) as TaskLine

const event: TodayEvent = {
  id: 'e1', title: 'Tech talk', eventType: 'Tech Talk', startAt: '2026-12-22T11:30:00Z', endAt: '2026-12-22T13:30:00Z', location: 'Phòng 502', isOnline: false, capacity: 40, registeredCount: 36, needsSeat: true,
  lead: { id: 'u1', fullName: 'Nguyễn Minh Anh' },
}

describe('dòng việc', () => {
  it('chốt điểm danh: dẫn tới buổi cũ nhất, quá hạn từ hôm sau', () => {
    const first = { id: 'e9', title: 'Sinh hoạt tuần', startAt: '2026-12-16T11:00:00Z' }
    expect(line({ kind: 'FINALIZE', count: 1, dueAt: '2026-12-16T16:59:59Z', first })).toMatchObject({ note: 'Sinh hoạt tuần ngày 16/12', phoneNote: 'Sinh hoạt tuần ngày 16/12, đã quá hạn', due: { text: 'Quá hạn', urgent: true }, action: { to: '/admin/events/e9/attendance' } })
    expect(line({ kind: 'FINALIZE', count: 3, dueAt: '2026-12-22T16:59:59Z', first }, department)).toMatchObject({ title: '3 buổi chưa chốt điểm danh', note: 'Sinh hoạt tuần ngày 16/12 và 2 sự kiện nữa, chốt trong hôm nay' })
  })

  it('đơn mới: mở đúng đợt, nói rõ đơn chờ bao lâu', () => {
    const task = { kind: 'APPLICATIONS', roundId: 'r1', year: 2026, wholeRound: false } as const
    expect(line({ ...task, count: 2, dueAt: '2026-12-22T01:00:00Z' })).toMatchObject({ note: 'Cả hai đơn nộp hôm nay', due: { text: 'Hôm nay' }, action: { to: '/admin/recruitment?year=2026&roundId=r1' } })
    expect(line({ ...task, count: 5, dueAt: '2026-12-19T01:00:00Z' })).toMatchObject({ note: 'Đơn chờ lâu nhất nộp thứ Bảy 19/12', due: { text: 'Chờ 3 ngày', urgent: true } })
    expect(line({ ...task, count: 5, dueAt: '2026-12-22T01:00:00Z' }, department)).toMatchObject({ title: 'Đọc 5 đơn xin vào ban mình', note: 'Hiện có 5 bạn đang xin vào Ban Truyền thông và chưa có ai đọc đơn.' })
    expect(line({ ...task, wholeRound: true, count: 5, dueAt: '2026-12-22T01:00:00Z' }, department).title).toBe('Đọc 5 đơn mới')
  })

  it('các bạn ứng tuyển đang chờ: mỗi bước một link tới đúng đợt, đúng tab', () => {
    const task = { kind: 'RESULTS', dueAt: '2026-12-25T16:59:59Z', roundId: 'r1', year: 2026 } as const
    const at = '/admin/recruitment?year=2026&roundId=r1&tab='
    expect(line({ ...task, count: 3, reschedules: 1, undecided: 0, untold: 0, joined: 2 })).toMatchObject({
      note: '1 bạn xin đổi giờ phỏng vấn, 2 bạn chờ tạo tài khoản',
      links: [{ to: `${at}interviews` }, { to: `${at}results` }],
      due: { text: 'Còn 3 ngày' },
      action: { to: `${at}interviews` },
    })
    expect(line({ ...task, dueAt: null, count: 1, reschedules: 0, undecided: 1, untold: 0, joined: 0 })).toMatchObject({ note: '1 bạn phỏng vấn xong chưa chốt', action: { to: `${at}results` } })
  })

  it('lịch phỏng vấn gộp theo ngày Việt Nam', () => {
    const slots = [
      { startAt: '2026-12-23T11:00:00Z', name: 'Lê Văn An' },
      { startAt: '2026-12-23T11:30:00Z', name: 'Trần Thị Bình' },
      { startAt: '2026-12-24T11:00:00Z', name: 'Ngô Hà Vy' },
    ]
    const task = { kind: 'INTERVIEWS', count: 3, dueAt: slots[0]!.startAt } as const
    expect(line({ ...task, slots })).toMatchObject({ title: 'Lịch phỏng vấn ngày 23/12 và 24/12', note: 'Thứ Tư từ 18:00 có 2 bạn và thứ Năm lúc 18:00 có Hà Vy. Bạn là người phỏng vấn.' })
    expect(line({ ...task, slots: [...slots, { startAt: '2026-12-26T17:30:00Z', name: 'Vũ Minh' }] }).title).toBe('Lịch phỏng vấn từ 23/12 tới 27/12')
  })

  it('một việc thì mở thẳng, nhiều việc thì mở danh sách đã lọc', () => {
    const request = { kind: 'DATA_REQUESTS', dueAt: '2026-12-24T03:00:00Z', firstId: 'd1' } as const
    expect(line({ ...request, count: 1 })).toMatchObject({ note: 'Hạn gần nhất còn 2 ngày', action: { to: '/admin/data-requests/d1' } })
    expect(line({ ...request, count: 3 }).action?.to).toBe('/admin/data-requests')
    const post = { kind: 'POSTS', dueAt: null, first: { id: 'p1', title: 'Một ngày của ban' } } as const
    expect(line({ ...post, count: 1, names: ['Trịnh Mai Chi'] }, department)).toMatchObject({ title: '1 bài chờ bạn đọc lại', note: 'Mai Chi đã viết bài “Một ngày của ban”.', action: { to: '/admin/content/posts/p1' } })
    expect(line({ ...post, count: 1, names: ['Trịnh Mai Chi'] }, { ...department, canPublish: true })).toMatchObject({ note: 'Mai Chi đã viết bài “Một ngày của ban”, khi bạn đăng thì bài sẽ được đưa lên web.', action: { label: 'Đọc và đăng' } })
    expect(line({ ...post, count: 2, names: ['Trịnh Mai Chi', 'Đào Khánh Vân'] })).toMatchObject({ note: 'Mai Chi và Khánh Vân viết', action: { to: '/admin/content/posts?view=review' } })
    const draft = { kind: 'EVENT_DRAFTS', dueAt: null, first: { id: 'e2', title: 'Hội xuân', startAt: '2027-01-20T01:00:00Z', requested: true } } as const
    expect(line({ ...draft, count: 1 })).toMatchObject({ note: 'Hội xuân đang chờ bạn duyệt', action: { to: '/admin/events/e2' } })
    expect(line({ ...draft, count: 3 }).action?.to).toBe('/admin/events?view=draft')
  })

  it('báo bị ghi vắng nhầm: mở thẳng điểm danh của buổi cũ nhất', () => {
    const appeal = { kind: 'APPEALS', count: 2, dueAt: null, first: { id: 'e4', title: 'Seminar Học máy' }, names: ['Đặng Gia Minh', 'Trịnh Mai Chi'] } as const
    expect(line({ ...appeal, names: [...appeal.names] })).toMatchObject({ title: 'Báo bị ghi vắng nhầm', note: 'Gia Minh và Mai Chi chờ bạn xem lại, buổi Seminar Học máy', action: { to: '/admin/events/e4/attendance' } })
  })

  it('trang chưa có thì lùi về trang gần nhất, hoặc bỏ dòng khi không còn chỗ xử lý', () => {
    const proposal: TodayTask = { kind: 'PROPOSALS', count: 1, dueAt: '2026-12-29T01:00:00Z', first: { id: 'e3', title: 'Ôn Olympic Tin', startAt: '2026-12-29T01:00:00Z', returned: false } }
    expect(line(proposal)).toMatchObject({ note: 'Ôn Olympic Tin, còn 7 ngày nữa tới buổi', action: { to: '/admin/events/e3/prep' } })
    expect(line(proposal, { now, ready: () => false }).action?.to).toBe('/admin/events/e3')
    const review: TodayTask = { kind: 'REVIEWS', count: 2, dueAt: null, total: 4 }
    expect(line(review, department)).toMatchObject({ note: 'đã xong 2 trên 4', progress: { done: 2, total: 4 } })
    expect(taskLine(review, { now, ready: () => false })).toBeNull()
  })

  it('thư và đồ sắp hết hạn: mỗi phần một link', () => {
    const mail: TodayTask = { kind: 'MAIL', count: 3, dueAt: '2027-01-14T05:00:00Z', failedMails: 2, assets: ['Tên miền apc.example.vn'] }
    expect(line(mail)).toMatchObject({ title: 'Thư và tên miền', note: '2 thư chưa tới nơi, tên miền còn 23 ngày', action: { to: '/admin/email-deliveries?group=failed' } })
    const asset = line({ kind: 'MAIL', count: 1, dueAt: '2026-12-21T05:00:00Z', failedMails: 0, assets: ['Máy chủ'] }, { now, ready: () => false })
    expect(asset).toMatchObject({ title: 'Đồ dùng chung', note: 'máy chủ quá hạn', links: [{ to: null }] })
    expect(asset.action).toBeUndefined()
  })

  it('bạn chưa đăng nhập: có số thì nhắn Zalo, không có số thì mở hồ sơ', () => {
    const task = { kind: 'NEVER_SIGNED_IN' as const, count: 1, dueAt: null, names: ['Phan Quỳnh Như'] } satisfies Partial<TodayTask>
    expect(line({ ...task, first: { id: 'u5', name: 'Phan Quỳnh Như', phoneNumber: '0900000181' } })).toMatchObject({ title: 'Quỳnh Như chưa đăng nhập Portal lần nào', zalo: { phone: '0900000181' } })
    expect(line({ ...task, first: { id: 'u5', name: 'Phan Quỳnh Như', phoneNumber: null } }).action?.to).toBe('/admin/members/u5')
  })

  it('tên người: hai bạn đầu rồi tới số còn lại', () => {
    expect(namesText(['Lý Tuấn Kiệt'])).toBe('Tuấn Kiệt')
    expect(namesText(['Lý Tuấn Kiệt', 'Vũ Hoàng Nam', 'Ngô Hải Đăng'])).toBe('Tuấn Kiệt, Hoàng Nam và 1 bạn nữa')
  })
})

describe('sự kiện hôm nay và người trong ban', () => {
  it('trước giờ thì nói lúc nào, đang diễn ra thì nói đang diễn ra', () => {
    const during = new Date('2026-12-22T12:00:00Z')
    expect(liveWhen(event, now)).toBe('Tối nay lúc 18:30, Phòng 502')
    expect(liveWhen(event, during)).toBe('Đang diễn ra, Phòng 502')
    expect(liveLine(event, now)).toMatchObject({ title: 'Điểm danh tối nay lúc 18:30', note: 'Tech talk, Phòng 502, 36 bạn đã giữ chỗ' })
    expect(mostUrgent(event, [], now)).toBe('việc gấp nhất là vào tối nay')
    expect(mostUrgent(undefined, [], now)).toBe('chưa có việc nào gấp')
  })

  it('số chỗ và người phụ trách', () => {
    expect(liveNote(event, 'u2')).toBe('Đã có 36 trên 40 bạn giữ chỗ. Minh Anh phụ trách buổi này.')
    expect(liveNote({ ...event, capacity: null }, 'u1')).toBe('Đã có 36 bạn giữ chỗ. Bạn phụ trách buổi này.')
    expect(liveNote({ ...event, needsSeat: false, lead: null }, 'u1')).toBe('Buổi này không cần giữ chỗ.')
  })

  it('buổi kế tiếp trong tuần chỉ ghi thứ, xa hơn thì kèm ngày', () => {
    expect(nextWhen({ ...event, startAt: '2026-12-25T12:00:00Z' }, now)).toBe('Thứ Sáu lúc 19:00, Phòng 502')
    expect(nextWhen({ ...event, startAt: '2027-01-05T12:00:00Z', location: null, isOnline: true }, now)).toBe('Thứ Ba 5/1 lúc 19:00, Online')
  })

  it('dòng phụ của từng bạn', () => {
    const person: TodayPerson = { id: 'u7', fullName: 'Đào Khánh Vân', avatarUrl: null, cohort: 'Khóa 5', joinedAt: '2026-12-21T02:00:00Z', isManager: false, isPaused: false, isNew: true, neverSignedIn: false }
    expect(personNote(person, 'u1', now)).toBe('Khóa 5, gia nhập hôm qua')
    expect(personNote({ ...person, isNew: false, cohort: null, isPaused: true }, 'u1', now)).toBe('Đang tạm nghỉ')
    expect(personNote({ ...person, id: 'u1', isManager: true }, 'u1', now)).toBe('Trưởng ban (bạn)')
  })
})
