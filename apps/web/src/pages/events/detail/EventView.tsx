import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { EventCard } from '../../../components/EventCard'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { safeHttpUrl } from '../../../lib/content'
import { eventIcon } from '../../../lib/eventVisual'
import { departmentText } from '../../admin/events/eventText'
import { mapUrl, onCampus } from '../../lookup/states'
import { EventCover } from '../../portal/events/EventCover'
import { Mark } from '../list/EventsHero'
import { typeLabel } from '../text'
import { type EventDetail, type EventListItem, guestState, seatChip } from '../types'

const CHIP = 'whitespace-nowrap rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold'
const heading = 'text-balance font-display text-[31px] font-extrabold leading-[1.04] tracking-[-0.02em] lg:text-[44px]'

const STEPS = [
  { box: 'bg-apc-red-pale', dot: 'bg-apc-red text-paper' },
  { box: 'bg-apc-gold-pale', dot: 'bg-apc-gold text-ink' },
  { box: 'bg-apc-blue-pale', dot: 'bg-apc-blue text-paper' },
]

type EventViewProps = {
  event: EventDetail
  /** thẻ giờ và nút giữ chỗ */
  action: ReactNode
  back?: { to: string; label: string }
  others?: { items: EventListItem[]; from: string }
  fanpage?: string | undefined
}

/** Trang của một buổi như khách thấy; trang xem trước của quản trị dùng lại nguyên khối này. */
export function EventView({ event, action, back, others, fanpage }: EventViewProps) {
  const state = guestState(event)
  const chip = seatChip(event)
  const over = state === 'past' || state === 'cancelled'
  const who = state === 'members_only' ? 'Dành cho thành viên APC, miễn phí' : 'Ai cũng tham gia được, miễn phí'
  const cover = (className: string) => (
    <EventCover event={event} sizes="(min-width: 1024px) 820px, 100vw" className={`[&.bg-apc-blue]:bg-ink ${state === 'cancelled' ? 'grayscale' : ''} ${className}`} />
  )
  return (
    <>
      {/* Điện thoại: ảnh bìa đứng yên dưới thanh đầu trang, phần còn lại là tấm thẻ trượt đè lên. */}
      <div className="sticky top-0 z-0 h-[clamp(232px,66vw,320px)] sm:hidden">{cover(`h-full [div&]:pb-6 ${back ? '[div&]:pt-[72px]' : ''}`)}</div>
      <div className="max-sm:relative max-sm:z-10 max-sm:-mt-6 max-sm:rounded-t-[24px] max-sm:bg-paper sm:contents">
        <section className="relative bg-apc-blue px-4 pb-[112px] max-sm:rounded-[inherit] text-paper md:px-8 lg:pb-[170px]">
          <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[inherit]">
            <img alt="" src="/assets/mascot/manh_xanh.webp" width={560} height={507} className="absolute -right-[46px] -top-4 w-[230px] max-w-none lg:-right-[60px] lg:-top-[34px] lg:w-[480px]" />
          </div>
          <div className="relative mx-auto w-full max-w-container-max pt-2 lg:pt-[18px]">
            {!over && <img alt="" src="/assets/mascot/nang_ve.webp" width={406} height={420} className="pointer-events-none absolute -right-2 top-0 h-[100px] w-auto max-sm:hidden lg:hidden" />}
            <div className="lg:max-w-[min(760px,calc(100%-430px))]">
              {back && (
                <Link data-back to={back.to} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-paper hover:text-paper hover:underline">
                  <Icon name="arrow_back" className="text-[20px]" />
                  {back.label}
                </Link>
              )}
              <p className="mb-2 mt-1.5 flex flex-wrap gap-[7px] sm:pr-[90px] lg:mb-2.5 lg:mt-3.5 lg:pr-0">
                <span className={`${CHIP} bg-paper text-[#0B4A94]`}>{typeLabel(event.eventType)}</span>
                {chip && <span className={`${CHIP} ${chip.className}`}>{chip.label}</span>}
              </p>
              <h1 className="text-balance font-display text-[34px] font-extrabold leading-[1.04] tracking-[-0.02em] [overflow-wrap:anywhere] sm:max-lg:pr-[70px] lg:text-[56px]">{event.title}</h1>
              {!over && (
                <p className="mt-1.5 lg:mt-2">
                  <Mark className="font-display text-[min(20px,5.4vw)] font-extrabold leading-[1.15] lg:text-[32px] lg:leading-[1.05]">{who}.</Mark>
                </p>
              )}
              {event.summary && <p className="mt-3.5 text-[19px] font-bold leading-normal text-[#E4EFFC] max-lg:hidden">{event.summary}</p>}
            </div>
          </div>
        </section>

        <div className="relative z-[1] -mt-[84px] px-4 md:px-8 lg:-mt-[126px]">
          <div className="mx-auto w-full max-w-container-max">
            {/* Màn hẹp xếp một cột: thẻ giờ, ảnh và nội dung, rồi mới tới địa điểm. */}
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 lg:grid-cols-[minmax(0,1fr)_384px]">
              <aside aria-label="Giờ, chỗ và địa điểm" className="max-lg:contents lg:sticky lg:top-24 lg:order-2 lg:-mt-[70px] lg:grid lg:gap-3.5">
                <div className="relative max-lg:order-1">
                  {!over && <img alt="" src="/assets/mascot/nang_ve.webp" width={406} height={420} className="pointer-events-none absolute -top-[161px] right-[34px] h-[168px] w-auto max-lg:hidden" />}
                  {action}
                </div>
                <div className="grid gap-3.5 max-lg:order-3 max-lg:mt-3.5">
                  <Place event={event} />
                  {fanpage && <AskFanpage href={fanpage} />}
                  {event.partner && <Partner partner={event.partner} />}
                  {!over && (
                    <p className="flex gap-2.5 px-1.5 text-[15px] text-muted">
                      <Icon name="photo_camera" />
                      Trong buổi tụi mình có chụp ảnh, nếu bạn không muốn lên hình thì cứ báo tụi mình nhé.
                    </p>
                  )}
                </div>
              </aside>
              <div className="min-w-0 max-lg:order-2 max-lg:mt-3.5 lg:order-1">
                {cover('rounded-[20px] max-sm:hidden sm:h-[320px] lg:h-[430px]')}
                <Program event={event} who={over ? null : who} />
                <Host event={event} />
              </div>
            </div>

            {others && others.items.length > 0 && (
              <section className="mt-9 lg:mt-[60px]">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-x-5 lg:mb-6">
                  <h2 className={heading}>
                    Các buổi khác <span className="text-apc-red">sắp tới</span>
                  </h2>
                  <Link to="/events" className="inline-flex min-h-11 items-end text-[17px] font-extrabold text-apc-red underline underline-offset-2 max-lg:hidden">
                    Xem cả lịch →
                  </Link>
                </div>
                <ul className="grid gap-x-[22px] gap-y-[18px] sm:grid-cols-2 lg:grid-cols-3">
                  {others.items.map((item) => (
                    <li key={item.slug} className="min-w-0">
                      <EventCard event={item} coverClass="sm:h-[200px]" linkState={{ from: others.from }} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

/** Từng phần của buổi, mang gì theo, ai đi được, rồi tới phần mô tả dài. */
function Program({ event, who }: { event: EventDetail; who: string | null }) {
  const notes = [
    { icon: 'backpack', label: 'Mang theo', text: event.bringNote },
    { icon: 'group', label: 'Ai đi được', text: who },
  ].filter((note) => note.text)
  // Câu đã nằm ở đầu trang hoặc ở phần người đứng lớp thì không kể lại.
  const story = event.description.split(/\n{2,}/).filter((part) => ![event.summary, event.speakerNote].includes(part.trim())).join('\n\n')
  return (
    <section className="mt-9 lg:mt-11">
      <h2 className={`${heading} mb-4 lg:mb-6`}>
        Buổi này <span className="text-apc-red">có gì</span>
      </h2>
      {event.agenda.length > 0 && (
        <ol className="mb-2.5 grid gap-2.5 sm:grid-cols-2 lg:mb-3 lg:grid-cols-3 lg:gap-3">
          {event.agenda.map((step, index) => {
            const look = STEPS[index % STEPS.length]!
            return (
              <li key={index} className={`flex items-center gap-3.5 rounded-[20px] px-4 py-3.5 lg:block lg:px-5 lg:pb-5 lg:pt-[18px] ${look.box}`}>
                <span aria-hidden className={`grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full font-display text-[23px] font-extrabold leading-[1.05] lg:h-[58px] lg:w-[58px] lg:text-[29px] ${look.dot}`}>
                  {index + 1}
                </span>
                <span className="min-w-0 font-extrabold leading-[1.35] [overflow-wrap:anywhere] lg:mt-3 lg:block lg:text-[18px]">{step}</span>
              </li>
            )
          })}
        </ol>
      )}
      {notes.length > 0 && (
        <ul className="grid gap-2.5 sm:grid-cols-2 lg:gap-3">
          {notes.map((note) => (
            <li key={note.label} className="flex items-center gap-[13px] rounded-[20px] bg-soft px-[18px] py-4">
              <Icon name={note.icon} className="text-[30px] text-apc-blue" />
              <span className="min-w-0">
                <span className="block text-[14.5px] font-bold text-muted">{note.label}</span>
                <b className="text-[17px] leading-snug [overflow-wrap:anywhere]">{note.text}</b>
              </span>
            </li>
          ))}
        </ul>
      )}
      {story && <p className="mt-5 max-w-[68ch] whitespace-pre-line text-[17px] leading-relaxed first:mt-0 [overflow-wrap:anywhere]">{story}</p>}
    </section>
  )
}

const TAUGHT = ['Workshop', 'Training', 'Tech Talk']

const sameName = (a: string, b: string) => a.trim().normalize().toLowerCase() === b.trim().normalize().toLowerCase()

function Host({ event }: { event: EventDetail }) {
  const name = event.speaker ?? (event.departmentName && departmentText(event.departmentName))
  const organizers = event.organizers ?? []
  if (!name && organizers.length === 0) return null
  // Người đứng lớp là thành viên thì thẻ lớn dẫn sang trang của bạn ấy, danh sách bên dưới không kể lại.
  const speaker = event.speaker ? organizers.find((person) => sameName(person.fullName, event.speaker!)) : undefined
  const team = organizers.filter((person) => person !== speaker)
  const note = event.speakerNote ?? (event.speaker ? null : event.departmentDescription)
  return (
    <section className="mt-9 lg:mt-11">
      <h2 className={`${heading} mb-4 lg:mb-6`}>
        Ai <span className="text-apc-red">{name && (event.speaker || TAUGHT.includes(event.eventType)) ? 'đứng lớp' : 'tổ chức'}</span>
      </h2>
      {name && <div className="flex items-stretch gap-3.5 overflow-hidden rounded-[20px] bg-ink text-paper lg:gap-[22px]">
        <span aria-hidden className="flex w-[112px] shrink-0 items-end justify-center bg-apc-gold lg:w-[200px]">
          {speaker?.avatarUrl ? (
            <img alt="" loading="lazy" src={speaker.avatarUrl} className="h-full w-full object-cover" />
          ) : (
            <img alt="" loading="lazy" src="/assets/mascot/song_code.webp" width={183} height={164} className="h-[104px] w-auto max-w-full object-contain lg:h-[164px]" />
          )}
        </span>
        <div className="flex min-h-[112px] min-w-0 flex-col justify-center py-3 pr-3.5 lg:min-h-[180px] lg:pr-[22px]">
          <b className="font-display text-[22px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] lg:text-[30px]">
            {speaker ? (
              <Link to={`/people/${speaker.shareCode}`} className="text-paper underline underline-offset-4 hover:text-paper">
                {name}
              </Link>
            ) : (
              name
            )}
          </b>
          {note && <p className="mt-1 text-[15.5px] leading-normal [overflow-wrap:anywhere] lg:mt-1.5 lg:text-[17px]">{note}</p>}
        </div>
      </div>}
      {team.length > 0 && (
        <ul aria-label="Ban tổ chức" className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:mt-3 lg:grid-cols-3 lg:gap-3">
          {team.map((person) => (
            <li key={person.shareCode} className="min-w-0">
              <Link to={`/people/${person.shareCode}`} className="news-card flex h-full items-center gap-3 rounded-[20px] bg-soft px-4 py-3 text-ink hover:text-ink">
                <PersonAvatar name={person.fullName} src={person.avatarUrl} size={52} />
                <span className="min-w-0 leading-snug [overflow-wrap:anywhere]">
                  <b className="block text-[17px]">{person.fullName}</b>
                  <span className="text-[14.5px] font-bold text-muted">{person.label}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Place({ event }: { event: EventDetail }) {
  const { location } = event
  if (!location && guestState(event) === 'past') return null
  // Buổi trực tuyến không có đường để chỉ, trừ khi vẫn có phòng ở trường.
  const map = location && (!event.isOnline || onCampus(location)) && (safeHttpUrl(event.mapUrl) ?? mapUrl(location))
  return (
    <section aria-label="Địa điểm" className="rounded-[20px] bg-soft px-5 py-[18px]">
      <b className="block font-display text-[20px] font-bold leading-[1.12] [overflow-wrap:anywhere]">{location ?? (event.isOnline ? 'Online' : 'Chưa có địa điểm')}</b>
      {location && onCampus(location) && <p className="mt-0.5">Tòa nhà Sáng tạo, Trường Đại học Quản lý và Công nghệ TP.HCM</p>}
      {!location && <p className="mt-0.5">{event.isOnline ? 'Link nằm trên vé của bạn sau khi giữ chỗ.' : 'Khi có nơi tổ chức, tụi mình sẽ ghi ở đây.'}</p>}
      {map && (
        <a href={map} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'mb-1 mt-3 w-full !text-[16px]')}>
          <Icon name="near_me" className="text-[21px]" />
          Chỉ đường
          <span className="sr-only"> (mở tab mới)</span>
        </a>
      )}
    </section>
  )
}

function AskFanpage({ href }: { href: string }) {
  return (
    <div className="flex items-center gap-[13px] max-lg:gap-1.5 lg:rounded-[20px] lg:bg-soft lg:px-[18px] lg:py-4">
      <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-paper max-lg:hidden">
        <span className="mark-stack w-[33px]">
          {['red', 'gold', 'blue'].map((color) => (
            <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
          ))}
        </span>
      </span>
      <p className="lg:leading-[1.35]">
        <span className="lg:hidden">Bạn còn thắc mắc? </span>
        <b className="block max-lg:hidden">Có gì chưa rõ?</b>
        <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-2 lg:-mb-2 lg:min-h-8">
          Nhắn fanpage
          <span className="sr-only"> (mở tab mới)</span>
        </a>
      </p>
    </div>
  )
}

function Partner({ partner }: { partner: NonNullable<EventDetail['partner']> }) {
  const [broken, setBroken] = useState(false)
  const url = safeHttpUrl(partner.url ?? null)
  return (
    <section aria-label="Đơn vị đồng hành" className="flex items-center gap-[13px] rounded-[20px] bg-soft px-[18px] py-3.5">
      <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-apc-blue-pale">
        <img alt="" src={partner.logoUrl && !broken ? partner.logoUrl : eventIcon('Giao lưu').src} onError={() => setBroken(true)} className="max-h-11 max-w-12 object-contain" />
      </span>
      <p className="min-w-0 leading-[1.35] [overflow-wrap:anywhere]">
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="block font-bold text-ink underline underline-offset-2">
            {partner.name}
            <span className="sr-only"> (mở tab mới)</span>
          </a>
        ) : (
          <b className="block">{partner.name}</b>
        )}
        {partner.contribution}
      </p>
    </section>
  )
}
