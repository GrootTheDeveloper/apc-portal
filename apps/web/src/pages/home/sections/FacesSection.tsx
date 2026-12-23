import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { Eyebrow } from '../../../components/Eyebrow'
import { FacePhoto } from '../../../components/FacePhoto'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useSiteText } from '../../../hooks/useSite'

type Face = {
  fullName: string
  title: string | null
  isBoard: boolean
  cohort: string | null
  major: string | null
  quote: string | null
  shareCode: string
  avatarUrl: string | null
}

/** Ban Chủ nhiệm giới thiệu khóa, ngành; các bạn khác thì câu nói của mình, chưa viết thì cũng khóa, ngành. */
function faceNote({ isBoard, cohort, major, quote }: Face) {
  const study = [cohort, major].filter(Boolean).join(', ')
  return quote && !isBoard ? `“${quote}”` : study
}

function FaceCard({ face, index }: { face: Face; index: number }) {
  const note = faceNote(face)
  return (
    <Link to={`/people/${face.shareCode}`} className="group flex h-full flex-col overflow-hidden rounded-[20px] text-paper">
      <span className={`block h-[190px] overflow-hidden lg:h-[clamp(190px,32vh,280px)] ${face.isBoard ? 'bg-apc-gold-pale' : 'bg-apc-blue-pale'}`}>
        <FacePhoto src={face.avatarUrl} sizes="(min-width: 1024px) 20vw, 50vw" seed={index} />
      </span>
      <span className="block flex-1 bg-ink px-[15px] pb-[15px] pt-3">
        <b className="block font-display text-[18px] font-bold leading-[1.12] lg:text-[21px]">{face.fullName}</b>
        {face.title && <span className="mt-0.5 block text-[15px] font-extrabold leading-snug text-apc-gold-soft">{face.title}</span>}
        {note && <span className="mt-1 line-clamp-3 text-[15px] leading-snug text-apc-blue-pale max-lg:hidden">{note}</span>}
      </span>
    </Link>
  )
}

/** Gương mặt APC: chỉ người đã đồng ý hiện tên. Chưa có ai (hoặc đang tải, lỗi) thì ẩn hẳn mục. */
export function FacesSection() {
  const t = useSiteText('home')
  const items = useApi<{ items: Face[] }>('/public/members/featured').data?.items ?? []
  if (items.length === 0) return null

  return (
    <section id="faces" className="screen flex items-center bg-paper px-4 py-[clamp(40px,8vh,96px)] md:px-8">
      <div className="mx-auto w-full max-w-container-max">
        <div className="flex items-end justify-between gap-6" data-rv>
          <div>
            <Eyebrow className="text-apc-blue">gương mặt apc</Eyebrow>
            <h2 className="mt-2 font-display text-[clamp(36px,min(4.4vw,8vh),68px)] font-extrabold leading-[0.98] tracking-[-0.02em]">
              {t('faces.title')} <span className="text-apc-red max-lg:block">{t('faces.mark')}</span>
            </h2>
          </div>
          <Link
            className="inline-flex min-h-11 shrink-0 items-center text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep max-lg:hidden"
            to="/people"
          >
            Xem cả nhà, có cả cựu thành viên →
          </Link>
        </div>
        <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 lg:mt-7 lg:grid-cols-5 lg:gap-[18px]">
          {items.map((face, index) => (
            <li key={face.shareCode} data-rv style={{ '--d': `${index * 80}ms` } as CSSProperties}>
              <FaceCard face={face} index={index} />
            </li>
          ))}
          <li data-rv className={`min-h-[132px] lg:hidden ${items.length % 2 === 0 ? 'max-md:col-span-2' : ''}`}>
            <Link to="/people" className="grid h-full place-items-center rounded-[20px] bg-apc-gold p-3.5 text-center text-ink">
              <span>
                <b className="block font-display text-[24px] font-extrabold leading-[1.05]">Xem cả nhà</b>
                <span className="mb-2 mt-1 block font-bold">có cả cựu thành viên</span>
                <Icon name="arrow_forward" className="text-[30px]" />
              </span>
            </Link>
          </li>
        </ul>
      </div>
    </section>
  )
}
