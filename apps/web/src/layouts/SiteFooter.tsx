import { Link } from 'react-router-dom'

import { UmtojLink } from '../components/UmtojLink'
import { useSite } from '../hooks/useSite'

const linkClass = 'inline-flex min-h-11 min-w-11 items-center gap-1 text-[16px] transition-colors hover:text-apc-gold-soft lg:min-h-[33px]'

/** Chân trang công khai (Sitemap mục 5.1). Fanpage và email lấy từ thông tin CLB do Ban Chủ nhiệm nhập. */
export function SiteFooter({ email, fanpage }: { email: string; fanpage: string | undefined }) {
  const { place } = useSite().site.settings
  const columns: { heading: string; links: { label: string; to?: string; href?: string }[] }[] = [
    {
      heading: 'Khám phá',
      links: [
        { label: 'Giới thiệu', to: '/about' },
        { label: 'Gương mặt APC', to: '/people' },
        { label: 'Sự kiện', to: '/events' },
        { label: 'Tin tức', to: '/news' },
        { label: 'Dự án', to: '/projects' },
      ],
    },
    {
      heading: 'Tham gia',
      links: [
        { label: 'Gia nhập APC', to: '/recruitment' },
        { label: 'Xem lại đơn, vé', to: '/lookup' },
        { label: 'UMTOJ' },
      ],
    },
    {
      heading: 'Liên hệ',
      links: [...(fanpage ? [{ label: 'Nhắn fanpage', href: fanpage }] : []), { label: 'Gửi email', href: `mailto:${email}` }, { label: 'Quyền riêng tư', to: '/privacy' }],
    },
  ]

  return (
    <footer className="bg-ink text-paper">
      <div className="mx-auto w-full max-w-container-max px-4 pt-8 md:px-8 lg:pt-[52px]">
        <div className="grid gap-x-8 gap-y-6 pb-6 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:pb-9">
          <div>
            <p className="font-code text-[15px] font-bold text-apc-gold-soft">
              <span aria-hidden className="opacity-60">
                {'// '}
              </span>
              ở {place.charAt(0).toLowerCase() + place.slice(1)}
            </p>
            <p className="mt-2 font-display text-balance text-[clamp(21px,2vw,24px)] font-bold leading-tight">
              Bạn có ý tưởng? <span className="text-apc-gold lg:block">Nhắn cho tụi mình.</span>
            </p>
            <a className="mt-3 inline-block max-lg:hidden border-b-[3px] border-apc-red font-display text-[21px] font-bold hover:text-apc-gold-soft" href={`mailto:${email}`}>
              {email}
            </a>
          </div>
          {/* Điện thoại: ba nhóm nối thành một danh sách hai cột, không tên nhóm. */}
          <div className="grid grid-cols-2 gap-x-4 lg:col-span-3 lg:grid-cols-3 lg:gap-x-8">
            {columns.map((column) => (
              <div key={column.heading} className="max-lg:contents">
                <h2 className="font-code max-lg:hidden text-[14px] font-bold text-[#9FB0C6]">{column.heading}</h2>
                <ul className="mt-1.5 max-lg:contents">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      {link.label === 'UMTOJ' ? (
                        <UmtojLink className={linkClass} external={<span aria-hidden>↗</span>}>
                          UMTOJ
                        </UmtojLink>
                      ) : link.to ? (
                        <Link className={linkClass} to={link.to}>
                          {link.label}
                        </Link>
                      ) : (
                        <a className={linkClass} href={link.href} {...(link.href?.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                          {link.label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <p className="max-lg:hidden border-t border-paper/20 pb-[18px] pt-4 text-[14.5px] text-[#B9C6D8]">CLB Lập trình Ứng dụng, Khoa Công nghệ, Trường Đại học Quản lý và Công nghệ TP.HCM</p>
      </div>
      <div aria-hidden className="flex h-[9px]">
        <span className="flex-1 bg-apc-red" />
        <span className="flex-1 bg-apc-gold" />
        <span className="flex-1 bg-apc-blue" />
      </div>
    </footer>
  )
}
