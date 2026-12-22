import { Link } from 'react-router-dom'

import type { ApplicationListItem } from '../../../recruitment/types'
import { applicationSummary, dayLabel, offBoardLabel } from '../board'

/** Các đơn không nằm trên bảng xét đơn, bấm tên để mở. */
export function OffBoardList({ roundId, items }: { roundId: string; items: readonly ApplicationListItem[] }) {
  return (
    <ul className="divide-y divide-[#d5dde8] px-1">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
          <Link to={`/admin/recruitment/${roundId}/applications/${item.id}`} className="inline-flex min-h-11 items-center font-bold text-apc-blue hover:underline">
            {item.applicantName}
          </Link>
          <span className="text-muted">
            {offBoardLabel(item)}, {applicationSummary(item)}, nộp {dayLabel(item.submittedAt)}
          </span>
        </li>
      ))}
    </ul>
  )
}
