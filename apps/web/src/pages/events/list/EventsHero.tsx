import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { pillClass } from '../../../components/buttonClass'

const TABS = [
  { to: '/events', label: 'Sắp tới', past: false },
  { to: '/events?tab=past', label: 'Đã qua', past: true },
]

/** Đầu trang Sự kiện, mỗi tab một câu. `overlap`: chừa chỗ cho thẻ buổi gần nhất nhô lên. */
export function EventsHero({ past, overlap }: { past: boolean; overlap: boolean }) {
  const [lead, mark] = past ? ['Những buổi', 'đã qua.'] : ['Tuần này', 'có gì vui?']
  return (
    <section className="relative bg-apc-blue px-4 text-paper md:px-8">
      <div aria-hidden className="absolute inset-0 overflow-hidden">
        <img alt="" src="/assets/mascot/manh_xanh.webp" width={560} height={507} className="absolute -right-[46px] -top-4 w-[230px] max-w-none lg:-right-[60px] lg:-top-[34px] lg:w-[480px]" />
      </div>
      <div className={`relative mx-auto w-full max-w-container-max pt-4 sm:pt-[22px] lg:pt-[46px] ${overlap ? 'pb-[78px] sm:pb-[88px] lg:pb-[150px]' : 'pb-4 sm:pb-7 lg:pb-[70px]'}`}>
        <img
          alt=""
          src="/assets/mascot/lua_loa.webp"
          width={300}
          height={296}
          className={`pointer-events-none absolute -right-2 h-[124px] w-auto sm:h-[138px] md:right-6 lg:right-[118px] lg:h-[296px] ${overlap ? 'bottom-[62px] lg:bottom-[106px]' : 'bottom-0'}`}
        />
        <div className="relative max-w-[680px]">
          <p className="font-code text-[15px] font-bold text-apc-gold-pale">
            <span aria-hidden className="opacity-60">
              {'// '}
            </span>
            sự kiện
          </p>
          <h1 className="mt-1 font-display text-[34px] sm:mt-1.5 sm:text-[43px] font-extrabold leading-[1.03] tracking-[-0.02em] lg:mt-2 lg:text-[76px] lg:leading-[1.02] lg:tracking-[-0.025em]">
            {lead}
            <br />
            <Mark>{mark}</Mark>
          </h1>
          <p className={`mt-[13px] max-w-[215px] text-[16.5px] leading-[1.45] text-[#E4EFFC] md:max-w-[520px] lg:mt-[18px] lg:text-[19px] lg:leading-normal ${past ? 'max-md:hidden' : 'max-sm:hidden'}`}>
            {past ? (
              'Bạn bấm vào một buổi để xem ảnh và bài kể lại nhé.'
            ) : (
              <>
                <span className="md:hidden">Buổi nào cũng miễn phí, sinh viên UMT nào đi cũng được.</span>
                <span className="max-md:hidden">Buổi nào cũng miễn phí, sinh viên UMT nào đi cũng được.</span>
              </>
            )}
          </p>
          <nav aria-label="Buổi sắp tới hay đã qua" className="mt-3.5 flex gap-1.5 sm:mt-[18px] lg:mt-6">
            {TABS.map((tab) => (
              <Link key={tab.to} to={tab.to} aria-current={tab.past === past ? 'page' : undefined} className={`${pillClass(tab.past === past)} !min-h-11 !px-[15px]`}>
                {tab.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </section>
  )
}

/** Chữ trên mảng vàng, dùng cho dòng nhấn của tiêu đề. */
export const Mark = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <span className={`mt-[0.09em] inline-block rounded-[0.12em] bg-apc-gold px-[0.15em] pb-[0.05em] pt-[0.01em] text-ink ${className}`}>{children}</span>
)
