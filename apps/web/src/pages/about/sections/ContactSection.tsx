import { Icon } from '../../../components/Icon'
import { useSiteText } from '../../../hooks/useSite'
import { safeHttpUrl } from '../../../lib/content'
import type { AboutData } from '../types'

/** "https://www.facebook.com/apc.umt/" → "facebook.com/apc.umt" */
const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')

export function ContactSection({ data }: { data: Partial<AboutData> }) {
  const t = useSiteText('about')
  const { contactEmail, office } = data
  const fanpage = safeHttpUrl(data.fanpage)
  const rows = [
    ...(fanpage ? [{ icon: 'chat', title: 'Fanpage APC', text: shortUrl(fanpage), href: fanpage }] : []),
    ...(contactEmail ? [{ icon: 'mail', title: 'Email CLB', text: contactEmail, href: `mailto:${contactEmail}` }] : []),
    ...(office
      ? [
          {
            icon: 'location_on',
            title: office.name,
            text: office.address,
            href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(office.address || office.name)}`,
          },
        ]
      : []),
  ]
  return (
    <section className="px-4 pb-6 pt-10 md:px-8 lg:pb-10 lg:pt-[72px]">
      <div className="mx-auto w-full max-w-container-max">
        <div className="max-w-[560px]">
          <h2 data-rv className="font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] lg:text-[44px]">
            {t('contact.title')} <span className="text-apc-red">{t('contact.mark')}</span>
          </h2>
          <ul className="mt-[18px] grid gap-2.5">
            {rows.map((row) => {
              const external = row.href.startsWith('http')
              return (
                <li key={row.icon} data-rv>
                  <a
                    href={row.href}
                    {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className="group flex items-center gap-3.5 rounded-[20px] bg-soft px-4 py-3 transition-colors hover:bg-apc-blue-pale lg:px-5 lg:py-[15px]"
                  >
                    <Icon name={row.icon} className="text-[28px] text-apc-blue" />
                    <span className="min-w-0 flex-1">
                      <b className="block font-display text-[19px] font-bold leading-[1.12] lg:text-[20px]">{row.title}</b>
                      <span className="text-[15px] [overflow-wrap:anywhere] lg:text-[16px]">{row.text}</span>
                      {external && <span className="sr-only"> (mở tab mới)</span>}
                    </span>
                    <Icon name="arrow_forward" className="text-[22px] text-muted transition-[translate] group-hover:translate-x-1" />
                  </a>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </section>
  )
}
