import { Link } from 'react-router-dom'

import { useSiteText } from '../hooks/useSite'
import { applyPath, type OpenRound, shortDate } from '../layouts/siteData'
import { buttonClass } from './buttonClass'
import { Icon } from './Icon'

type Band = { lead: string; mark: string; image: string; width: number; height: number }

// Lời mời cuối trang, mỗi trang một câu và một linh vật. Trang không có ở đây thì không có dải.
const BANDS: Readonly<Record<string, Band>> = {
  '/about': { lead: 'Vào APC', mark: 'với tụi mình.', image: 'song_vay', width: 316, height: 420 },
  '/about/years': { lead: 'Muốn góp mặt ở năm sau?', mark: 'Vào APC với tụi mình.', image: 'nang_gio', width: 294, height: 320 },
  '/people': { lead: 'Muốn sinh hoạt cùng', mark: 'mọi người ở đây?', image: 'nang_comat', width: 318, height: 420 },
  '/events': { lead: 'Bạn muốn dự cả buổi nội bộ?', mark: 'Vào APC với tụi mình.', image: 'nang_ve', width: 406, height: 420 },
  '/news': { lead: 'Bạn muốn vào APC', mark: 'với tụi mình?', image: 'nang_thu', width: 293, height: 420 },
  '/projects': { lead: 'Bạn muốn cùng làm dự án?', mark: 'Vào APC với tụi mình.', image: 'song_day', width: 274, height: 320 },
}

// Mọi bài trong /news, mọi dự án dùng chung một câu.
const NEWS_BAND: Band = { lead: 'Bạn muốn vào APC', mark: 'với tụi mình?', image: 'nang_ve', width: 406, height: 420 }

const PROJECT_BAND: Band = { lead: 'Bạn muốn cùng làm dự án?', mark: 'Vào APC với tụi mình.', image: 'nang_chi', width: 620, height: 640 }

/** Nút vàng của dải: đợt đang mở thì nộp đơn luôn, không có đợt thì ghi tên chờ nhắc. */
function JoinButton({ round, className }: { round: OpenRound; className: string }) {
  return (
    <Link to={round ? applyPath(round) : round === null ? '/recruitment/remind' : '/recruitment'} className={buttonClass('light', `!min-h-14 !bg-apc-gold !text-[18px] hover:!text-ink ${className}`)}>
      {round ? 'Nộp đơn gia nhập APC' : round === null ? 'Nhắc mình đợt sau' : 'Gia nhập APC'}
      <Icon name="arrow_forward" />
    </Link>
  )
}

const headingClass = 'font-display font-extrabold leading-[1.08] tracking-[-0.02em]'
const markClass = 'mt-[0.09em] inline-block rounded-[0.12em] bg-apc-gold px-[0.15em] pb-[0.05em] text-ink'

/** Mảnh lửa của logo phóng to, chìm trong nền đỏ. */
export function Shard({ className, eager = false }: { className: string; eager?: boolean }) {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <img alt="" loading={eager ? 'eager' : 'lazy'} src="/assets/mascot/manh_do.webp" width={560} height={503} className={`pointer-events-none absolute max-w-none ${className}`} />
    </div>
  )
}

/** Dải mời của khung trang công khai, chọn theo đường dẫn. */
export function JoinBand({ path, round }: { path: string; round: OpenRound }) {
  const band = BANDS[path] ?? (path.startsWith('/news/') ? NEWS_BAND : path.startsWith('/projects/') ? PROJECT_BAND : undefined)
  return band ? <JoinStrip band={band} round={round} /> : null
}

/** Dải mời vào CLB ở cuối trang, linh vật đứng trên chân trang và nhô qua mép trên. */
export function JoinStrip({ band, round }: { band: Band; round: OpenRound }) {
  return (
    <aside aria-label="Gia nhập APC" className="join-band relative mt-14 bg-apc-red text-paper">
      <Shard className="-right-10 -top-28 w-[480px] max-md:-right-16 max-md:-top-10 max-md:w-[290px]" />
      <div className="relative mx-auto max-w-[1584px] px-4 py-7 md:px-8 md:py-11 lg:pr-[270px]">
        <div className="flex flex-col items-start gap-5 lg:flex-row lg:items-center lg:gap-8">
          <p className={`${headingClass} relative z-[1] text-[clamp(28px,3.4vw,44px)]`}>
            {/* Điện thoại: câu đầu chừa chỗ cho linh vật, câu nhấn nằm trọn một dòng, đè lên chân linh vật. */}
            <span className="text-balance max-md:block max-md:pr-[130px]">{band.lead}</span> <br className="max-md:hidden lg:hidden" />
            <span className={`${markClass} max-md:whitespace-nowrap ${band.mark.length > 22 ? 'max-md:text-[min(28px,6.6vw)]' : 'max-md:text-[min(28px,8.2vw)]'}`}>{band.mark}</span>
          </p>
          <JoinButton round={round} className="relative z-[1] max-md:w-full lg:shrink-0" />
        </div>
        <img
          alt=""
          loading="lazy"
          src={`/assets/mascot/${band.image}.webp`}
          width={band.width}
          height={band.height}
          className="pointer-events-none absolute right-2 h-[130px] w-auto max-md:-top-5 md:bottom-0 md:right-8 md:h-[190px] lg:h-[212px]"
        />
      </div>
    </aside>
  )
}

/** Bản lớn ở cuối trang chủ: thêm một câu và link xem lại đơn. */
export function HomeJoinBand({ round }: { round: OpenRound }) {
  const t = useSiteText('home')
  return (
    <section aria-label="Gia nhập APC" className="relative bg-apc-red text-paper lg:mt-11">
      <Shard className="-right-8 -top-16 w-[560px] max-lg:-bottom-16 max-lg:-right-16 max-lg:top-auto max-lg:w-[330px]" />
      <div className="relative mx-auto max-w-[1584px] px-4 pb-[190px] pt-8 md:px-8 lg:py-[50px]">
        <div className="max-w-[640px]">
          <h2 className={`${headingClass} text-[clamp(36px,4.4vw,56px)]`}>
            {t('join.title')}
            <br />
            <span className={markClass}>{t('join.mark')}</span>
          </h2>
          <p className="mt-4 text-[clamp(16px,1.5vw,19px)] leading-normal text-[#FFE9E2]">
            {t('join.text')}{' '}
            {round ? `Tụi mình nhận đơn tới ${shortDate(round.closesAt)}, điền đơn mất khoảng 3 phút.` : 'Bạn cứ để lại tên, khi mở đợt sau tụi mình sẽ nhắn bạn ngay.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 max-md:justify-center">
            <JoinButton round={round} className="max-md:w-full" />
            <Link to="/lookup" className="inline-flex min-h-11 items-center text-[17px] font-extrabold underline decoration-2 underline-offset-[5px] hover:text-apc-gold-soft">
              Xem lại đơn, vé
            </Link>
          </div>
        </div>
        <img
          alt=""
          loading="lazy"
          src="/assets/mascot/nhom_chung.webp"
          width={726}
          height={640}
          className="pointer-events-none absolute bottom-0 right-2 h-[168px] w-auto lg:right-[76px] lg:h-[392px]"
        />
      </div>
    </section>
  )
}
