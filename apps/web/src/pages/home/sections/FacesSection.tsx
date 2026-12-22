import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { Eyebrow } from '../../../components/Eyebrow'
import { MemberPoster } from '../../../components/MemberPoster'
import { MARK_PIECES } from '../../../components/posterData'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'

type Face = { fullName: string; department: string | null; cohort: string | null; shareCode: string; avatarUrl: string }

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** Gương mặt APC: chỉ người đã bật công khai tên và ảnh. Chưa có ai (hoặc đang tải/lỗi) thì ẩn hẳn mục. */
export function FacesSection() {
  const { data } = useApi<{ items: Face[] }>('/public/members/featured')
  const { user } = useAuth()
  const items = data?.items ?? []
  if (items.length === 0) return null

  return (
    <section id="faces" className="bg-paper px-6 py-section-padding">
      <div className="mx-auto max-w-container-max">
        <div className="flex flex-wrap items-end justify-between gap-6" data-rv>
          <div className="min-w-[280px] flex-[1_1_440px]">
            <Eyebrow className="text-apc-blue">gương mặt apc</Eyebrow>
            <h2 className="mt-1.5 font-display text-[clamp(36px,4.4vw,56px)] font-extrabold leading-[.95] tracking-[-0.03em]">
              Những người làm nên APC<span className="text-apc-red">.</span>
            </h2>
            <p className="mt-3 max-w-[52ch] text-[18px] text-muted">
              Mỗi thành viên một thẻ, một câu chuyện. Quét mã trên thẻ để xem hồ sơ công khai của họ.
            </p>
          </div>
          <Link className={buttonClass('primary')} to={user ? '/portal/members' : '/recruitment'}>
            {user ? 'Xem tất cả thành viên' : 'Tham gia APC'}
          </Link>
        </div>
        <ul className="mt-6 flex gap-5 overflow-x-auto scroll-smooth px-1 pb-3 pt-1" data-rv style={delay(90)}>
          {items.map((face) => (
            <li key={face.shareCode} className="w-[224px] flex-none">
              <Link to={`/m/${face.shareCode}`} className="block">
                <MemberPoster fullName={face.fullName} department={face.department} cohort={face.cohort} avatarUrl={face.avatarUrl} />
              </Link>
            </li>
          ))}
          <li className="grid aspect-[2/3] w-[224px] flex-none place-items-center rounded-[14px] bg-soft p-5 text-center">
            <div>
              <span aria-hidden className="relative mx-auto block h-[54px] w-11">
                {MARK_PIECES.map((src) => (
                  <img key={src} alt="" src={src} className="absolute inset-0 h-full w-full" />
                ))}
              </span>
              <p className="mt-3 font-display text-[24px] font-extrabold leading-[1.05] [text-wrap:balance]">Bạn cũng có thể ở đây</p>
              <p className="mt-2 text-[15px] text-muted">Tham gia APC và bật hiển thị hồ sơ.</p>
              <p className="mt-3">
                <Link className={buttonClass('outline')} to="/recruitment">
                  Tuyển thành viên
                </Link>
              </p>
            </div>
          </li>
        </ul>
        <p className="mt-3 text-[14px] text-muted" data-rv>
          Chỉ hiện thành viên đã đồng ý công khai tên, ảnh và hồ sơ trong mục Quyền riêng tư.
        </p>
      </div>
    </section>
  )
}
