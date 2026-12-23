import { useState } from 'react'

import { eventPhoto } from '../lib/eventVisual'
import { formatCode, formatTime, formatWeekday, isDateOnly, vnParts, weekdayName } from '../lib/format'
import { uploadedImage } from '../lib/image'
import { copyText } from '../lib/zalo'
import { Button } from './Button'
import { DateBlock } from './DateBlock'
import { Icon } from './Icon'

export type TicketEvent = {
  title: string
  eventType: string
  coverImageUrl: string | null
  startAt: string
  endAt: string
  /** giờ cũ, khi buổi vừa đổi giờ */
  previousStartAt?: string | null
  /** có mặt từ; trống thì tính trước giờ bắt đầu 15 phút */
  arriveAt?: string | null
  /** đang hoãn: ngày giờ cũ không còn đúng */
  postponedAt?: string | null
  location: string | null
}

const QUARTER = 15 * 60_000

/** Giờ của buổi trên vé; vừa đổi giờ thì giờ cũ gạch ngang, khác ngày thì ghi đủ ngày. */
function TicketTime({ startAt, previousStartAt }: Pick<TicketEvent, 'startAt' | 'previousStartAt'>) {
  if (!previousStartAt || previousStartAt === startAt)
    return (
      <>
        {weekdayName(startAt)}, {formatTime(startAt)}
      </>
    )
  const [before, after] = [vnParts(previousStartAt), vnParts(startAt)]
  const sameDay = before.day === after.day && before.month === after.month
  return (
    <>
      <s className="opacity-70">
        <span className="sr-only">Giờ cũ: </span>
        {sameDay ? weekdayName(previousStartAt) : formatWeekday(previousStartAt)}, {formatTime(previousStartAt)}
      </s>{' '}
      <b className="text-apc-gold-soft">
        <span className="sr-only">Giờ mới: </span>
        {sameDay ? formatTime(startAt) : `${weekdayName(startAt)}, ${formatTime(startAt)}`}
      </b>
    </>
  )
}

/**
 * Vé của một buổi: ảnh, ngày giờ, nơi, và mã kèm nút chép. Dùng cho khách sau khi giữ chỗ và khi xem lại.
 *   <TicketCard event={event} code={registrationCode} />
 */
export function TicketCard({ event, code, codeLabel = 'Mã giữ chỗ' }: { event: TicketEvent; code: string; codeLabel?: string }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const shownCode = formatCode(code)
  // Buổi đổi giờ thì giờ có mặt nhập trước đó có thể đã cũ, nên tính lại từ giờ mới.
  const dateOnly = isDateOnly(event)
  const arriveAt = (!event.previousStartAt && event.arriveAt) || new Date(new Date(event.startAt).getTime() - QUARTER)
  return (
    <article className="overflow-hidden rounded-[22px] bg-ink text-paper">
      <img {...uploadedImage(eventPhoto(event.eventType, event.coverImageUrl), '460px')} alt="" width={460} height={180} className="h-[180px] w-full object-cover" />
      <div className="flex items-center gap-4 px-5 pb-4 pt-[18px]">
        {!event.postponedAt && <DateBlock value={event.startAt} />}
        <div className="min-w-0">
          <h2 className="text-balance font-display text-[23px] font-bold leading-[1.12] [overflow-wrap:anywhere]">{event.title}</h2>
          <p className="mt-1 text-apc-blue-pale">
            {event.postponedAt ? 'Chưa có ngày mới' : dateOnly ? formatWeekday(event.startAt) : <TicketTime startAt={event.startAt} previousStartAt={event.previousStartAt} />}
            <br />
            {!event.location ? 'Online' : event.postponedAt || dateOnly ? event.location : `${event.location}, có mặt từ ${formatTime(arriveAt)}`}
          </p>
        </div>
      </div>
      <div aria-hidden className="-mx-[11px] flex items-center">
        <span className="h-[22px] w-[22px] rounded-full bg-paper" />
        <span className="flex-1 border-t-2 border-dashed border-paper/45" />
        <span className="h-[22px] w-[22px] rounded-full bg-paper" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pb-[18px] pt-3">
        <div>
          <p className="text-[14px] text-apc-blue-pale">{codeLabel}</p>
          <p className="select-all whitespace-nowrap font-display text-[19px] font-extrabold leading-tight">{shownCode}</p>
        </div>
        <Button type="button" variant="light" className="!min-h-11 !px-4 !text-[15.5px] !shadow-none" onClick={() => void copyText(shownCode).then(setCopied)}>
          <Icon name={copied ? 'check' : 'content_copy'} className="text-[20px]" />
          <span aria-live="polite">{copied ? 'Đã chép' : 'Chép mã'}</span>
        </Button>
        {copied === false && (
          <p role="alert" className="basis-full text-[14.5px] text-apc-gold-soft">
            Máy chưa cho chép tự động, bạn giữ vào mã để chép giúp tụi mình nhé.
          </p>
        )}
      </div>
    </article>
  )
}
