import { describe, expect, it } from 'vitest'

import { breakBefore, givenName, isNewcomer, type JourneyYear, numberWord, pinnedFirst, plainDepartment, roleTag, splitRank, splitUnplaced } from './types'

describe('trang Gương mặt', () => {
  it('ban nhỏ đứng chung hàng khi đủ chỗ, không đủ thì xuống hàng mới', () => {
    expect([...breakBefore([6, 4, 2, 6])]).toEqual([])
    expect([...breakBefore([4, 3, 6])]).toEqual([1, 2])
    // Mở hết một ban 14 người: ô tên và 14 thẻ chiếm hai hàng rưỡi, ban sau còn ba ô.
    expect([...breakBefore([15, 3, 4])]).toEqual([])
    expect([...breakBefore([15, 4])]).toEqual([1])
  })

  it('đọc số ban, tên ban và tên gọi', () => {
    expect([numberWord(4), numberWord(12)]).toEqual(['bốn', '12'])
    expect([plainDepartment('Ban Sự kiện'), plainDepartment('Sự kiện')]).toEqual(['Sự kiện', 'Sự kiện'])
    expect(givenName('  Phạm Gia Minh ')).toBe('Minh')
  })
})

const year = (value: number): JourneyYear => ({ year: value, title: null, organized: [], joined: null })

describe('trang của một gương mặt', () => {
  it('tách cụm hạng ở đầu tên giải', () => {
    expect(splitRank('Giải Ba (Quý quân) Hackathon Dữ liệu')).toEqual(['Giải Ba (Quý quân)', 'Hackathon Dữ liệu'])
    expect(splitRank('Vô địch ICPC')).toEqual(['Vô địch', 'ICPC'])
    expect(splitRank('Huy chương Vàng')).toEqual(['Huy chương Vàng', ''])
    expect(splitRank('Giải Bài tập hay')).toEqual(['', 'Giải Bài tập hay'])
  })

  it('mục ghim đứng trước theo thứ tự ghim', () => {
    const items = [{ key: 'a' }, { key: 'b' }, { key: 'c' }]
    expect(pinnedFirst(items, ['c', 'b']).map((item) => item.key)).toEqual(['c', 'b', 'a'])
  })

  it('nhãn chức danh', () => {
    const office = { title: 'Chủ nhiệm', year: 2025 }
    expect(roleTag({ title: null, office, isAlumnus: false })).toBe('Chủ nhiệm nhiệm kỳ 2025-2026')
    expect(roleTag({ title: 'Trưởng ban', office, isAlumnus: false })).toBe('Trưởng ban')
    expect(roleTag({ title: null, isAlumnus: false })).toBe('Thành viên APC')
  })

  it('bạn mới: một năm hiện tại, chưa có giải hay buổi', () => {
    const now = new Date('2026-12-23T00:00:00Z')
    expect(isNewcomer({ pins: [], awards: [], projects: [], years: [year(2026)] }, now)).toBe(true)
    expect(isNewcomer({ pins: [], awards: [], projects: [], years: [year(2025)] }, now)).toBe(false)
  })
})

describe('người chưa vào ban', () => {
  it('không tính là một ban, người trong nhóm vẫn còn', () => {
    const group = (code: string) => ({ code, name: code, description: '', memberCount: 1, items: [{ fullName: code }] })
    const { departments, unplaced } = splitUnplaced([group('CM'), group('chua-vao-ban')] as never)
    expect(departments.map((item) => item.code)).toEqual(['CM'])
    expect(unplaced.map((face) => face.fullName)).toEqual(['chua-vao-ban'])
  })
})
