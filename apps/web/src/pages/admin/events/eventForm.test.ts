import { describe, expect, it } from 'vitest'

import { affectsRegisteredUsers, capacityValue, emptyEventForm, needsNoSeat, paperDeadline, toEventForm, toEventPayload, validateEventForm } from './eventForm'
import type { AdminEvent } from './types'

const valid = emptyEventForm({ title: 'Workshop Git', description: 'Làm quen Git.', date: '2026-12-25', from: '19:00', to: '21:00', location: 'Phòng 502', capacity: '40' })

const event = {
  title: 'Workshop Git',
  description: 'Làm quen Git.',
  eventType: 'Workshop',
  audience: 'PUBLIC',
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
  teamSize: null,
  surveyEnabled: true,
  guestCertificate: false,
  seriesName: null,
  partner: { name: 'Quán cà phê Góc Sân', contribution: 'Mời nước', url: null, logoUrl: null },
} as unknown as AdminEvent

describe('đổi qua lại giữa form và API', () => {
  it('mở ra rồi lưu lại thì dữ liệu không đổi', () => {
    const payload = toEventPayload(toEventForm(event))
    for (const [key, value] of Object.entries(payload)) {
      if (key === 'allowGuestRegistration') continue
      expect(value, key).toEqual(event[key as keyof AdminEvent])
    }
    const overnight = { ...event, endAt: '2026-12-26T14:00:00.000Z' }
    expect(toEventPayload(toEventForm(overnight)).endAt).toBe(overnight.endAt)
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
    const contest = { ...valid, eventType: 'Cuộc thi', qualifierDate: '2026-12-10', qualifierFrom: '08:00', qualifierTo: '10:00', teamSize: 3 }
    expect(toEventPayload(contest)).toMatchObject({ qualifierStartAt: '2026-12-10T01:00:00.000Z', registrationClosesAt: '2026-12-10T01:00:00.000Z', teamSize: 3 })
    expect(toEventPayload({ ...contest, eventType: 'Workshop' })).toMatchObject({ qualifierStartAt: null, teamSize: null, registrationClosesAt: '2026-12-25T12:00:00.000Z' })
  })

  it('quản lý ban sửa buổi thì không gửi đối tượng', () => {
    expect(toEventPayload(valid, { lockAudience: true })).not.toHaveProperty('audience')
  })
})

describe('validateEventForm', () => {
  it('đủ ô thì không lỗi; bỏ trống thì báo đúng ô', () => {
    expect(validateEventForm(valid)).toEqual({})
    expect(Object.keys(validateEventForm(emptyEventForm())).sort()).toEqual(['description', 'endAt', 'startAt', 'title'])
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
    expect(validateEventForm({ ...valid, onlineUrl: 'meet.test' })).toEqual({})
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
})

it('chỉ hỏi lại khi giờ, số chỗ hoặc đối tượng đổi thật', () => {
  expect(affectsRegisteredUsers(event, { ...valid, title: 'Tên khác' })).toBe(false)
  expect(affectsRegisteredUsers(event, { ...valid, from: '18:00' })).toBe(true)
  expect(affectsRegisteredUsers(event, { ...valid, capacity: '' })).toBe(true)
  expect(affectsRegisteredUsers(event, { ...valid, audience: 'CLUB' })).toBe(true)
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
