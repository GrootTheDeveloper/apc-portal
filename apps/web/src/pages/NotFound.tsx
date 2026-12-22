import { Link } from 'react-router-dom'

import { buttonClass } from '../components/buttonClass'
import { Icon } from '../components/Icon'
import { PageTitle } from '../components/Seo'
import { StatusScreen } from '../components/StatusScreen'
import { SiteSearch } from '../layouts/SiteSearch'

/** PAGE-SYS-02. Dữ liệu ngoài phạm vi ban cũng hiện trang này (API trả 404). `compact` khi nằm trong khung portal/quản trị. */
export function NotFound({ compact = false, home = '/' }: { compact?: boolean; home?: string }) {
  if (compact)
    return (
      <StatusScreen
        compact
        code="404"
        title="Không tìm thấy trang"
        text="Có thể đường dẫn bị gõ sai, hoặc nội dung này không còn ở đây nữa."
        action={
          <Link className={buttonClass()} to={home}>
            {home === '/' ? 'Về trang chủ' : 'Về trang đầu khu này'}
          </Link>
        }
      />
    )
  return (
    <main className="no-banner relative grid min-h-[calc(100svh-72px)] place-items-center overflow-hidden bg-apc-gold px-5 pb-10 pt-6 text-center">
      <PageTitle title="Không tìm thấy trang" />
      <img aria-hidden alt="" src="/assets/mascot/manh_vang.webp" width={560} height={522} className="pointer-events-none absolute -top-5 left-5 w-[420px] max-w-none md:left-1/2 md:w-[760px] md:-translate-x-1/2" />
      <div className="relative w-full max-w-[440px]">
        <img alt="" src="/assets/mascot/song_tim.webp" width={288} height={320} className="mx-auto h-[220px] w-auto" />
        <h1 className="mt-3.5 font-display text-[37px] font-extrabold leading-[1.04] tracking-[-0.015em]">
          Không tìm thấy
          <br />
          <span className="mt-[0.09em] inline-block rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em] text-paper">trang bạn cần tìm.</span>
        </h1>
        <p className="mb-4 mt-2.5 leading-normal">Có thể đường dẫn bị gõ sai, hoặc tụi mình đã dời trang này đi nơi khác.</p>
        <SiteSearch />
        <div className="mt-3.5 grid gap-3">
          <Link className={buttonClass('primary', '!min-h-[50px]')} to={home}>
            <Icon name="home" className="text-[21px]" />
            Về trang chủ
          </Link>
          <Link className={buttonClass('outline', '!min-h-[46px] !text-[16px]')} to="/events">
            <Icon name="event" className="text-[20px]" />
            Xem sự kiện sắp tới
          </Link>
        </div>
      </div>
    </main>
  )
}
