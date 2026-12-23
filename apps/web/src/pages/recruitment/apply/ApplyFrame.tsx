import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { BrandLink } from '../../../components/BrandLink'
import { Icon } from '../../../components/Icon'

/** Khung của trang nộp đơn: thanh logo, rồi nội dung. Có `aside` thì máy tính chia hai cột, cột trái đứng yên khi cuộn. */
export function ApplyFrame({ aside, back = { to: '/recruitment', label: 'Gia nhập APC' }, children }: { aside?: ReactNode; back?: { to: string; label: string }; children: ReactNode }) {
  return (
    <main className="no-nav no-nav-lg no-footer calm-form min-h-svh">
      <div className="border-b border-outline-variant">
        <div className="mx-auto flex h-[68px] max-w-[1080px] items-center px-[18px] md:px-8">
          <BrandLink />
        </div>
      </div>
      <div className={`mx-auto px-[18px] pb-16 pt-7 md:px-8 lg:pt-12 ${aside ? 'max-w-[640px] lg:grid lg:max-w-[1080px] lg:grid-cols-[300px_minmax(0,600px)] lg:justify-between lg:gap-16' : 'max-w-[560px]'}`}>
        {aside && <div className="hidden lg:block">{aside}</div>}
        <div className="min-w-0">
          <Link to={back.to} className="-mt-3 mb-2 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
            <Icon name="arrow_back" className="text-[20px]" />
            {back.label}
          </Link>
          {children}
        </div>
      </div>
    </main>
  )
}
