import { describe, expect, it } from 'vitest'

import { eventLine, groupByMonth, markerIcon, monthLabel, type OutsideEvent, planMonths, type PlanProgram, shortName } from './plan'

const program = (id: string, month: string, rest: Partial<PlanProgram> = {}): PlanProgram => ({
  id,
  month,
  kind: 'PROGRAM',
  status: 'PLANNED',
  state: 'NEEDS_EVENT',
  inPlan: true,
  title: id,
  description: null,
  updatedAt: '',
  owner: null,
  event: null,
  eventTitle: null,
  project: null,
  round: null,
  ...rest,
})

it('dòng của buổi: buổi không cần giữ chỗ thì không đếm người giữ chỗ', () => {
  const event = { id: 'e', startAt: '2027-01-08T11:00:00Z', draft: false, final: false, needsSeat: true, capacity: 40, registered: 3, present: null, canOpen: true }
  expect(eventLine(event, false)).toBe('08/01, đã giữ chỗ 3/40')
  expect(eventLine({ ...event, needsSeat: false, capacity: null }, false)).toBe('08/01, không cần giữ chỗ')
  expect(eventLine({ ...event, needsSeat: false, capacity: null, present: 21 }, true)).toBe('08/01, 21 người')
})

describe('kế hoạch theo tháng', () => {
  it('có 14 tháng, từ tháng 9 tới hết nhiệm kỳ', () => {
    const months = planMonths(2026)
    expect(months).toHaveLength(14)
    expect([months[0], months[3], months[4], months.at(-1)]).toEqual(['2026-09', '2026-12', '2027-01', '2027-10'])
    expect(monthLabel('2027-01')).toBe('Tháng 1/2027')
  })

  it('xếp theo tháng, bỏ tháng trống và mốc đã bỏ, việc đã hủy xuống cuối', () => {
    const outside = [{ id: 'hội', month: '2026-12', event: { startAt: '2026-12-09T11:00:00Z' } }] as OutsideEvent[]
    const rows = groupByMonth({
      outside,
      programs: [
        program('hủy', '2026-12', { state: 'CANCELLED', status: 'CANCELLED' }),
        program('training', '2026-12'),
        program('thêm', '2026-12', { inPlan: false }),
        program('tết', '2027-02', { kind: 'MARKER' }),
        program('mốc bỏ', '2027-03', { kind: 'MARKER', status: 'CANCELLED', state: 'CANCELLED' }),
        program('web', '2026-09'),
      ],
    })
    expect(rows.map((row) => row.month)).toEqual(['2026-09', '2026-12', '2027-02'])
    expect(rows[1]).toMatchObject({ planned: [{ id: 'training' }, { id: 'hủy' }], unplanned: [{ id: 'hội' }, { id: 'thêm' }], markers: [] })
    expect(rows[2]!.markers.map(({ id }) => id)).toEqual(['tết'])
  })

  it('buổi ngoài kế hoạch xếp theo ngày, chưa có buổi thì đứng sau', () => {
    const event = (startAt: string) => ({ startAt }) as PlanProgram['event']
    const [row] = groupByMonth({
      outside: [{ id: 'ngày 17', month: '2026-12', event: event('2026-12-17T11:00:00Z') }] as OutsideEvent[],
      programs: [
        program('chưa có buổi', '2026-12', { inPlan: false }),
        program('ngày 30', '2026-12', { inPlan: false, event: event('2026-12-30T11:00:00Z') }),
        program('ngày 09', '2026-12', { inPlan: false, event: event('2026-12-09T11:00:00Z') }),
      ],
    })
    expect(row!.unplanned.map(({ id }) => id)).toEqual(['ngày 09', 'ngày 17', 'ngày 30', 'chưa có buổi'])
  })

  it('tên gọi hai từ cuối; icon của mốc', () => {
    expect(shortName('Nguyễn Minh Anh')).toBe('Minh Anh')
    expect(shortName('Bảo')).toBe('Bảo')
    expect(['Nghỉ Tết', 'Thi cuối kỳ', 'Nghỉ hè'].map(markerIcon)).toEqual(['local_florist', 'menu_book', 'event_busy'])
  })
})
