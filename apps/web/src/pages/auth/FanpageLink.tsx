import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { authLinkClass } from './authClass'

type FanpageLinkProps = { url: string | undefined; className?: string; children?: ReactNode }

/** "Nhắn fanpage"; chưa có địa chỉ fanpage thì sang trang giới thiệu, nơi có mọi cách liên hệ. */
export function FanpageLink({ url, className = authLinkClass, children = 'Nhắn fanpage' }: FanpageLinkProps) {
  if (!url)
    return (
      <Link to="/about" className={className}>
        {children}
      </Link>
    )
  return (
    <a href={url} target="_blank" rel="noreferrer" className={className}>
      {children}
      <span className="sr-only"> (mở tab mới)</span>
    </a>
  )
}
