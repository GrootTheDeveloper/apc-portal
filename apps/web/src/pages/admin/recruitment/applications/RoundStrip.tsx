import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { Icon } from '../../../../components/Icon'
import { useToast } from '../../../../hooks/useToast'
import { applyPath, shortDate, timeLeft } from '../../../../layouts/siteData'
import { copyText } from '../../../../lib/zalo'
import type { RecruitmentRound } from '../../../recruitment/types'
import { roundDialogLink } from '../questions'

function deadline({ status, opensAt, closesAt }: RecruitmentRound) {
  if (status === 'DRAFT') return 'Đợt này còn là bản nháp, chưa nhận đơn'
  if (status !== 'OPEN') return `Đã đóng nhận đơn ngày ${shortDate(closesAt)}`
  if (new Date(opensAt) > new Date()) return `Nhận đơn từ ${shortDate(opensAt)} tới ${shortDate(closesAt)}`
  return `Nhận đơn tới ${shortDate(closesAt)}, ${timeLeft(closesAt)}`
}

/** Dải của đợt: hạn nhận đơn, đã nhận mấy bạn, link nộp đơn. Trưởng ban chỉ thấy số của ban mình, không kèm chỉ tiêu cả đợt. */
export function RoundStrip({ round, accepted, wholeRound, canEdit }: { round: RecruitmentRound; accepted: number; wholeRound: boolean; canEdit: boolean }) {
  const toast = useToast()
  const [params] = useSearchParams()
  const [manualLink, setManualLink] = useState<string | null>(null)
  const target = wholeRound && round.targetCount ? ` trên ${round.targetCount}` : ''
  const linkClass = 'inline-flex min-h-11 items-center gap-2 font-extrabold text-apc-blue hover:underline'

  async function copyLink() {
    const link = window.location.origin + applyPath(round)
    if (await copyText(link)) toast('Đã chép link nộp đơn')
    else setManualLink(link)
  }

  return (
    <section aria-label={round.title} className="mb-3 flex flex-wrap items-center gap-x-5 rounded-[10px] bg-soft px-3.5 py-1 font-bold max-md:pt-2">
      <p className="w-full md:hidden">
        {deadline(round)}. Đã nhận {accepted}
        {target} bạn.
      </p>
      <p className="flex items-center gap-2 max-md:hidden">
        <Icon name="event" className="text-[20px] text-apc-blue" />
        {deadline(round)}
      </p>
      <p className="flex items-center gap-2 max-md:hidden">
        <Icon name="group" className="text-[20px] text-apc-blue" />
        Đã nhận {accepted}
        {target || ' bạn'}
      </p>
      {round.status === 'OPEN' && (
        <button type="button" onClick={() => void copyLink()} className={linkClass}>
          <Icon name="link" className="text-[20px]" />
          <span>
            Chép link<span className="max-md:hidden"> nộp đơn</span>
          </span>
        </button>
      )}
      {canEdit && (
        <Link to={roundDialogLink(round.id, null, params)} className={`${linkClass} md:ml-auto`}>
          <Icon name="edit" className="text-[20px]" />
          Sửa đợt tuyển
        </Link>
      )}
      {manualLink && (
        <p role="status" className="w-full pb-2 [overflow-wrap:anywhere]">
          Trình duyệt chưa cho chép tự động, bạn chép tay link này nhé: <span className="select-all">{manualLink}</span>
        </p>
      )}
    </section>
  )
}
