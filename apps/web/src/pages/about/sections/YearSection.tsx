import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { useSiteText } from '../../../hooks/useSite'

// Nhãn tháng: chữ màu ở điện thoại, viên thuốc nằm trên vạch thời gian ở màn rộng.
const RED = 'text-apc-red lg:bg-apc-red lg:text-paper'
const GOLD = 'text-[#8A5B00] lg:bg-apc-gold lg:text-ink'
const BLUE = 'text-apc-blue lg:bg-apc-blue lg:text-paper'

const MILESTONES = [
  { image: 'vat_giaoluu', width: 251, tone: RED },
  { image: 'vat_techtalk', width: 127, tone: GOLD },
  { image: 'vat_workshop', width: 228, tone: BLUE },
  { image: 'vat_cuocthi', width: 239, tone: RED },
  { image: 'vat_hackathon', width: 223, tone: GOLD },
]

export function YearSection() {
  const t = useSiteText('about')
  return (
    <section className="mt-10 bg-soft px-4 pb-9 pt-10 md:px-8 lg:mt-[76px] lg:pb-16 lg:pt-[60px]">
      <div className="mx-auto grid w-full max-w-container-max lg:grid-cols-[1fr_auto] lg:items-end">
        <h2 data-rv className="font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] lg:text-[44px]">
          {t('year.title')} <span className="text-apc-red">{t('year.mark')}</span>
        </h2>
        <ol className="relative mt-4 grid gap-3 lg:col-span-2 lg:row-start-2 lg:mt-[34px] lg:grid-cols-5 lg:gap-[18px] lg:before:absolute lg:before:inset-x-0 lg:before:top-[142px] lg:before:h-[5px] lg:before:rounded-xl lg:before:bg-[#D5DDE8]">
          {MILESTONES.map((item, index) => (
            <li
              key={item.image}
              data-rv
              className="relative flex items-center gap-3.5 rounded-[20px] bg-paper px-3.5 py-2.5 lg:flex-col lg:gap-0 lg:bg-transparent lg:p-0 lg:text-center"
              style={{ '--d': `${index * 80}ms` } as CSSProperties}
            >
              <img alt="" loading="lazy" src={`/assets/mascot/${item.image}.webp`} width={item.width} height={220} className="h-[62px] w-[62px] shrink-0 object-contain lg:mb-3.5 lg:h-28 lg:w-[130px]" />
              <b className={`order-last shrink-0 rounded-full font-display text-[19px] font-extrabold leading-[1.05] lg:order-none lg:px-5 lg:pb-1.5 lg:pt-2 lg:text-[22px] ${item.tone}`}>{t(`year.month${index + 1}`)}</b>
              <div className="min-w-0 flex-1 lg:mt-3.5">
                <h3 className="font-display text-[19px] font-bold leading-[1.12] lg:text-[22px]">{t(`year.title${index + 1}`)}</h3>
                <p className="mt-0.5 text-[15px] lg:mt-1 lg:text-[16px]">{t(`year.text${index + 1}`)}</p>
              </div>
            </li>
          ))}
        </ol>
        <Link
          data-rv
          className="mt-2 inline-flex min-h-11 items-center justify-self-start text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep lg:col-start-2 lg:row-start-1 lg:mt-0"
          to="/about/years"
        >
          APC qua các năm →
        </Link>
      </div>
    </section>
  )
}
