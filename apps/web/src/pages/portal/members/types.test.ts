import { describe, expect, it } from 'vitest'

import { cohortLabel, joinedText, memberLine, memberTitle, peopleText, phoneText, safeAvatarSrc } from './types'

const media = { id: 'dept-a', name: 'Ban Truyền thông', code: 'truyen-thong' }

describe('danh bạ thành viên', () => {
  it('chỉ nhận URL ảnh đại diện nội bộ/công khai của hệ thống, chặn URL lạ', () => {
    expect(safeAvatarSrc('/api/portal/files/abc123')).toBe('/api/portal/files/abc123')
    expect(safeAvatarSrc('/api/public/files/xyz789')).toBe('/api/public/files/xyz789')
    expect(safeAvatarSrc('javascript:alert(1)')).toBeNull()
    expect(safeAvatarSrc('https://evil.example/track.png')).toBeNull()
    expect(safeAvatarSrc(null)).toBeNull()
  })

  it('ghi khóa một kiểu dù dữ liệu cũ viết khác nhau', () => {
    expect(['K2', '2', 'Khóa 2', 'khóa 2', ' k12 '].map(cohortLabel)).toEqual(['Khóa 2', 'Khóa 2', 'Khóa 2', 'Khóa 2', 'Khóa 12'])
    expect(cohortLabel('2023-2027')).toBe('2023-2027')
    expect(cohortLabel(' ')).toBeNull()
    expect(memberLine({ department: media, cohort: 'K2' })).toBe('Ban Truyền thông, Khóa 2')
    expect(memberLine({ department: { ...media, name: 'Truyền thông' }, cohort: null })).toBe('Ban Truyền thông')
    expect(memberLine({ department: null, cohort: null })).toBe('Chưa vào ban')
  })

  it('gọi đúng chức danh theo vai đang giữ', () => {
    const base = { role: 'MEMBER' as const, departmentId: media.id, department: media }
    expect(memberTitle({ department: media, roles: [base] })).toBe('Ban Truyền thông')
    expect(memberTitle({ department: null, roles: [] })).toBe('Chưa vào ban')
    expect(memberTitle({ department: null, roles: [base, { ...base, role: 'DEPARTMENT_MANAGER' }] })).toBe('Trưởng ban Truyền thông')
    expect(memberTitle({ department: media, roles: [base, { role: 'BOARD', departmentId: null, department: null }] })).toBe('Ban Chủ nhiệm, Ban Truyền thông')
  })

  it('đếm ngày mới tham gia theo ngày Việt Nam', () => {
    const now = new Date('2026-12-22T03:00:00Z')
    expect(joinedText('2026-12-22T01:00:00Z', now)).toBe('Mới tham gia hôm nay')
    expect(joinedText('2026-12-21T16:00:00Z', now)).toBe('Mới tham gia hôm qua')
    expect(joinedText('2026-12-17T03:00:00Z', now)).toBe('Mới tham gia 5 ngày trước')
  })

  it('nối tên bạn cùng ban và tách số điện thoại cho dễ đọc', () => {
    expect(peopleText(['Nguyễn Minh Anh'], 1)).toBe('Minh Anh')
    expect(peopleText(['Nguyễn Minh Anh', 'Đào Khánh Vân'], 2)).toBe('Minh Anh và Khánh Vân')
    expect(peopleText(['Nguyễn Minh Anh', 'Đào Khánh Vân', 'Hồ Gia Long'], 3)).toBe('Minh Anh, Khánh Vân và Gia Long')
    expect(peopleText(['Nguyễn Minh Anh', 'Đào Khánh Vân', 'Hồ Gia Long'], 5)).toBe('Minh Anh, Khánh Vân và 3 bạn nữa')
    expect(phoneText('0900000142')).toBe('0900 000 142')
  })
})
