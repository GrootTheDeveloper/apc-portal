import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { FaceRating } from '../../../../components/FaceRating'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { DOWNLOAD } from '../../../../hooks/usePrint'
import { useToast } from '../../../../hooks/useToast'
import { safeHttpUrl } from '../../../../lib/content'
import { formatCode, formatTime, formatWeekday } from '../../../../lib/format'
import { copyText } from '../../../../lib/zalo'
import { departmentText } from '../../../admin/events/eventText'
import type { PortalEventDetail } from '../types'
import { peopleText, timeOnDate } from './text'

// Các khối đổi theo trạng thái: cột phải trên máy tính, ngay dưới ngày giờ trên điện thoại.

const WHITE = '!bg-paper !text-ink hover:!bg-soft'
/** nút phụ trên nền xanh */
const GHOST = '!bg-transparent !text-paper !shadow-[inset_0_0_0_2px_rgb(255_255_255/0.55)] hover:!bg-paper/15'
const GOLD = '!min-h-[52px] !bg-apc-gold !text-ink hover:!bg-apc-gold-soft'

function useCopy() {
  const toast = useToast()
  return async (text: string, done: string) => toast((await copyText(text)) ? done : `Trình duyệt chưa cho chép tự động, bạn chép tay giúp nhé: ${text}`)
}

export function TicketCard({ event, canCancel, onCancel }: { event: PortalEventDetail; canCancel: boolean; onCancel: () => void }) {
  const copy = useCopy()
  const code = event.myRegistration?.registrationCode ?? ''

  async function invite() {
    const link = `${location.origin}${event.audience === 'PUBLIC' ? `/events/${event.slug}` : `/portal/events/${event.id}`}`
    const when = event.state === 'postponed' ? '' : `${formatWeekday(event.startAt)} lúc ${formatTime(event.startAt)} có `
    const text = `${when}${event.title}${event.location ? ` tại ${event.location}` : ''}. Bạn đi cùng mình nhé: ${link}`
    if (!navigator.share) return copy(text, 'Đã chép lời mời, bạn dán gửi bạn bè nhé')
    // Đóng bảng chia sẻ mà không gửi cũng rơi vào đây, không cần báo lỗi.
    await navigator.share({ text }).catch(() => undefined)
  }

  return (
    <section aria-label="Vé của bạn" className="overflow-hidden rounded-[18px] bg-ink text-paper lg:rounded-[22px]">
      <div className="px-3.5 pt-3.5 lg:px-5 lg:pb-3.5 lg:pt-[18px]">
        <h2 className="flex items-center gap-[7px] font-extrabold text-apc-gold-soft">
          <Icon name="confirmation_number" />
          <span className="lg:hidden">Bạn có chỗ rồi</span>
          <span className="max-lg:hidden">Vé của bạn</span>
        </h2>
        <p className="mt-0.5 text-[15px] text-apc-blue-pale max-lg:hidden">
          {event.location ? 'Khi tới nơi, bạn quét mã trên màn chiếu để điểm danh nhé.' : 'Tới giờ, bạn vào họp rồi nhập mã 6 số để điểm danh nhé.'}
        </p>
      </div>
      <div aria-hidden className="-mx-[11px] flex items-center max-lg:hidden">
        <span className="h-[22px] w-[22px] rounded-full bg-paper" />
        <span className="flex-1 border-t-2 border-dashed border-paper/45" />
        <span className="h-[22px] w-[22px] rounded-full bg-paper" />
      </div>
      <div className="grid grid-cols-2 items-center gap-2 px-3.5 pb-3 pt-1.5 lg:gap-y-2.5 lg:px-5 lg:pb-[18px] lg:pt-3.5">
        <p className="max-lg:col-span-2">
          <span className="block text-[14px] text-apc-blue-pale">Mã giữ chỗ</span>
          <b className="block whitespace-nowrap font-display text-[21px] font-extrabold leading-[1.1]">{formatCode(code)}</b>
        </p>
        <Button type="button" variant="outline" className={`${WHITE} lg:justify-self-end`} onClick={() => copy(code, 'Đã chép mã giữ chỗ')}>
          <Icon name="content_copy" className="text-[20px]" />
          Chép mã
        </Button>
        <Button type="button" variant="outline" className={`${WHITE} ${canCancel ? '' : 'lg:col-span-2'}`} onClick={invite}>
          <Icon name="share" className="text-[20px]" />
          Rủ bạn
        </Button>
        {canCancel && <CancelButton className="max-lg:hidden" onClick={onCancel} />}
        <p className="col-span-2 text-[14.5px] text-apc-blue-pale max-lg:hidden">
          {canCancel && (event.state === 'postponed' ? 'Nếu không chờ được ngày mới, bạn hủy giữ chỗ giúp tụi mình nhé. ' : `Bạn có thể hủy giữ chỗ đến ${timeOnDate(event.registrationClosesAt ?? event.endAt)}. `)}
          Mã này dùng để bạn xem lại, không cần đưa cho ai xem.
        </p>
      </div>
    </section>
  )
}

export const CancelButton = ({ className, onClick }: { className: string; onClick: () => void }) => (
  <Button type="button" variant="danger" className={`!px-3 ${className}`} onClick={onClick}>
    <Icon name="event_busy" className="text-[20px]" />
    Hủy giữ chỗ
  </Button>
)

/** Buổi trực tuyến: trước giờ chỉ biết mấy giờ mở link; tới giờ thì có link, Vào họp, Chép link. */
export function MeetingCard({ event, onEnterCode }: { event: PortalEventDetail; /** có khi còn điểm danh được mà ô nhập mã chưa mở */ onEnterCode?: (() => void) | undefined }) {
  const copy = useCopy()
  const url = safeHttpUrl(event.onlineUrl)
  const opensAt = event.onlineOpensAt ? formatTime(event.onlineOpensAt) : ''
  const frame = 'rounded-[18px] bg-ink px-3.5 text-paper lg:rounded-[22px] lg:bg-apc-blue lg:px-5 lg:py-[18px]'
  const chip = <span className="rounded-[7px] bg-apc-gold px-[9px] py-0.5 text-[14px] font-extrabold text-ink">Online</span>
  const label = (
    <p className="flex items-center gap-2 font-extrabold max-lg:hidden">
      <Icon name="videocam" className="text-[24px] text-apc-gold-soft" />
      Họp online
    </p>
  )

  if (!url) {
    return (
      <section aria-label="Họp online" className={`${frame} py-3.5`}>
        <div className="mb-1.5 flex items-center justify-between lg:hidden">
          {chip}
          <Icon name="videocam" className="text-[26px] text-apc-gold-soft" />
        </div>
        {label}
        <h2 className="font-extrabold lg:font-display lg:text-[29px] lg:leading-[1.15]">Link họp mở lúc {opensAt}</h2>
        <p className="mt-0.5 text-[15px] text-apc-blue-pale lg:text-paper">
          Khi đến giờ, nút Vào họp sẽ hiện <span className="lg:hidden">ở cuối trang này.</span>
          <span className="max-lg:hidden">ngay tại đây.</span>
        </p>
      </section>
    )
  }

  const address = <p className="truncate font-code text-[15px] font-bold">{url.replace(/^https?:\/\//i, '')}</p>
  const copyLink = () => copy(url, 'Đã chép link họp')
  return (
    <section aria-label="Họp online" className={`${frame} py-2.5`}>
      <div className="flex items-center gap-2 lg:hidden">
        {chip}
        <div className="min-w-0 flex-1">{address}</div>
        <Button type="button" variant="outline" className={`!px-3 ${WHITE}`} onClick={copyLink}>
          <Icon name="content_copy" className="text-[20px]" />
          Chép
        </Button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 max-lg:hidden">
        <div>
          {label}
          <h2 className="font-display text-[29px] font-extrabold leading-[1.15]">Bạn có thể vào họp rồi</h2>
          <p className="mt-1">
            Buổi họp bắt đầu lúc {formatTime(event.startAt)}. Link này mở từ {opensAt}, trước đó bạn chỉ thấy giờ mở link.
          </p>
        </div>
        <div className="my-1 rounded-xl bg-apc-blue-deep px-3 py-2.5">{address}</div>
        <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass('light', GOLD)}>
          <Icon name="videocam" />
          Vào họp
          <span className="sr-only">(mở tab mới)</span>
        </a>
        {onEnterCode && (
          <Button type="button" variant="outline" className={WHITE} onClick={onEnterCode}>
            <Icon name="dialpad" />
            Nhập mã 6 số để điểm danh
          </Button>
        )}
        <Button type="button" variant="outline" className={GHOST} onClick={copyLink}>
          <Icon name="content_copy" />
          Chép link
        </Button>
      </div>
    </section>
  )
}

const Quiet = ({ label, children }: { label: string; children: ReactNode }) => (
  <section aria-label={label} className="rounded-2xl bg-soft px-4 py-[13px] lg:px-[18px] lg:py-4">
    {children}
  </section>
)

/** Chưa giữ chỗ: còn bao nhiêu chỗ, hoặc vì sao chưa giữ được. */
export function SeatsCard({ event }: { event: PortalEventDetail }) {
  const { capacity, registeredCount, registrationOpensAt } = event
  const { title, note } = seatsText(event)
  return (
    <Quiet label="Chỗ ngồi">
      <p className="flex justify-between gap-3 font-extrabold">
        <span>{event.state === 'not_open' && registrationOpensAt ? `Mở giữ chỗ từ ${timeOnDate(registrationOpensAt)}` : title}</span>
        {event.audience === 'PUBLIC' && <span className="shrink-0 text-apc-blue">Miễn phí</span>}
      </p>
      {capacity !== null && (
        <div aria-hidden className="mt-[9px] h-[9px] overflow-hidden rounded-full bg-[#DDE4EE]">
          <div className="h-full rounded-full bg-apc-blue" style={{ width: `${Math.min(100, (registeredCount / capacity) * 100)}%` }} />
        </div>
      )}
      <p className="mt-2 text-[14.5px] text-muted">{note}</p>
    </Quiet>
  )
}

function seatsText({ state, seatsLeft, capacity, audience }: PortalEventDetail) {
  if (state === 'full') return { title: 'Hết chỗ rồi', note: 'Buổi này đã đủ người. Nếu có bạn hủy, chỗ trống sẽ hiện lại ở đây.' }
  if (state === 'not_open') return { title: 'Chưa mở giữ chỗ', note: 'Bạn quay lại lúc đó để giữ chỗ nhé.' }
  if (state === 'closed') return { title: 'Đã hết hạn giữ chỗ', note: 'Nếu bạn vẫn muốn tham gia, bạn nhắn người phụ trách hỏi giúp nhé.' }
  return {
    title: seatsLeft === null ? 'Còn chỗ cho bạn' : `Còn ${seatsLeft} trên ${capacity} chỗ`,
    note: audience === 'PUBLIC' ? 'Mọi người đều có thể tham gia, bạn cứ rủ thêm bạn bè đi cùng.' : 'Buổi này dành cho các bạn trong CLB.',
  }
}

export function FreeCard({ event }: { event: PortalEventDetail }) {
  return (
    <Quiet label="Chỗ ngồi">
      <p className="font-extrabold">Bạn không cần giữ chỗ</p>
      <p className="mt-1 text-[14.5px] text-muted">
        {event.audience === 'DEPARTMENT' ? `Buổi này chỉ các bạn ${departmentText(event.departmentName ?? undefined)} thấy, tới giờ bạn cứ đến nhé.` : 'Cả CLB đều có chỗ, tới giờ bạn cứ đến nhé.'}
      </p>
    </Quiet>
  )
}

/** Đang diễn ra mà không còn nhập mã: đã ghi có mặt, hoặc đã chốt. */
export function PresentCard({ event }: { event: PortalEventDetail }) {
  const present = event.myAttendance === 'PRESENT'
  const at = event.myRegistration?.checkedInAt
  return (
    <section role="status" className="flex items-center gap-3 rounded-[18px] bg-ink px-4 py-3.5 text-paper lg:px-5 lg:py-[18px]">
      <Icon name={present ? 'how_to_reg' : 'fact_check'} className="text-[30px] text-apc-gold-soft" />
      <div>
        <h2 className="font-display text-[21px] font-bold leading-tight">{present ? 'Bạn đã có mặt' : 'Buổi này đã chốt điểm danh'}</h2>
        <p className="text-apc-blue-pale">
          {present ? `Tụi mình đã ghi nhận${at ? ` lúc ${formatTime(at)}` : ''}, chúc bạn vui nhé.` : 'Nếu bạn có tới mà chưa được ghi tên, bạn báo lại ngay bên dưới nhé.'}
        </p>
      </div>
    </section>
  )
}

export function CancelledCard({ event }: { event: PortalEventDetail }) {
  return (
    <Quiet label="Vì sao hủy">
      <h2 className="font-extrabold text-apc-red-deep">{event.myRegistration?.status === 'REGISTERED' ? 'Chỗ của bạn đã được hủy' : 'Buổi này không diễn ra'}</h2>
      <p className="[overflow-wrap:anywhere]">
        {event.cancelReason && `${event.cancelReason.trim().replace(/\.$/, '')}. `}
        Khi có ngày mới, tụi mình sẽ báo trong nhóm Zalo nhé.
      </p>
    </Quiet>
  )
}

export function SurveyBox({ eventId, title, onAnswered }: { eventId: string; title: string; onAnswered: () => void }) {
  return (
    <section className="grid rounded-2xl bg-apc-gold-pale px-3 py-3 lg:px-[18px] lg:py-4">
      <h2 className="font-display text-[20px] font-bold leading-tight lg:text-[21px]">Buổi này thế nào?</h2>
      <p className="text-[14.5px] text-[#6B4700] max-lg:order-last max-lg:mt-2">Bạn chạm một biểu tượng là được ghi nhận ngay, không ai biết bạn chọn mức nào.</p>
      <FaceRating eventId={eventId} title={title} onAnswered={onAnswered} />
    </section>
  )
}

export function CertificateBox({ to }: { to: string }) {
  return (
    <section className="rounded-[22px] bg-apc-blue px-5 py-[18px] text-paper max-lg:hidden">
      <p className="flex items-center gap-2 font-extrabold text-apc-gold-soft">
        <Icon name="workspace_premium" className="text-[24px]" />
        Bạn đã có mặt
      </p>
      <h2 className="text-balance font-display text-[29px] font-extrabold leading-[1.1]">Giấy xác nhận của bạn đã sẵn sàng</h2>
      <p className="mt-1.5 text-apc-blue-pale">Giấy do CLB cấp, bạn có thể in ra hoặc gửi cho khoa đều được.</p>
      <Link to={to} state={DOWNLOAD} className={buttonClass('light', `mt-3 w-full ${GOLD}`)}>
        <Icon name="download" />
        Tải giấy xác nhận
      </Link>
      <Link to={to} className={buttonClass('outline', `mt-2 w-full ${GHOST}`)}>
        <Icon name="visibility" />
        Xem giấy
      </Link>
    </section>
  )
}

/** Ai cùng tham gia: chỉ hiện tên người đồng ý công khai, còn lại là số đếm. */
export function PeopleCard({ event, past, className }: { event: PortalEventDetail; past: boolean; className: string }) {
  const count = past ? (event.presentCount ?? 0) : event.needsSeat ? event.registeredCount : (event.audienceCount ?? 0)
  if (past && count === 0) return null
  const title = past ? 'Những bạn đã tham gia' : event.needsSeat ? 'Các bạn cùng tham gia' : event.audience === 'CLUB' ? 'Cả CLB cùng tham gia' : 'Cả ban cùng tham gia'
  const names = peopleText(event.attendees, count)
  return (
    <section className={`rounded-2xl bg-soft px-[18px] py-4 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[21px] font-bold leading-tight">{title}</h2>
        {count > 0 && <b className="font-display text-[30px] font-extrabold leading-none text-apc-blue">{count}</b>}
      </div>
      {count === 0 && <p className="mt-1 text-[15px]">Chưa có bạn nào giữ chỗ, bạn mở hàng nhé.</p>}
      {names && (
        <div className="mt-2.5 flex items-center gap-2.5">
          <span className="flex shrink-0">
            {event.attendees.map((person, index) => (
              <PersonAvatar key={person.id} name={person.fullName} src={person.avatarUrl} size={40} className={`ring-[3px] ring-paper ${index > 0 ? '-ml-[9px]' : ''}`} />
            ))}
          </span>
          <span className="min-w-0 text-[15px]">{names}</span>
        </div>
      )}
    </section>
  )
}

const BANNERS = {
  blue: 'bg-apc-blue-pale text-[#0B4A94]',
  gold: 'bg-apc-gold text-ink',
  red: 'bg-apc-red-pale text-apc-red-deep',
}

export function Banner({ tone, icon, title, children }: { tone: keyof typeof BANNERS; icon: string; title: string; children: ReactNode }) {
  return (
    <div role="status" className={`mb-2.5 flex items-center gap-3 rounded-[14px] px-3.5 py-2.5 lg:mb-3.5 ${BANNERS[tone]}`}>
      <Icon name={icon} className="text-[24px]" />
      <p className="min-w-0 leading-snug [overflow-wrap:anywhere]">
        <b className="block font-extrabold">{title}</b>
        <span className="text-[15px]">{children}</span>
      </p>
    </div>
  )
}
