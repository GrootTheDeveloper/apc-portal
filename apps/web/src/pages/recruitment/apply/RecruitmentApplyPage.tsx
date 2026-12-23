import { useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { FanpageLink } from '../../../components/FanpageLink'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { applyPath, shortDate, useSiteContext } from '../../../layouts/siteData'
import { formatTime } from '../../../lib/format'
import { resultOf } from '../../../lib/showResult'
import { authLinkClass } from '../../auth/authClass'
import { MascotScreen } from '../MascotScreen'
import { RemindScreen } from '../remind/RemindScreen'
import { roundPhase } from '../roundPhase'
import type { RecruitmentRound } from '../types'
import { ApplyDone, type ApplyReceipt } from './ApplyDone'
import { ApplyForm } from './ApplyForm'
import { type Invite, inviteTokenOf } from './applyData'
import { ApplyFrame } from './ApplyFrame'

/** Nộp đơn vào CLB (FLOW-04). Nộp xong thì biên nhận nằm trong `state` của trang, không nằm trên URL. */
export function RecruitmentApplyPage() {
  const { slug } = useParams<{ slug: string }>()
  const { state } = useLocation()
  const { status } = useAuth()
  const receipt = useMemo(() => resultOf<{ receipt?: ApplyReceipt }>(state)?.receipt, [state])
  const { data: round, loading, error, reload } = useApi<RecruitmentRound>(slug && !receipt ? `/public/recruitment-rounds/${slug}` : null)
  const seo = <Seo title={receipt ? 'Đã nhận đơn của bạn' : 'Nộp đơn gia nhập APC'} path={`/recruitment/${slug}/apply`} robots="noindex, nofollow" />

  if (receipt)
    return (
      <>
        {seo}
        <ApplyDone receipt={receipt} />
      </>
    )
  if (status === 'authenticated')
    return (
      <>
        {seo}
        <MascotScreen image="song_ok" width={387} height={420} imageClass="mb-4 h-[200px]" title="Bạn ở trong APC rồi" text="Đơn này dành cho bạn chưa vào CLB, nên bạn không cần nộp nữa đâu.">
          <Link to="/portal" className={buttonClass('primary', 'mb-1 mt-5 w-full')}>
            Vào Portal
          </Link>
        </MascotScreen>
      </>
    )
  // Link của đợt đã cất: trang Gia nhập APC nói đợt nào đang mở.
  if (error?.status === 404) return <Navigate to="/recruitment" replace />
  return (
    <>
      {seo}
      {/* Không chờ hỏi xong phiên: rớt mạng rồi có lại thì phiên được hỏi lần nữa, biểu mẫu đang điền phải đứng yên. */}
      {round ? (
        <RoundScreen key={round.id} round={round} />
      ) : (
        <ApplyFrame>
          <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
            {null}
          </AsyncState>
        </ApplyFrame>
      )}
    </>
  )
}

function RoundScreen({ round }: { round: RecruitmentRound }) {
  const { round: open } = useSiteContext()
  const phase = roundPhase(round)
  // Đã mở biểu mẫu thì giữ nguyên: đợt hết giờ khi đang điền thì chữ vẫn còn, máy chủ báo lý do lúc gửi.
  const [opened, setOpened] = useState(false)
  if (phase === 'open' && !opened) setOpened(true)
  if (phase === 'open' || opened) return <OpenRound round={round} />
  if (phase === 'upcoming') return <RemindScreen opensAt={round.opensAt} />
  if (open && open.id !== round.id) return <Navigate to={applyPath(open)} replace />
  return <ClosedScreen closesAt={round.closesAt} />
}

/** Mở từ link mời thì hỏi máy chủ phần điền sẵn trước, rồi mới hiện đơn. */
function OpenRound({ round }: { round: RecruitmentRound }) {
  const { hash } = useLocation()
  const token = inviteTokenOf(hash)
  const options = useMemo(() => ({ method: 'POST' as const, body: { token } }), [token])
  const { data, error, loading, reload } = useApi<Invite>(token ? '/public/recruitment-invites/lookup' : null, options)
  if (!token) return <ApplyForm key="thuong" round={round} />
  if (data) return <ApplyForm key={token} round={round} invite={{ ...data, token }} />
  if (error?.status === 404) return <ApplyForm key={token} round={round} deadInvite={error.message} />
  return (
    <ApplyFrame>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {null}
      </AsyncState>
    </ApplyFrame>
  )
}

function ClosedScreen({ closesAt }: { closesAt: string }) {
  const fanpage = useSiteContext().about.data?.fanpage
  return (
    <MascotScreen
      image="song_vay"
      width={316}
      height={420}
      imageClass="mb-4 mt-3.5 h-[220px]"
      title="Đợt tuyển này đã đóng rồi"
      text={`Tụi mình nhận đơn tới ${formatTime(closesAt)} ngày ${shortDate(closesAt)}. Nếu bạn lỡ hạn một chút, bạn cứ nhắn cho CLB nhé, còn kịp thì tụi mình vẫn nhận.`}
    >
      <div className="mt-[22px] grid grid-cols-1 gap-2.5">
        <Link to="/recruitment/remind" className={buttonClass('primary', 'mb-1')}>
          <Icon name="notifications" className="text-[21px]" />
          Nhắc mình đợt sau
        </Link>
        <Link to="/events" className="inline-flex min-h-[50px] items-center justify-center gap-[7px] rounded-[9px] text-[15.5px] font-extrabold shadow-[inset_0_0_0_1.5px_#9FB0C6] hover:text-apc-red">
          <Icon name="event" className="text-[20px]" />
          Tham gia thử một buổi
        </Link>
      </div>
      <p className="mt-[18px] text-center">
        Bạn lỡ nộp muộn? <FanpageLink url={fanpage} className={authLinkClass} />. Bạn đã nộp rồi?{' '}
        <Link to="/lookup" className={authLinkClass}>
          Xem lại đơn, vé
        </Link>
      </p>
    </MascotScreen>
  )
}
