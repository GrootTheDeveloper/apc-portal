import { type ReactNode, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

import { usePortalMobile } from '../hooks/usePortalMobile'
import { Icon } from './Icon'

const noSubscribe = () => () => {}

/** Đường quay lại của trang con ở khu thành viên. Điện thoại: đứng thay logo trên thanh đầu trang, nên mở ra là thấy tên trang ngay. */
export function PortalBack({ to, children, className = '' }: { to: string; children: ReactNode; className?: string }) {
  const phone = usePortalMobile()
  // useSyncExternalStore: lần vẽ đầu khung có thể chưa gắn xong, React tự đọc lại sau khi gắn.
  const slot = useSyncExternalStore(noSubscribe, () => document.getElementById('portal-back'))
  const link = (
    <Link data-back to={to} className={`inline-flex min-h-11 min-w-0 items-center gap-1.5 font-extrabold text-apc-blue hover:underline sm:mb-1 ${className}`}>
      <Icon name="arrow_back" className="text-[20px]" />
      <span className="truncate">{children}</span>
    </Link>
  )
  return phone && slot ? createPortal(link, slot) : link
}
