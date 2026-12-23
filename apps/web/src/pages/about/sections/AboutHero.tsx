import type { CSSProperties } from 'react'

import { useSiteText } from '../../../hooks/useSite'
import { uploadedImage } from '../../../lib/image'
import type { AboutData } from '../types'

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** Đầu trang hiện ngay, ba con số điền vào sau khi tải xong nên không đẩy bố cục; tải lỗi thì bỏ cả ba. */
export function AboutHero({ data, failed }: { data: Partial<AboutData> | undefined; failed: boolean }) {
  const t = useSiteText('about')
  const stats = failed ? [] : [
    { label: 'thành viên', value: data?.memberCount },
    { label: 'ban', value: data?.departments?.length },
    // Quản trị chưa nhập năm bắt đầu thì ẩn riêng ô này.
    ...(data && !data.foundedYear ? [] : [{ label: 'năm bắt đầu', value: data?.foundedYear }]),
  ]
  return (
    <div className="relative">
      <section className="relative overflow-hidden bg-ink px-4 pb-[140px] pt-[22px] text-paper md:px-8 lg:pb-[70px] lg:pt-[46px]">
        <img
          alt=""
          src="/assets/mascot/manh_dam.webp"
          width={484}
          height={600}
          className="pointer-events-none absolute -right-11 -top-4 w-[230px] max-w-none lg:-top-9 lg:right-[max(400px,calc((100vw-1520px)/2+400px))] lg:w-[480px]"
        />
        <div className="relative mx-auto w-full max-w-container-max">
          <div className="lg:min-h-[430px] lg:max-w-[min(600px,46vw)]">
            <p className="font-code text-[15px] font-bold text-apc-gold-soft">
              <span aria-hidden className="opacity-60">
                {'// '}
              </span>
              giới thiệu
            </p>
            <h1 className="mt-1.5 font-display text-[clamp(43px,6vw,76px)] font-extrabold leading-[1.02] tracking-[-0.025em] lg:mt-2">
              {t('hero.title')}
              <br />
              <span className="mt-[0.09em] inline-block whitespace-nowrap rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em]">{t('hero.mark')}</span>
            </h1>
            <p className="mt-3.5 min-h-[72px] max-w-[520px] text-[16.5px] leading-normal text-[#D3DEEC] lg:mt-[18px] lg:min-h-[86px] lg:text-[19px]">{data?.description}</p>
            <dl className="mt-[18px] flex gap-[26px] lg:mt-10 lg:gap-11">
              {stats.map(({ label, value }) => (
                <div key={label} className="flex flex-col-reverse justify-end">
                  <dt className="text-[15px] font-extrabold lg:text-[17px]">{label}</dt>
                  <dd className="h-[1em] font-display text-[42px] font-extrabold leading-none text-apc-gold-soft lg:text-[62px]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
      <figure className="relative z-[1] mx-4 -mt-[116px] h-[226px] md:mx-8 md:h-[340px] lg:absolute lg:-bottom-[60px] lg:right-[max(48px,calc((100vw-1520px)/2+48px))] lg:m-0 lg:aspect-[520/392] lg:h-auto lg:w-[min(520px,41vw)]">
        <img
          alt={t('hero.alt')}
          fetchPriority="high"
          {...uploadedImage(t('hero.image'), '(min-width: 1024px) 520px, 100vw')}
          width={1200}
          height={800}
          className="h-full w-full -rotate-[1.5deg] rounded-[20px] object-cover lg:rotate-2"
        />
        <img
          alt=""
          src="/assets/mascot/lua_chao.webp"
          width={398}
          height={440}
          className="rise absolute -bottom-[78px] -right-1 h-[136px] w-auto lg:-bottom-1.5 lg:-left-[24%] lg:right-auto lg:h-[64%]"
          style={delay(200)}
        />
      </figure>
    </div>
  )
}
