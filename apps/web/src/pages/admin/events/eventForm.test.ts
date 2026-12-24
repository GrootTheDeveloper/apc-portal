import { describe, expect, it } from 'vitest'

import { affectsRegisteredUsers, capacityValue, changesSchedule, changeTimes, emptyEventForm, needsNoSeat, optionGroupOf, paperDeadline, showsEndDate, toEventForm, toEventPayload, validateEventForm } from './eventForm'
import type { AdminEvent } from './types'

const valid = emptyEventForm({ title: 'Workshop Git', description: 'Làm quen Git.', date: '2026-12-25', from: '19:00', to: '21:00', location: 'Phòng 502', capacity: '40' })

const event = {
  title: 'Workshop Git',
  description: 'Làm quen Git.',
  eventType: 'Workshop',
  status: 'PUBLISHED',
  audience: 'PUBLIC',
  allowGuestRegistration: true,
  startAt: '2026-12-25T12:00:00.000Z',
  endAt: '2026-12-25T14:00:00.000Z',
  qualifierStartAt: null,
  qualifierEndAt: null,
  location: 'Phòng 502',
  onlineUrl: null,
  capacity: 40,
  coverImageUrl: null,
  departmentId: 'ban-1',
  contactPoint: 'Minh Anh',
  speaker: null,
  speakerNote: null,
  arriveAt: '2026-12-25T11:45:00.000Z',
  bringNote: 'Laptop',
  agenda: ['Cài Git', 'Mở pull request'],
  groupUrl: null,
  mapUrl: null,
  registrationOpensAt: null,
  registrationClosesAt: '2026-12-25T12:00:00.000Z',
  questions: [],
  surveyEnabled: true,
  guestCertificate: false,
  seriesName: null,
  partner: { name: 'Quán cà phê Góc Sân', contribution: 'Mời nước', url: null, logoUrl: null },
} as unknown as AdminEvent
const saved = toEventForm(event)

describe('đổi qua lại giữa form và API', () => {
  it('mở ra rồi lưu lại thì không gửi gì, và mọi ô khớp với buổi đang lưu', () => {
    const overnight = { ...event, endAt: '2026-12-26T14:00:00.000Z' }
    const members = { ...event, allowGuestRegistration: false }
    for (const source of [event, overnight, members]) {
      expect(toEventPayload(toEventForm(source))).toEqual({})
      const full = toEventPayload({ ...toEventForm(source), saved: null, audience: source.audience })
      for (const [key, value] of Object.entries(full)) if (key !== 'allowGuestRegistration') expect(value, key).toEqual(source[key as keyof AdminEvent])
    }
  })

  it('sửa thì chỉ gửi ô đã đổi; đổi giờ thì gửi kèm mọi mốc đang hiện', () => {
    expect(toEventPayload({ ...saved, coverImageUrl: '/api/public/files/a' })).toEqual({ coverImageUrl: '/api/public/files/a' })
    expect(toEventPayload({ ...saved, to: '22:00' })).toEqual({
      endAt: '2026-12-25T15:00:00.000Z',
      arriveAt: '2026-12-25T11:45:00.000Z',
      registrationOpensAt: null,
      registrationClosesAt: '2026-12-25T12:00:00.000Z',
      qualifierStartAt: null,
      qualifierEndAt: null,
    })
  })

  it('khách ngoài giữ chỗ: tạo mới thì bật, sửa thì giữ như đã lưu, chuyển sang mở cho sinh viên thì bật', () => {
    expect(toEventPayload(valid).allowGuestRegistration).toBe(true)
    const closed = toEventForm({ ...event, allowGuestRegistration: false })
    expect(toEventPayload({ ...closed, title: 'Tên khác' })).toEqual({ title: 'Tên khác' })
    // Đổi đi rồi đổi về thì vẫn là đối tượng cũ.
    expect(toEventPayload({ ...closed, audience: 'CLUB' })).toEqual({ audience: 'CLUB' })
    expect(toEventPayload({ ...toEventForm({ ...event, audience: 'CLUB', allowGuestRegistration: false }), audience: 'PUBLIC' })).toEqual({ audience: 'PUBLIC', allowGuestRegistration: true })
    expect(toEventPayload({ ...saved, audience: 'CLUB' })).toEqual({ audience: 'CLUB', allowGuestRegistration: false })
  })

  it('ngày kết thúc còn giá trị thì còn hiện và còn gửi, dù đã đổi sang loại khác', () => {
    const values = { ...valid, eventType: 'Workshop', endDate: '2026-12-26' }
    expect(showsEndDate(values)).toBe(true)
    expect(toEventPayload(values).endAt).toBe('2026-12-26T14:00:00.000Z')
    expect(showsEndDate({ eventType: 'Cuộc thi', endDate: '2026-12-26' })).toBe(true)
    expect(showsEndDate({ eventType: 'Hackathon', endDate: '' })).toBe(true)
    expect(showsEndDate({ eventType: 'Workshop', endDate: '' })).toBe(false)
  })

  it('hạn giữ chỗ trống là tới giờ bắt đầu; buổi khỏi giữ chỗ thì không có hạn', () => {
    expect(toEventForm(event).registrationClosesAt).toBe('')
    expect(toEventPayload(valid).registrationClosesAt).toBe('2026-12-25T12:00:00.000Z')
    expect(toEventPayload({ ...valid, audience: 'CLUB', capacity: '' })).toMatchObject({ registrationClosesAt: null, allowGuestRegistration: false })
    expect(needsNoSeat({ audience: 'CLUB', capacity: '' })).toBe(true)
    expect(needsNoSeat({ audience: 'PUBLIC', capacity: null })).toBe(false)
  })

  it('hình thức tổ chức quyết định gửi địa điểm hay link', () => {
    const both = { ...valid, onlineUrl: 'https://hop.test/a' }
    expect(toEventPayload({ ...both, format: 'onsite' })).toMatchObject({ location: 'Phòng 502', onlineUrl: null })
    expect(toEventPayload({ ...both, format: 'online' })).toMatchObject({ location: null, onlineUrl: 'https://hop.test/a' })
    expect(toEventPayload({ ...both, format: 'both' })).toMatchObject({ location: 'Phòng 502', onlineUrl: 'https://hop.test/a' })
  })

  it('cuộc thi: có sơ loại, hạn nhận mặc định là giờ sơ loại; loại khác thì bỏ sơ loại', () => {
    const contest = { ...valid, eventType: 'Cuộc thi', qualifierDate: '2026-12-10', qualifierFrom: '08:00', qualifierTo: '10:00' }
    expect(toEventPayload(contest)).toMatchObject({ qualifierStartAt: '2026-12-10T01:00:00.000Z', registrationClosesAt: '2026-12-10T01:00:00.000Z' })
    expect(toEventPayload({ ...contest, eventType: 'Workshop' })).toMatchObject({ qualifierStartAt: null, registrationClosesAt: '2026-12-25T12:00:00.000Z' })
  })

  it('quản lý ban sửa buổi thì không gửi đối tượng', () => {
    expect(toEventPayload(valid, { lockAudience: true })).not.toHaveProperty('audience')
  })
})

describe('đổi giờ thì giờ có mặt và hạn nhận dời theo', () => {
  const opened = { ...saved, registrationClosesAt: '2026-12-24T22:00' }

  it('giờ có mặt dời cùng khoảng, hạn nhận dời theo ngày và không quá giờ bắt đầu mới', () => {
    expect(changeTimes(opened, opened, { from: '18:00' })).toMatchObject({ from: '18:00', arriveAt: '17:45', registrationClosesAt: '2026-12-24T22:00' })
    expect(changeTimes(opened, opened, { date: '2026-12-28' })).toMatchObject({ arriveAt: '18:45', registrationClosesAt: '2026-12-27T22:00' })
    expect(changeTimes(opened, opened, { date: '2026-12-20' }).registrationClosesAt).toBe('2026-12-20T19:00')
    expect(changeTimes(opened, opened, { from: '00:10' }).arriveAt).toBe('00:10')
    expect(changeTimes(saved, saved, { date: '2026-12-28' }).registrationClosesAt).toBe('')
  })

  it('đang gõ dở giờ rồi gõ tiếp vẫn ra đúng', () => {
    const typing = changeTimes(opened, changeTimes(opened, opened, { from: '' }), { from: '01:00' })
    expect(changeTimes(opened, typing, { from: '18:30' })).toMatchObject({ arriveAt: '18:15', registrationClosesAt: '2026-12-24T22:00' })
  })

  it('ô người dùng đã tự sửa, và hạn của cuộc thi có sơ loại, thì đứng yên', () => {
    const edited = { ...opened, arriveAt: '18:00', registrationClosesAt: '2026-12-23T12:00' }
    expect(changeTimes(opened, edited, { date: '2026-12-28' })).toMatchObject({ arriveAt: '18:00', registrationClosesAt: '2026-12-23T12:00' })
    const contest = { ...opened, eventType: 'Cuộc thi', qualifierDate: '2026-12-25' }
    expect(changeTimes(contest, contest, { date: '2026-12-28' }).registrationClosesAt).toBe('2026-12-24T22:00')
  })
})

describe('validateEventForm', () => {
  it('đủ ô thì không lỗi; bỏ trống thì báo đúng ô', () => {
    expect(validateEventForm(valid)).toEqual({})
    expect(Object.keys(validateEventForm(emptyEventForm())).sort()).toEqual(['description', 'endAt', 'startAt', 'title'])
  })

  it('gõ lố năm thì báo ở ô, không vỡ trang', () => {
    expect(Object.keys(validateEventForm({ ...valid, date: '20266-12-25', registrationClosesAt: '20266-12-25T08:00' })).sort()).toEqual(['registrationClosesAt', 'startAt'])
    expect(changeTimes(saved, saved, { date: '20266-12-25' })).toMatchObject({ arriveAt: '18:45' })
  })

  it('giờ kết thúc phải sau giờ bắt đầu, trừ khi kéo sang ngày khác', () => {
    expect(validateEventForm({ ...valid, to: '19:00' }).endAt).toBe('Giờ kết thúc cần sau giờ bắt đầu 19:00.')
    expect(validateEventForm({ ...valid, to: '02:00', endDate: '2026-12-26' }).endAt).toBeUndefined()
  })

  it('sơ loại phải đủ giờ và xong trước chung kết', () => {
    const contest = { ...valid, eventType: 'Cuộc thi', qualifierDate: '2026-12-25', qualifierFrom: '08:00', qualifierTo: '10:00' }
    expect(validateEventForm(contest)).toEqual({})
    expect(validateEventForm({ ...contest, qualifierTo: '' }).qualifierEndAt).toBeTruthy()
    expect(validateEventForm({ ...contest, qualifierTo: '20:00' }).qualifierEndAt).toContain('trước khi chung kết')
    expect(validateEventForm({ ...contest, qualifierTo: '20:00', eventType: 'Workshop' })).toEqual({})
  })

  it('hạn nhận, giờ có mặt, link họp', () => {
    expect(validateEventForm({ ...valid, registrationClosesAt: '2026-12-25T21:01' }).registrationClosesAt).toBeTruthy()
    expect(validateEventForm({ ...valid, registrationOpensAt: '2026-12-20T08:00', registrationClosesAt: '2026-12-20T08:00' }).registrationClosesAt).toBeTruthy()
    expect(validateEventForm({ ...valid, arriveAt: '19:30' }).arriveAt).toBeTruthy()
    expect(validateEventForm({ ...valid, format: 'online', onlineUrl: 'meet.test' }).onlineUrl).toBeTruthy()
    expect(validateEventForm({ ...valid, format: 'both', onlineUrl: ' ' }).onlineUrl).toBeTruthy()
    expect(validateEventForm({ ...valid, onlineUrl: 'meet.test' })).toEqual({})
  })

  it('buổi khỏi giữ chỗ thì không báo lỗi hạn nhận, vì ô đó không hiện', () => {
    expect(validateEventForm({ ...valid, audience: 'CLUB', capacity: '', registrationClosesAt: '2027-01-01T08:00' })).toEqual({})
  })

  it('đơn vị đồng hành có logo, đóng góp hoặc link thì phải có tên', () => {
    for (const patch of [{ partnerLogoUrl: '/api/public/files/a' }, { partnerContribution: 'Mời nước' }, { partnerUrl: 'https://quan.test' }]) {
      expect(validateEventForm({ ...valid, ...patch })).toEqual({ 'partner.name': 'Bạn điền tên đơn vị giúp tụi mình nhé.' })
      expect(validateEventForm({ ...valid, ...patch, partnerName: 'Quán cà phê Góc Sân' })).toEqual({})
    }
    expect(Object.keys(validateEventForm({ ...valid, partnerName: 'Quán', partnerUrl: 'quan.test', groupUrl: 'zalo', mapUrl: 'maps' })).sort()).toEqual(['groupUrl', 'mapUrl', 'partner.url'])
  })

  it('buổi đang công bố không dời về lúc đã qua; chưa đụng giờ thì không chặn', () => {
    const now = new Date('2026-12-26T10:00:00Z')
    expect(validateEventForm({ ...saved, title: 'Tên khác' }, { now })).toEqual({})
    expect(Object.keys(validateEventForm({ ...saved, date: '2026-12-24' }, { now }))).toEqual(['startAt'])
    expect(Object.keys(validateEventForm({ ...saved, date: '2026-12-26', from: '08:00', to: '10:00', arriveAt: '' }, { now }))).toEqual(['endAt'])
    expect(validateEventForm({ ...saved, date: '2026-12-27' }, { now })).toEqual({})
    expect(validateEventForm({ ...toEventForm({ ...event, status: 'DRAFT' }), date: '2026-12-24' }, { now })).toEqual({})
  })

  it('số chỗ là số nguyên, không nhỏ hơn số đã giữ', () => {
    for (const capacity of ['0', '2.5', 'abc']) expect(validateEventForm({ ...valid, capacity }).capacity).toBeTruthy()
    expect(validateEventForm({ ...valid, capacity: '29' }, { registeredCount: 30 }).capacity).toContain('30')
    expect(validateEventForm({ ...valid, capacity: '' }, { registeredCount: 30 }).capacity).toBeUndefined()
  })

  it('buổi một ban, hoặc quản lý ban, thì phải có ban phụ trách', () => {
    expect(validateEventForm({ ...valid, audience: 'DEPARTMENT' }).departmentId).toBeTruthy()
    expect(validateEventForm(valid, { requireDepartment: true }).departmentId).toBeTruthy()
    expect(validateEventForm({ ...valid, audience: 'DEPARTMENT', departmentId: 'ban-1' })).toEqual({})
  })

  it('lỗi của ô trong hộp Thêm tùy chọn chỉ ra đúng nhóm', () => {
    expect(['arriveAt', 'registrationClosesAt', 'questions.0.label', 'partner.name'].map(optionGroupOf)).toEqual(['before', 'seats', 'seats', 'partner'])
    expect(optionGroupOf('title')).toBeUndefined()
  })
})

it('chỉ hỏi lại khi lịch, số chỗ hoặc đối tượng đổi thật; đổi lịch thì nói rõ là sẽ gửi email', () => {
  expect(affectsRegisteredUsers({ ...saved, title: 'Tên khác' })).toBe(false)
  expect(affectsRegisteredUsers({ ...saved, from: '18:00' })).toBe(true)
  expect(affectsRegisteredUsers({ ...saved, capacity: '' })).toBe(true)
  expect(affectsRegisteredUsers({ ...saved, audience: 'CLUB' })).toBe(true)
  expect(affectsRegisteredUsers({ ...saved, location: 'Phòng 503' })).toBe(true)
  expect(changesSchedule({ ...saved, location: 'Phòng 503' })).toBe(true)
  expect(changesSchedule({ ...saved, capacity: '' })).toBe(false)
  expect(capacityValue(' ')).toBeNull()
})

it('hạn giấy: 30 ngày trước buổi, 45 ngày nếu có đơn vị ngoài trường, buổi nội bộ không có', () => {
  const now = new Date('2026-11-20T03:00:00Z')
  const base = { audience: 'PUBLIC' as const, startAt: '2026-12-25T12:00:00.000Z', hasPartner: false }
  expect(paperDeadline(base, now)).toEqual({ day: '25/11', overdue: false })
  expect(paperDeadline({ ...base, hasPartner: true }, now)).toEqual({ day: '10/11', overdue: true })
  expect(paperDeadline({ ...base, audience: 'CLUB' }, now)).toBeNull()
  expect(paperDeadline({ ...base, startAt: '' }, now)).toBeNull()
})
