import { Icon } from '../../../../components/Icon'
import { useSite } from '../../../../hooks/useSite'
import { resultText } from '../../../../lib/contest'
import { formatDay } from '../../../../lib/when'
import type { PortalEventDetail } from '../types'

/** Cuộc thi của mình: trước ngày thi thì tài khoản và vòng sơ loại, báo kết quả rồi thì điểm và giải. */
export function ContestCard({ contest }: { contest: NonNullable<PortalEventDetail['contest']> }) {
  const { umtojUrl } = useSite().site.settings
  const { result, judgeAccount, qualifierStartAt } = contest
  if (result)
    return (
      <section aria-label="Kết quả của bạn" className="flex items-center gap-3.5 rounded-[18px] bg-apc-gold px-4 py-3">
        <b className="font-display text-[40px] font-extrabold leading-none">{result.points}</b>
        <p className="leading-[1.35]">
          <b className="block font-extrabold">{result.qualifier && result.final ? 'Tổng điểm hai vòng' : 'Điểm của bạn'}</b>
          {resultText(result)}
        </p>
      </section>
    )
  return (
    <section aria-label="Thông tin dự thi" className="rounded-[18px] bg-apc-gold-pale px-4 py-3">
      <b className="flex items-center gap-2 font-extrabold [overflow-wrap:anywhere]">
        <Icon name="terminal" className="text-[#6B4700]" />
        Tài khoản UMTOJ: {judgeAccount ?? 'đang chờ cấp'}
      </b>
      <p className="mt-0.5">
        {qualifierStartAt && `Vòng sơ loại online diễn ra ${formatDay(qualifierStartAt)}. `}
        {judgeAccount ? (
          umtojUrl && (
            <a href={umtojUrl} target="_blank" rel="noopener noreferrer" className="font-extrabold text-apc-blue underline underline-offset-2">
              Vào UMTOJ làm thử<span className="sr-only"> (mở tab mới)</span>
            </a>
          )
        ) : (
          'Tụi mình sẽ nhắn cho bạn qua Zalo trước ngày thi.'
        )}
      </p>
    </section>
  )
}
