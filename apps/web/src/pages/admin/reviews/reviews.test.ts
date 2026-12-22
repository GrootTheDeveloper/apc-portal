import { describe, expect, it } from 'vitest'

import { newest, type Person, praiseText, type Review } from './reviews'

const review = (updatedAt: string, praise: string | null = null): Review => ({ level: 'HIGH', praise, praised: true, updatedAt, certified: false })
const person = (fullName: string, praise: string | null): Person => ({
  id: fullName,
  fullName,
  avatarUrl: null,
  department: { id: 'd', name: 'Ban Sự kiện' },
  paused: false,
  present: 9,
  total: 9,
  work: null,
  suggestion: 'Đi đủ 9 buổi',
  review: review('2030-01-01T00:00:00.000Z', praise),
})

describe('đánh giá học kỳ', () => {
  it('lấy mức mới hơn giữa bản tải về và bản vừa lưu', () => {
    const old = review('2030-01-01T00:00:00.000Z')
    const fresh = review('2030-01-02T00:00:00.000Z')
    expect(newest(old, fresh)).toBe(fresh)
    expect(newest(fresh, old)).toBe(fresh)
    expect(newest(null, old)).toBe(old)
    expect(newest(null, undefined)).toBeNull()
  })

  it('chép danh sách khen thưởng, chưa sửa lý do thì dùng câu soạn sẵn', () => {
    expect(praiseText({ year: 2030, term: 1 }, [person('Đinh Ngọc Vy', null), person('Hồ Gia Long', 'Giữ UMTOJ chạy')])).toBe(
      'Đề nghị khen thưởng, học kỳ 1 năm học 2030-2031\n1. Đinh Ngọc Vy, Ban Sự kiện: Đi đủ 9 buổi\n2. Hồ Gia Long, Ban Sự kiện: Giữ UMTOJ chạy',
    )
  })
})
