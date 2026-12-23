import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { FanpageLink } from '../../components/FanpageLink'
import { Icon } from '../../components/Icon'
import { Seo } from '../../components/Seo'
import { useSiteContext } from '../../layouts/siteData'
import { formatDate } from '../../lib/format'

/** Khớp `PRIVACY_POLICY_VERSION` trong apps/api/src/modules/consent/service.ts; đổi nội dung thì tăng cả hai. */
const POLICY_VERSION = '2026-12'
const EFFECTIVE_DATE = '2026-12-23T00:00:00+07:00'

// Chỉ viết điều phần mềm đang làm. Thêm loại dữ liệu, đổi thời hạn lưu hay nơi lưu thì sửa ở đây trước.

const CARDS = [
  {
    title: 'Tụi mình giữ gì',
    tone: 'bg-apc-blue-pale',
    image: { file: 'nang_hop', width: 292, height: 320 },
    items: ['Tên, trường, ngành, khóa, lớp, MSSV', 'Email và số Zalo', 'Đơn tuyển và ghi chú khi xét đơn', 'Những buổi bạn đã giữ chỗ và tham gia, kèm lời báo bận hoặc báo bị ghi vắng nếu bạn có gửi', 'Hình ảnh và thông tin hồ sơ mà bạn đồng ý cho đăng'],
  },
  {
    title: 'Để làm gì',
    tone: 'bg-apc-gold-pale',
    image: { file: 'song_tim', width: 288, height: 320 },
    items: ['Xét đơn và hẹn phỏng vấn', 'Giữ chỗ và điểm danh sự kiện', 'Cấp giấy xác nhận', 'Nhắn bạn khi có thay đổi', 'Mời bạn lần sau, nếu bạn đồng ý'],
  },
  {
    title: 'Ai xem được',
    tone: 'bg-apc-red-pale',
    image: { file: 'lua_the', width: 160, height: 280 },
    items: ['Ban Chủ nhiệm', 'Trưởng ban của bạn, chỉ xem phần cần dùng', 'Ngoài Khoa và Phòng Công tác sinh viên, không ai bên ngoài xem được MSSV, số điện thoại, email của bạn'],
  },
]

const KEEP = [
  { months: 12, text: 'Đơn gia nhập APC, tính từ lúc đợt tuyển kết thúc' },
  { months: 12, text: 'Thông tin đăng ký sự kiện của khách, tính từ lúc sự kiện kết thúc' },
  { months: 12, text: 'Số Zalo và email khi bạn đã rời CLB, trừ khi bạn đồng ý cho tụi mình giữ lại' },
  { months: 3, text: 'Thời gian tối đa bản sao lưu cuối tháng còn giữ những gì đã xóa' },
]

const RIGHTS = [
  { icon: 'visibility', text: 'Xem lại và tải về những thông tin mà tụi mình đang lưu về bạn. Thành viên tải được ngay ở mục Quyền riêng tư trong Portal' },
  { icon: 'edit', text: 'Yêu cầu sửa thông tin bị sai, hạn xử lý là 10 ngày' },
  { icon: 'undo', text: 'Rút lại sự đồng ý. Tên, ảnh đại diện và ảnh bìa của bạn mất khỏi web ngay, còn ảnh đã đăng ở nơi khác thì hạn gỡ là 15 ngày' },
  { icon: 'delete', text: 'Yêu cầu xóa thông tin liên lạc, ảnh và phần tự giới thiệu, hạn xử lý là 20 ngày' },
]

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** Quyền riêng tư (PAGE-PUB-18, PRD mục 10.5). */
export function PrivacyPage() {
  const about = useSiteContext().about.data
  const contacts = about?.privacyContacts ?? []
  return (
    <main>
      <Seo title="Quyền riêng tư" description="APC giữ thông tin gì của bạn, để làm gì, giữ bao lâu và bạn có những quyền gì." path="/privacy" />
      <section className="relative z-[1] bg-ink px-4 pb-6 pt-[22px] text-paper md:px-8 lg:pb-[60px] lg:pt-[46px]">
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img alt="" src="/assets/mascot/manh_dam.webp" width={484} height={600} className="absolute -right-11 top-6 w-[230px] max-w-none lg:-right-[60px] lg:-top-[34px] lg:w-[480px]" />
        </div>
        <div className="relative mx-auto w-full max-w-container-max">
          <div className="relative z-[1] max-w-[680px]">
            <p className="font-code text-[15px] font-bold text-apc-gold-soft">
              <span aria-hidden className="opacity-60">
                {'// '}
              </span>
              quyền riêng tư
            </p>
            <h1 className="mt-1.5 font-display text-[clamp(32px,10vw,43px)] font-extrabold leading-[1.02] tracking-[-0.025em] md:text-[clamp(46px,6vw,76px)] lg:mt-2">
              Dữ liệu của bạn,
              <br />
              <span className="mt-[0.09em] inline-block whitespace-nowrap rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em]">đọc trong một phút.</span>
            </h1>
            <p className="mt-3 max-w-[520px] text-[16.5px] leading-normal text-[#D3DEEC] max-lg:pr-[128px] lg:mt-[18px] lg:text-[19px]">
              <span className="max-lg:hidden">Tụi mình chỉ lưu những thông tin cần thiết cho hoạt động của CLB. </span>
              Tụi mình không bán và không dùng thông tin của bạn để quảng cáo.
            </p>
          </div>
          <img alt="" src="/assets/mascot/lua_khoa.webp" width={372} height={420} className="absolute -bottom-9 -right-1 h-[142px] w-auto md:right-6 lg:-bottom-[90px] lg:right-[78px] lg:h-[330px]" />
        </div>
      </section>

      <section className="px-4 pt-3 md:px-8 lg:pt-[72px]">
        <div className="mx-auto grid w-full max-w-container-max gap-x-5 md:grid-cols-3">
          {CARDS.map((card, index) => (
            <div key={card.title} data-rv className={`relative mt-9 rounded-[20px] px-[18px] pb-5 pt-5 md:mt-[74px] md:px-[26px] md:pb-7 md:pt-[62px] ${card.tone}`} style={delay(index * 80)}>
              <img alt="" loading="lazy" src={`/assets/mascot/${card.image.file}.webp`} width={card.image.width} height={card.image.height} className="absolute -top-7 right-3 h-[96px] w-auto md:-top-[78px] md:right-[18px] md:h-[146px]" />
              <h2 className="font-display text-[24px] font-extrabold leading-[1.05] tracking-[-0.01em] md:text-[30px]">{card.title}</h2>
              <ul className="mt-9 grid gap-2 text-[16.5px] md:mt-3 md:text-[17.5px]">
                {card.items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span aria-hidden className="mt-[9px] h-2 w-2 shrink-0 rounded-full bg-ink" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="px-4 pt-9 md:px-8 lg:pt-16">
        <div className="mx-auto w-full max-w-container-max">
          <div data-rv className="rounded-[20px] bg-ink px-[18px] py-6 text-paper md:px-10 md:pb-9 md:pt-[38px]">
            <h2 className="font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] lg:text-[44px]">
              Giữ <span className="text-apc-gold">trong bao lâu</span>
            </h2>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 lg:mt-6 lg:grid-cols-4 lg:gap-[30px]">
              {KEEP.map((item) => (
                <li key={item.text}>
                  <p className="font-display text-[54px] font-extrabold leading-[0.9] tracking-[-0.03em] text-apc-gold-soft lg:text-[92px]">
                    {item.months}
                    <span className="ml-2 text-[19px] tracking-normal text-paper lg:text-[26px]">tháng</span>
                  </p>
                  <p className="mt-2 text-[15.5px] leading-[1.4] text-[#D3DEEC] lg:text-[17px]">{item.text}</p>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-[16.5px] leading-[1.45] lg:mt-7 lg:text-[17.5px]">
              <b>Giữ lâu dài:</b> tên, ban, vai trò, các buổi đã tham gia và giấy xác nhận đã cấp của thành viên, để năm sau tụi mình còn tra lại và xác nhận cho bạn.
            </p>
            <p className="mt-2 text-[15.5px] leading-[1.45] text-[#D3DEEC]">Mỗi đêm, web tự rà xem thông tin nào đã tới hạn để tụi mình xóa phần có thể nhận ra bạn.</p>
          </div>
        </div>
      </section>

      <section className="px-4 pb-14 pt-8 md:px-8 lg:pt-14">
        <div className="mx-auto grid w-full max-w-container-max items-start gap-x-[34px] gap-y-3 lg:grid-cols-2">
          <Fold title="Gửi cho ai">
            <p>
              <b>Khoa Công nghệ</b> và <b>Phòng Công tác sinh viên</b>, theo biểu mẫu của trường, gồm danh sách người tham dự sự kiện và danh sách thành viên (tên, MSSV, ngành, số điện thoại, email).
            </p>
            <p>Dịch vụ gửi email và lưu trữ mà CLB thuê có chuyển và cất thông tin giúp tụi mình. Ngoài ra, tụi mình không gửi thông tin của bạn cho ai khác.</p>
          </Fold>
          <Fold title="Dữ liệu lưu ở đâu">
            <p>Dữ liệu nằm trên máy chủ và kho lưu trữ mà CLB thuê, có thể đặt ngoài Việt Nam. Mỗi người chỉ mở được phần mình được giao, và bản sao lưu được mã hóa.</p>
            <p>Mật khẩu được mã hóa một chiều (băm) nên không ai đọc được, kể cả Ban Chủ nhiệm.</p>
          </Fold>
          <Fold title="Bạn có quyền">
            <ul className="grid gap-2.5">
              {RIGHTS.map((right) => (
                <li key={right.icon} className="flex gap-3">
                  <Icon name={right.icon} className="mt-0.5 text-[22px] text-apc-blue" />
                  <span>{right.text}</span>
                </li>
              ))}
            </ul>
          </Fold>
          <Fold title="Liên hệ ai">
            {contacts.length > 0 && (
              <ul className="grid gap-2">
                {contacts.map((contact) => (
                  <li key={contact.label}>
                    <b className="block">{contact.name ?? 'Ban Chủ nhiệm APC'}</b>
                    <span className="text-muted">{contact.label}</span>
                  </li>
                ))}
              </ul>
            )}
            <p>{contacts.length > 0 ? 'Bạn nhắn một trong hai cách dưới đây, tụi mình sẽ chuyển tới đúng người và phản hồi bạn trong 2 ngày làm việc.' : 'Bạn nhắn Ban Chủ nhiệm APC qua một trong hai cách dưới đây nhé. Tụi mình sẽ phản hồi bạn trong 2 ngày làm việc.'}</p>
            <p className="flex flex-wrap gap-x-6">
              <FanpageLink url={about?.fanpage} className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline" />
              {about?.contactEmail && (
                <a href={`mailto:${about.contactEmail}`} className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline [overflow-wrap:anywhere]">
                  {about.contactEmail}
                </a>
              )}
            </p>
          </Fold>
          <Fold title="Web ghi lại những gì">
            <p>Mỗi lần bạn đồng ý hay rút lại, web ghi thời điểm và phiên bản của trang này. Khi bạn rút lại, lịch sử đồng ý trước đó vẫn được giữ.</p>
            <p>Những việc quan trọng như đăng nhập, phân quyền, xử lý đơn được ghi vào nhật ký kèm địa chỉ IP và trình duyệt, giữ ít nhất 12 tháng để tìm hiểu khi có sự cố.</p>
          </Fold>
          <p className="text-[15px] text-muted lg:self-center">
            Phiên bản {POLICY_VERSION}, áp dụng từ {formatDate(EFFECTIVE_DATE)}. Nếu bạn là thành viên, bạn đổi lựa chọn của mình ở{' '}
            <Link to="/portal/privacy" className="font-extrabold text-apc-blue underline">
              Quyền riêng tư của tôi
            </Link>
            .
          </p>
        </div>
      </section>
    </main>
  )
}

const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details data-rv className="group rounded-[20px] bg-soft px-[18px] md:px-[22px]">
    <summary className="flex min-h-[58px] cursor-pointer list-none items-center gap-3 rounded-[20px] font-display text-[20px] font-bold leading-[1.12] md:min-h-16 md:text-[24px] [&::-webkit-details-marker]:hidden">
      <span className="flex-1">{title}</span>
      <Icon name="add" className="text-[27px] text-apc-blue transition-[rotate] group-open:rotate-45" />
    </summary>
    <div className="grid gap-2.5 pb-[18px] text-[17px] leading-normal">{children}</div>
  </details>
)
