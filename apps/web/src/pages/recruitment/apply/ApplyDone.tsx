import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { FanpageLink } from '../../../components/FanpageLink'
import { Icon } from '../../../components/Icon'
import { shortDate, useSiteContext } from '../../../layouts/siteData'
import { formatCode } from '../../../lib/format'
import { copyText } from '../../../lib/zalo'
import { authLinkClass } from '../../auth/authClass'
import { phoneText } from '../../portal/members/types'
import { ApplyFrame } from './ApplyFrame'

export type ApplyReceipt = { profileCode: string; applicantEmail: string; phoneNumber: string; resultsBy: string | null }

/** Nộp xong: mã đơn để chép lại, cách tụi mình báo tin và nút mở thẳng đơn. */
export function ApplyDone({ receipt }: { receipt: ApplyReceipt }) {
  const fanpage = useSiteContext().about.data?.fanpage
  const code = formatCode(receipt.profileCode)
  const title = useRef<HTMLHeadingElement>(null)
  const [copied, setCopied] = useState<boolean | null>(null)

  // Vừa từ biểu mẫu sang: nút Gửi đã biến mất, đưa tiêu điểm về tiêu đề để trình đọc màn hình đọc tin vui trước.
  useEffect(() => title.current?.focus({ preventScroll: true }), [])

  return (
    <ApplyFrame
      phoneNav={false}
      top={
        <div className="h-[150px] rounded-b-[30px] bg-apc-gold-pale pt-3.5 lg:max-w-[540px] lg:rounded-[30px]">
          <img src="/assets/mascot/nang_thu.webp" alt="" width={293} height={420} className="mx-auto h-[136px] w-auto" />
        </div>
      }
    >
      <div className="text-center lg:pt-4">
        <h1 ref={title} tabIndex={-1} className="mx-auto max-w-[320px] text-balance font-display text-[36px] font-extrabold leading-[1.05] outline-none">
          Tụi mình đã nhận đơn của bạn!
        </h1>
        <div className="mb-2.5 mt-3 rounded-[18px] bg-ink px-[18px] pb-4 pt-3.5 text-paper">
          <p className="text-apc-blue-pale">Mã đơn của bạn</p>
          <p className="mb-2.5 mt-0.5 select-all whitespace-nowrap font-display text-[clamp(24px,8vw,31px)] font-extrabold leading-[1.05] tracking-[0.5px]">{code}</p>
          <button
            type="button"
            onClick={async () => setCopied(await copyText(code))}
            className="inline-flex min-h-11 items-center gap-[7px] rounded-[9px] bg-paper px-4 text-[15.5px] font-extrabold text-ink hover:text-apc-red"
          >
            <Icon name={copied ? 'check' : 'content_copy'} className="text-[20px]" />
            {copied ? 'Đã chép' : 'Chép mã'}
          </button>
          <p role="status" className="text-[14.5px]">
            {copied === false && 'Máy chưa cho chép tự động, bạn nhấn giữ vào mã để chép nhé.'}
            {copied && <span className="sr-only">Đã chép mã đơn.</span>}
          </p>
        </div>
        {receipt.resultsBy && <p className="font-extrabold">Có kết quả chậm nhất {shortDate(receipt.resultsBy)}</p>}
        <div className="mb-4 mt-3 rounded-[14px] bg-soft px-4 py-[13px] text-left">
          <p>Khi có thông tin mới, tụi mình sẽ báo cho bạn qua</p>
          <p className="mt-[3px] text-[17px] font-extrabold">Zalo {phoneText(receipt.phoneNumber)}</p>
          <p className="text-[17px] font-extrabold [overflow-wrap:anywhere]">{receipt.applicantEmail}</p>
          <p className="mt-[5px] text-[15px]">
            Cần sửa thông tin? <FanpageLink url={fanpage} className={authLinkClass} />
          </p>
        </div>
        {/* Mã đi qua `state`, không qua URL vì URL bị ghi log (OPS-11). */}
        <Link to="/lookup" state={{ email: receipt.applicantEmail, code: receipt.profileCode }} className={buttonClass('primary', 'mb-1 w-full')}>
          Xem đơn của mình
        </Link>
        <p className="mt-1.5 text-[14.5px] text-muted">Bạn bấm vào nút này để mở ngay đơn của bạn mà không cần nhập lại mã nhé.</p>
      </div>
    </ApplyFrame>
  )
}
