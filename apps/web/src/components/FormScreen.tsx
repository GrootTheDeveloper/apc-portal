import type { ReactNode } from 'react'

import { BrandLink } from './BrandLink'

const tones = {
  blue: 'bg-apc-blue text-paper',
  red: 'bg-apc-red text-paper',
  ink: 'bg-ink text-paper',
  gold: 'bg-apc-gold text-ink',
}

export type FormGuide = {
  tone: keyof typeof tones
  mascot: string
  title: string
  tips: readonly string[]
}

type FormScreenProps = {
  children: ReactNode
  guide?: FormGuide | undefined
  auth?: boolean
  className?: string
  contentClassName?: string
}

/** Trang có menu giữ khung một cột khi không cần hướng dẫn. Trang tài khoản có logo riêng. */
export function FormScreen({ children, guide, auth = false, className = '', contentClassName = '' }: FormScreenProps) {
  if (!guide && !auth)
    return (
      <main className={className}>
        <div className={contentClassName}>{children}</div>
      </main>
    )

  const frame = auth ? 'no-nav no-nav-lg no-footer calm-form grid min-h-svh' : 'lg:min-h-[calc(100svh-72px)]'
  const column = auth
    ? `flex flex-col px-5 pb-10 pt-5 md:px-10 ${guide ? 'lg:py-[clamp(12px,calc(20svh-88px),36px)]' : 'lg:pt-8'}`
    : 'lg:flex lg:flex-col lg:justify-center lg:bg-paper lg:px-[clamp(32px,4vw,80px)] lg:py-2'
  const content = auth ? 'mx-auto my-auto w-full max-w-[380px] py-10' : contentClassName
  const wide = guide
    ? 'lg:mx-auto lg:w-full lg:max-w-[520px] lg:rounded-none lg:p-0 lg:text-[clamp(16px,3svh,18px)] lg:[&_h1]:max-w-none lg:[&_h1]:text-[clamp(36px,3.2vw,46px)] lg:[&_.btn]:min-h-[clamp(48px,9svh,56px)] lg:[&_.btn]:shadow-none lg:[&_.btn]:translate-y-0'
    : ''

  return (
    <main className={`${className} ${frame} lg:grid lg:grid-cols-2`}>
      <div className={`min-w-0 ${column}`}>
        {auth && (
          <div>
            <BrandLink />
          </div>
        )}
        <div className={`${content} ${wide} lg:[&>img[src*='/mascot/']]:hidden`}>{children}</div>
      </div>
      {guide ? (
        <aside className={`hidden min-w-0 place-items-center px-[clamp(32px,4vw,80px)] py-4 lg:grid ${tones[guide.tone]}`}>
          <div className="w-full max-w-[500px]">
            <img src={`/assets/mascot/${guide.mascot}.webp`} alt="" loading="lazy" className="mx-auto mb-[clamp(16px,3vh,36px)] h-[clamp(120px,calc(50svh-100px),360px)] w-auto object-contain" />
            <h2 className="text-balance text-center font-display text-[clamp(36px,min(3.6vw,6.5svh),56px)] font-extrabold leading-[1.05] tracking-tight">{guide.title}</h2>
            <ol className="mt-[clamp(16px,3vh,32px)] grid gap-3 text-[clamp(16px,3svh,18px)] font-semibold leading-snug">
              {guide.tips.map((tip, index) => (
                <li key={tip} className="flex items-start gap-3">
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-paper font-code text-[16px] font-bold text-ink">
                    {index + 1}
                  </span>
                  {tip}
                </li>
              ))}
            </ol>
          </div>
        </aside>
      ) : (
        <div aria-hidden className="hidden bg-ink bg-[url('/assets/home/photos/login.webp')] bg-cover bg-bottom lg:block" />
      )}
    </main>
  )
}
