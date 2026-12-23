import { Link } from 'react-router-dom'

import { useSiteText } from '../hooks/useSite'
import { applyPath, shortDate, timeLeft } from '../layouts/siteData'
import { CLOSES_ON, fill } from '../lib/siteText'
import type { RecruitmentRound } from '../pages/recruitment/types'
import { buttonClass } from './buttonClass'
import { Icon } from './Icon'

/** Dải báo đợt tuyển đang mở. `hero`: dải đỏ lớn ngay dưới ảnh đầu trang chủ; mặc định là dải mảnh dưới menu. */
export function RoundBanner({ round, hero = false, className = '' }: { round: RecruitmentRound; hero?: boolean; className?: string }) {
  const t = useSiteText('home')
  const own = t.own('banner.text')
  const full = `${fill(own ?? t('banner.text'), CLOSES_ON, shortDate(round.closesAt)).replace(/[\s,.]+$/, '')}, `
  const text = own ? (
    full
  ) : (
    <>
      <span className="md:hidden">Đang nhận đơn, </span>
      <span className="max-md:hidden">{full}</span>
    </>
  )
  if (!hero)
    return (
      <p className={`round-banner bg-apc-gold-pale px-4 py-1 text-center font-bold max-md:text-[15px] ${className}`}>
        {text}
        <b className="font-extrabold text-apc-red-deep">{timeLeft(round.closesAt)}</b>
        <Link to={applyPath(round)} className="ml-3 inline-flex tap min-h-[34px] items-center font-extrabold underline underline-offset-4 hover:text-apc-red">
          Nộp đơn
        </Link>
      </p>
    )
  return (
    <div className={`bg-apc-red text-paper ${className}`}>
      <div className="mx-auto flex max-w-container-max items-center gap-4 px-4 py-3 max-md:justify-center max-md:gap-3 md:px-8">
        <Icon name="edit_note" className="text-[30px] text-apc-gold-soft max-md:!hidden" />
        <p className="font-extrabold md:flex-1 md:font-display md:text-[24px] md:font-bold md:leading-tight">
          {text}
          <span className="text-apc-gold-pale">{timeLeft(round.closesAt)}</span>
        </p>
        <Link to={applyPath(round)} className="inline-flex tap min-h-[34px] items-center font-extrabold underline underline-offset-4 md:hidden">
          Nộp đơn
        </Link>
        <Link to={applyPath(round)} className={buttonClass('light', 'mb-1 !bg-apc-gold !px-5 hover:!text-ink max-md:!hidden')}>
          Nộp đơn
        </Link>
      </div>
    </div>
  )
}
