import { describe, expect, it } from 'vitest'

import type { ApplicationListItem, InterviewSheet } from '../../recruitment/types'
import { cardNote, cohortLabel, columnOf, dayLabel, departmentLabel, fullTimeLabel, matches, shortName, timeLabel } from './board'

// 23/12/2026 là thứ Tư, 09:00 giờ Việt Nam.
const now = new Date('2026-12-23T02:00:00Z')

const sheet = (interviewerId: string, recommendation: InterviewSheet['recommendation'] = null): InterviewSheet => ({
  interviewerId,
  interviewer: { id: interviewerId, fullName: `Người ${interviewerId}`, avatarUrl: null },
  recommendation,
  submittedAt: recommendation ? '2026-12-22T12:00:00Z' : null,
  sealed: false,
})
const application = (data: Partial<ApplicationListItem>) =>
  ({ status: 'NEW', decision: null, offerReply: null, submittedAt: '2026-12-23T01:00:00Z', openedBy: null, interview: null, ...data }) as ApplicationListItem
const interview = (startAt: string, assessments: InterviewSheet[], status: 'SCHEDULED' | 'NO_SHOW' = 'SCHEDULED') =>
  application({ status: 'INTERVIEW', interview: { startAt, assessments, status } as ApplicationListItem['interview'] })

describe('cột của đơn', () => {
  it('đi theo trạng thái, đã chốt nhận thì sang Đã nhận dù chưa báo', () => {
    expect(columnOf(application({}))).toBe('new')
    expect(columnOf(application({ status: 'REVIEWING' }))).toBe('reviewing')
    expect(columnOf(application({ status: 'INTERVIEW' }))).toBe('interview')
    expect(columnOf(application({ status: 'INTERVIEW', decision: 'ACCEPT' }))).toBe('accepted')
    expect(columnOf(application({ status: 'ACCEPTED', decision: 'ACCEPT', offerReply: 'JOIN' }))).toBe('accepted')
  })

  it('không để trên bảng đơn đã rút, không nhận, dự bị, hay bạn được nhận mà từ chối', () => {
    const away: Partial<ApplicationListItem>[] = [
      { status: 'WITHDRAWN' },
      { status: 'WITHDRAWN', decision: 'ACCEPT' },
      { status: 'REJECTED', decision: 'REJECT' },
      { status: 'INTERVIEW', decision: 'WAITLIST' },
      { status: 'WAITLISTED', decision: 'WAITLIST' },
      { status: 'ACCEPTED', decision: 'ACCEPT', offerReply: 'DECLINE' },
    ]
    for (const data of away) expect(columnOf(application(data)), JSON.stringify(data)).toBeNull()
  })
})

describe('dòng cuối của thẻ', () => {
  const note = (item: ApplicationListItem, viewer = 'khac') => cardNote(item, viewer, now).text
  const past = '2026-12-22T11:00:00Z'

  it('đơn mới ghi ngày nộp, đang xem ghi ai đã mở', () => {
    expect(note(application({}))).toBe('Hôm nay')
    expect(note(application({ submittedAt: '2026-12-20T01:00:00Z' }))).toBe('20/12')
    const opened = application({ status: 'REVIEWING', openedBy: { id: 'a', fullName: 'Nguyễn Minh Anh' } })
    expect(note(opened)).toBe('Minh Anh đã mở')
    expect(note(opened, 'a')).toBe('Bạn đã mở')
  })

  it('chưa tới giờ thì ghi giờ hẹn, qua giờ thì ghi phiếu', () => {
    expect(note(application({ status: 'INTERVIEW' }))).toBe('Chưa có lịch hẹn')
    expect(note(interview('2026-12-24T11:00:00Z', [sheet('a')]))).toBe('Hẹn 18:00 tối mai')
    expect(note(interview(past, [sheet('a')], 'NO_SHOW'))).toBe('Bạn ấy không tới, chờ hẹn lại')
    expect(note(interview(past, [sheet('a', 'YES'), sheet('b')]))).toBe('Còn thiếu 1 phiếu')
    expect(note(interview(past, [sheet('a', 'YES'), sheet('b')]), 'b')).toBe('Bạn chưa ghi phiếu')
  })

  it('đủ phiếu thì đọc ra ý chung', () => {
    expect(cardNote(interview(past, [sheet('a', 'YES'), sheet('b', 'YES')]), 'a', now)).toEqual({ text: 'Hai phiếu đều nên nhận', tone: 'good' })
    expect(note(interview(past, [sheet('a', 'UNSURE'), sheet('b', 'YES')]))).toBe('Một phiếu nên nhận, một phiếu phân vân')
    expect(note(interview(past, [sheet('a', 'NO')]))).toBe('Một phiếu không nhận')
  })
})

describe('chữ trên thẻ', () => {
  it('ngày giờ theo giờ Việt Nam', () => {
    // 23:30 ngày 22 ở Việt Nam vẫn là hôm qua.
    expect(dayLabel('2026-12-22T16:30:00Z', now)).toBe('hôm qua')
    expect(timeLabel('2026-12-23T02:30:00Z', now)).toBe('09:30 sáng nay')
    expect(timeLabel('2026-12-27T07:00:00Z', now)).toBe('14:00 Chủ Nhật 27/12')
    expect(fullTimeLabel('2026-12-23T11:00:00Z')).toBe('18:00 thứ Tư 23/12')
  })

  it('tên, khóa, ban', () => {
    expect([shortName('Nguyễn Minh Anh'), shortName('An')]).toEqual(['Minh Anh', 'An'])
    expect([cohortLabel('5'), cohortLabel('Khóa 5'), cohortLabel(null)]).toEqual(['Khóa 5', 'Khóa 5', null])
    expect([departmentLabel({ name: 'Ban Truyền thông' }), departmentLabel(null)]).toEqual(['Truyền thông', 'chưa chọn ban'])
  })

  it('tìm không dấu theo tên và MSSV', () => {
    const person = { applicantName: 'Đặng Quang Vinh', studentId: 'SV20260188' }
    for (const query of ['dang quang', 'VINH', '0188']) expect(matches(person, query)).toBe(true)
    expect(matches(person, 'hân')).toBe(false)
  })
})
