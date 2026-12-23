import { expect, it } from 'vitest'

import { groupRows, type ImportRow, pickableYears } from './yearImport'

const row = (type: string, name: string): ImportRow => ({ type, name, role: '', department: '', date: '', attendees: '' })
const stats = { members: null, applications: null, accepted: null, programs: null, visits: null, fanpagePosts: null, fanpageFollowers: null, pending: 0 }

it('chia dòng thành người và buổi, lỗi đi theo đúng nhóm', () => {
  const groups = groupRows([row('Thành viên', 'A'), row('Buổi', 'Ngày hội'), row('buổi', '')], [{ row: 2, column: 'name', message: 'thiếu tên' }])
  expect(groups.members).toEqual({ count: 1, names: ['A'], errors: [] })
  expect(groups.events).toMatchObject({ count: 2, names: ['Ngày hội'], errors: [{ row: 2 }] })
})

it('năm còn thiếu đứng trước, năm đã ghi trên web thì không có trong danh sách', () => {
  const items = [
    { year: 2026, isManual: false, stats, officers: [] },
    { year: 2025, isManual: false, stats, officers: [] },
    { year: 2023, isManual: true, stats: { ...stats, members: 17 }, officers: [] },
  ]
  expect(pickableYears(items, 2026)).toEqual([{ year: 2024, state: 'MISSING' }, { year: 2023, state: 'SAVED' }])
  expect(pickableYears([], 2026)).toEqual([{ year: 2025, state: 'MISSING' }])
})
