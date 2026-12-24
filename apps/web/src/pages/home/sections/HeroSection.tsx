import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { useSiteText } from '../../../hooks/useSite'
import { uploadedImage } from '../../../lib/image'

/** Gõ dần `text` từng ký tự như terminal; bỏ qua khi người dùng bật giảm chuyển động. */
function useTyping(text: string, startMs: number, stepMs: number) {
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [count, setCount] = useState(reduced ? text.length : 0)

  useEffect(() => {
    if (reduced) return
    let timer: number
    const tick = (n: number) => {
      setCount(n)
      if (n < text.length) timer = window.setTimeout(() => tick(n + 1), stepMs)
    }
    timer = window.setTimeout(() => tick(1), startMs)
    return () => window.clearTimeout(timer)
  }, [reduced, text, startMs, stepMs])

  return text.slice(0, count)
}

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** `children`: dải đợt tuyển nằm sát đáy, vẫn trong màn hình đầu. */
export function HeroSection({ children }: { children?: ReactNode }) {
  const t = useSiteText('home')
  const mark = t('hero.mark')
  const typed = useTyping(mark, 700, 55)

  return (
    // Điện thoại: ảnh đứng yên dưới thanh đầu trang, khối chữ là tấm thẻ trượt đè lên.
    <section className="max-sm:-mt-[72px] lg:flex lg:h-[calc(100svh-72px)] lg:min-h-[620px] lg:flex-col">
      <div className="lg:grid lg:min-h-0 lg:flex-1 lg:[&>*]:[grid-area:1/1]">
        <figure className="hero-frame w-full max-sm:!sticky max-sm:top-0 max-sm:h-[calc(72px+min(80vw,33svh))] sm:aspect-[5/4] sm:max-h-[52svh] md:aspect-[16/9] md:max-h-[60svh] lg:aspect-auto lg:max-h-none">
          <img
            alt={t('hero.alt')}
            fetchPriority="high"
            {...uploadedImage(t('hero.image'), '100vw')}
            height={941}
            width={1672}
          />
        </figure>

        <div className="relative z-10 self-center px-4 pb-4 pt-6 max-sm:-mt-6 max-sm:rounded-t-[24px] max-sm:bg-paper max-sm:pb-2 max-sm:pt-5 md:px-8 lg:ml-[max(32px,calc((100vw-1520px)/2+32px))] lg:max-w-[min(660px,50vw)] lg:px-0 lg:pb-0 lg:pt-0">
          <p className="rise font-code text-[clamp(15px,1.2vw,18px)] font-bold text-apc-blue lg:text-paper/85">
            <span aria-hidden className="opacity-60">
              {'// '}
            </span>
            {t('hero.eyebrow')}
          </p>
          <h1
            aria-label={`${t('hero.title')} ${mark}`}
            className="mt-2 font-display sm:mt-4 text-[clamp(38px,5vw,80px)] max-[359px]:text-[33px] font-extrabold leading-[1.02] tracking-[-0.03em] text-ink lg:text-paper"
          >
            <span aria-hidden className="rise block" style={delay(80)}>
              {t('hero.title')}
            </span>
            {/* Dòng hai được gõ dần trên nền đỏ như đoạn chữ đang bôi chọn trong editor;
                bản đầy đủ ẩn bên dưới giữ chỗ để bố cục không nhảy. */}
            <span aria-hidden className="relative mt-[0.08em] block w-fit text-paper">
              <span className="invisible block whitespace-nowrap px-[0.14em]">{mark}</span>
              <span className={`absolute left-0 top-0 whitespace-nowrap rounded-[0.12em] bg-apc-red px-[0.14em] ${typed ? '' : 'invisible'}`}>
                {typed}
                <span className="caret" />
              </span>
            </span>
          </h1>
          <p className="rise mt-4 max-w-[44ch] sm:mt-7 text-[clamp(17px,1.3vw,20px)] leading-normal lg:max-xl:max-w-[36ch] lg:text-paper/90" style={delay(240)}>
            {t('hero.text')}
          </p>
          <div className="rise mt-5 flex flex-wrap items-center gap-x-7 gap-y-1 sm:mt-9 sm:gap-y-4 lg:max-xl:flex-col lg:max-xl:items-start" style={delay(320)}>
            <Link className={buttonClass('primary', 'px-8 max-md:w-full')} to="/recruitment">
              Gia nhập APC →
            </Link>
            <a
              className="inline-flex min-h-12 items-center max-md:mx-auto text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep lg:text-paper lg:hover:text-apc-gold-soft"
              href="#activities"
            >
              Xem tụi mình làm gì
            </a>
          </div>
        </div>
      </div>
      {children}
    </section>
  )
}
