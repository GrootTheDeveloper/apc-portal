import { describe, expect, it } from 'vitest'

import { attendeesText, blanks, livePosts, parseTerm, programsNote, type Report, type ReportRow, toBody, toForm } from './report'

const report = {
  report: { fanpageFollowers: null, fanpagePosts: 12, topPost: null, strengths: 'Đông vui', weaknesses: null, proposals: null, retentionText: null, updatedAt: null },
  fallback: { fanpageFollowers: 900, fanpagePosts: null },
  stats: { programs: 6, visits: 132, members: 31, posts: 26, webPosts: 14, fanpagePosts: 12, events: 6, projects: 0 },
} as unknown as Report

describe('báo cáo học kỳ', () => {
  it('nhận đúng bốn kỳ trên URL', () => {
    expect(['0', '3', '4', '', null].map(parseTerm)).toEqual([0, 3, null, null, null])
  })

  it('đổi form sang số khi gửi, ô trống gửi null', () => {
    expect(toBody(toForm(report))).toMatchObject({ fanpageFollowers: null, fanpagePosts: 12, strengths: 'Đông vui', topPost: '' })
  })

  it('chỉ kể ô còn trống, ô đã có số từ học kỳ thì thôi', () => {
    expect(blanks({ ...toForm(report), fanpagePosts: '', weaknesses: '  ' }, report.fallback).map((item) => item.field)).toEqual(['fanpagePosts', 'weaknesses', 'proposals'])
  })

  it('cộng ngay số bài đang gõ', () => {
    expect(livePosts(report, '12').posts).toBe(26)
    expect(livePosts(report, '20')).toEqual({ posts: 34, fanpagePosts: 20 })
    expect(livePosts(report, '')).toEqual({ posts: 14, fanpagePosts: 0 })
  })

  it('ghi số người tới', () => {
    const row = { present: 24, registered: 32, attendeeText: null } as ReportRow
    expect(attendeesText(row)).toBe('24 trên 32 bạn')
    expect(attendeesText({ ...row, registered: 20 })).toBe('24 người')
    expect(attendeesText({ ...row, present: null, attendeeText: 'hơn 60' })).toBe('hơn 60')
    expect(attendeesText({ ...row, present: null, attendeeText: '500+' })).toBe('500+ người')
  })

  it('không ghi kèm số buổi khi khác số đã chốt', () => {
    expect(programsNote(report.stats)).toBe('6 buổi, 0 dự án đã bàn giao')
    expect(programsNote({ ...report.stats, programs: 7 })).toBeUndefined()
  })
})
