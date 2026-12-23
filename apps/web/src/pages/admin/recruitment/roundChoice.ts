import { createContext } from 'react'

import { schoolYearOf } from '../../../lib/clubYear'
import type { RecruitmentRound } from '../../recruitment/types'

type Round = Pick<RecruitmentRound, 'id' | 'status' | 'clubYear' | 'opensAt'>

/** Đợt cũ chưa ghi năm học thì xếp theo ngày mở. */
const roundYear = ({ clubYear, opensAt }: Round) => clubYear ?? schoolYearOf(opensAt)

// Bản nháp đứng sau đợt đã đóng: đợt đó thường còn đơn chờ kết quả.
const FIRST = ['OPEN', 'CLOSED', 'DRAFT', 'ARCHIVED'] as const

/**
 * Đợt đang xem, năm học của nó và các đợt cùng năm. `roundId` thắng `year`; không có cả hai thì theo đợt đang mở, dù đợt
 * đó mở từ năm học trước. `roundId` không có trong danh sách thì `round` trống, không lặng lẽ thay bằng đợt khác.
 */
export function chooseRound<T extends Round>(all: readonly T[], { roundId, year }: { roundId: string | null; year: number | null }, now = new Date()) {
  const wanted = all.find(({ id }) => id === roundId)
  const open = all.find(({ status }) => status === 'OPEN')
  const shown = wanted ? roundYear(wanted) : (year ?? (open ? roundYear(open) : schoolYearOf(now)))
  const rounds = all.filter((round) => roundYear(round) === shown)
  const byStatus = FIRST.flatMap((status) => rounds.filter((round) => round.status === status))
  return { year: shown, rounds, round: roundId ? wanted : byStatus[0] }
}

/** Năm học, đợt đang xem và các đợt cùng năm, để hàng đầu của cả ba tab hiện đúng ô chọn. */
export const RoundContext = createContext<{ year: number; rounds: readonly RecruitmentRound[]; round?: RecruitmentRound | undefined } | null>(null)
