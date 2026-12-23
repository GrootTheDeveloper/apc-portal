import type { CSSProperties } from 'react'

import { useSiteText } from '../../../hooks/useSite'

const RULES = ['border-apc-red', 'border-apc-gold', 'border-apc-blue']

export function ValuesSection() {
  const t = useSiteText('about')
  return (
    <section aria-label="Ở APC bạn sẽ thấy" className="px-4 pt-[92px] md:px-8 lg:pt-[124px]">
      <ul className="mx-auto grid w-full max-w-container-max gap-3.5 md:grid-cols-3 lg:gap-[30px]">
        {RULES.map((rule, index) => (
          <li key={rule} data-rv className={`border-t-[5px] pt-2.5 lg:pt-3.5 ${rule}`} style={{ '--d': `${index * 80}ms` } as CSSProperties}>
            <h2 className="mb-1 font-display text-[24px] font-extrabold leading-[1.05] tracking-[-0.015em] lg:text-[30px]">{t(`values.title${index + 1}`)}</h2>
            <p className="text-[16.5px] leading-normal lg:text-[18px]">{t(`values.text${index + 1}`)}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
