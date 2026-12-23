import { describe, expect, it } from 'vitest'

import { chooseRound } from './roundChoice'

const now = new Date('2026-12-20T05:00:00Z')
const round = (id: string, status: 'DRAFT' | 'OPEN' | 'CLOSED' | 'ARCHIVED', opensAt: string, clubYear: number | null = null) => ({ id, status, opensAt, clubYear })
const none = { roundId: null, year: null }

describe('chooseRound', () => {
  it('bản nháp mới không che đợt vừa đóng, mà vẫn chọn được', () => {
    const rounds = [round('nhap', 'DRAFT', '2027-01-05T00:00:00Z'), round('dong', 'CLOSED', '2026-11-01T00:00:00Z')]
    expect(chooseRound(rounds, none, now)).toMatchObject({ year: 2026, round: { id: 'dong' }, rounds: [{ id: 'nhap' }, { id: 'dong' }] })
    expect(chooseRound(rounds, { roundId: 'nhap', year: null }, now).round?.id).toBe('nhap')
  })

  it('đợt mở từ trước 01/09 vẫn hiện khi đã sang năm học mới', () => {
    const rounds = [round('he', 'OPEN', '2026-08-20T00:00:00Z')]
    expect(chooseRound(rounds, none, new Date('2026-09-02T05:00:00Z'))).toMatchObject({ year: 2025, round: { id: 'he' } })
    expect(chooseRound(rounds, { roundId: null, year: 2026 }, new Date('2026-09-02T05:00:00Z')).round).toBeUndefined()
  })

  it('năm học ghi sẵn thắng ngày mở; đợt trên URL thắng năm trên URL', () => {
    const rounds = [round('a', 'CLOSED', '2026-08-20T00:00:00Z', 2026), round('b', 'CLOSED', '2025-10-01T00:00:00Z')]
    expect(chooseRound(rounds, none, now).round?.id).toBe('a')
    expect(chooseRound(rounds, { roundId: 'b', year: 2026 }, now)).toMatchObject({ year: 2025, round: { id: 'b' } })
  })

  it('đợt trên URL không có trong danh sách thì không thay bằng đợt khác', () => {
    expect(chooseRound([round('a', 'OPEN', '2026-12-01T00:00:00Z')], { roundId: 'la', year: null }, now).round).toBeUndefined()
  })
})
