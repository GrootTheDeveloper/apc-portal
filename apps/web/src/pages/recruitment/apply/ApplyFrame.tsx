import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** Khung của trang nộp đơn. Máy tính: ảnh bên trái, nội dung bên phải, không có menu và chân trang. Điện thoại: một cột. */
export function ApplyFrame({ top, phoneNav = true, children }: { /** phần tràn hai mép ở điện thoại */ top?: ReactNode; phoneNav?: boolean; children: ReactNode }) {
  return (
    <main className={`no-footer no-nav-lg lg:grid lg:min-h-svh lg:grid-cols-2 ${phoneNav ? '' : 'no-nav'}`}>
      <div aria-hidden className="hidden bg-[url('/assets/home/photos/teamwork.jpg')] bg-cover bg-center lg:block" />
      <div className="lg:px-14 lg:pb-[34px] lg:pt-[22px]">
        <Link to="/" className="mb-3 hidden items-center gap-[9px] font-extrabold text-apc-blue hover:text-apc-blue-deep lg:inline-flex">
          <span aria-hidden className="mark-stack w-[29px]">
            {['red', 'gold', 'blue'].map((color) => (
              <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
            ))}
          </span>
          Về trang chủ
        </Link>
        {top}
        <div className="mx-auto max-w-[576px] px-[18px] pb-7 pt-[18px] lg:mx-0 lg:max-w-[540px] lg:p-0">{children}</div>
      </div>
    </main>
  )
}
