import { describe, expect, it } from 'vitest'

import type { DocumentItem } from '../pages/admin/documents/types'
import { audienceOf, daysLeft, fileSize, filterDocuments, groupByCategory, shortDate, titleFromFileName } from './documents'

const document = (title: string, category: string, createdAt: string, extra: Partial<DocumentItem> = {}) =>
  ({ id: title, title, category, createdAt, currentVersion: null, scope: 'CLUB', allowedRoles: [], departmentId: null, ...extra }) as DocumentItem

describe('thư viện tài liệu', () => {
  const list = [
    document('Điều lệ', 'Biên bản và văn bản', '2025-10-18T03:00:00Z'),
    document('Mục cũ', 'Biểu mẫu', '2026-10-01T03:00:00Z'),
    document('Slide Git', 'Slide buổi học', '2026-12-21T03:00:00Z'),
    document('Kịch bản', 'Slide buổi học', '2026-12-22T03:00:00Z', { scope: 'DEPARTMENT', departmentId: 'tt' }),
  ]

  it('xếp nhóm theo thứ tự đã chọn, mục lạ nằm cuối, mới trước', () => {
    const groups = groupByCategory(list, ['Slide buổi học', 'Biên bản và văn bản'])
    expect(groups.map((group) => group.category)).toEqual(['Slide buổi học', 'Biên bản và văn bản', 'Biểu mẫu'])
    expect(groups[0]?.items.map((item) => item.title)).toEqual(['Kịch bản', 'Slide Git'])
  })

  it('tìm không cần dấu, lọc theo năm học và quyền xem', () => {
    expect(filterDocuments(list, { q: 'dieu le' }).map((item) => item.title)).toEqual(['Điều lệ'])
    expect(filterDocuments(list, { year: '2025' }).map((item) => item.title)).toEqual(['Điều lệ'])
    expect(filterDocuments(list, { audience: 'tt' }).map((item) => item.title)).toEqual(['Kịch bản'])
    expect(filterDocuments(list, { audience: 'club' })).toHaveLength(3)
    expect(audienceOf({ scope: 'CLUB', allowedRoles: ['BOARD'] })).toBe('board')
    expect(audienceOf({ scope: 'CLUB', allowedRoles: ['DEPARTMENT_MANAGER', 'BOARD'] })).toBe('leads')
  })

  it('viết cỡ tệp, ngày, số ngày còn lại, tên từ tên tệp', () => {
    const now = new Date('2026-12-22T03:00:00Z')
    expect([fileSize(389_120), fileSize(2_516_582), fileSize(12 * 1024 * 1024)]).toEqual(['380 KB', '2,4 MB', '12 MB'])
    expect(shortDate('2026-02-08T03:00:00Z', now)).toBe('08/02')
    expect(shortDate('2025-12-31T17:30:00Z', now)).toBe('01/01')
    expect(shortDate('2025-02-08T03:00:00Z', now)).toBe('08/02/2025')
    expect(daysLeft('2027-01-04T03:00:00Z', now)).toBe(13)
    expect(daysLeft('2026-12-01T03:00:00Z', now)).toBe(0)
    expect(titleFromFileName('Slide-Git_buoi-1.pdf')).toBe('Slide Git buoi 1')
  })
})
