import { Link } from 'react-router-dom'

import { useFanpage } from '../hooks/useFanpage'
import { type ButtonVariant, buttonClass } from './buttonClass'
import { Icon } from './Icon'

/** Nút Nhắn fanpage. Chưa biết địa chỉ fanpage (thông tin CLB chưa tải được) thì không hiện. */
export function FanpageButton({ href, variant = 'outline', className = 'w-full', label = 'Nhắn fanpage', onClick }: { href: string | undefined; variant?: ButtonVariant; className?: string; label?: string; onClick?: () => void }) {
  if (!href) return null
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={buttonClass(variant, className)}>
      <Icon name="chat" />
      {label}
      <span className="sr-only"> (mở tab mới)</span>
    </a>
  )
}

/** Nút Nhắn fanpage cho màn lỗi, màn phải chờ: tự lấy địa chỉ; chưa có thì sang trang giới thiệu, nơi có mọi cách liên hệ. */
export function AskFanpage() {
  const url = useFanpage()
  if (url) return <FanpageButton href={url} className="" />
  return (
    <Link to="/about" className={buttonClass('outline')}>
      <Icon name="chat" />
      Nhắn fanpage
    </Link>
  )
}
