import { type ReactNode, useEffect, useRef } from 'react'

import { BrandLink } from '../../components/BrandLink'
import { FanpageLink } from '../../components/FanpageLink'
import { Icon } from '../../components/Icon'
import { useFanpage } from '../../hooks/useFanpage'
import { authLinkClass, authTitleClass } from './authClass'

/** Khung các màn đăng nhập, mật khẩu, xác minh: logo và biểu mẫu một cột, máy tính có ảnh ở nửa phải. Không có menu và chân trang. */
export function AuthScreen({ children }: { children: ReactNode }) {
  return (
    <main className="no-nav no-nav-lg no-footer calm-form grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col px-5 pb-10 pt-5 md:px-10 lg:pt-8">
        <div>
          <BrandLink />
        </div>
        {/* đã có ảnh lớn bên phải thì bỏ linh vật nhỏ trên tiêu đề */}
        <div className="mx-auto my-auto w-full max-w-[380px] py-10 lg:[&_img[src*='/mascot/']]:hidden">{children}</div>
      </div>
      <div aria-hidden className="hidden bg-ink bg-[url('/assets/home/photos/login.webp')] bg-cover bg-bottom lg:block" />
    </main>
  )
}

/** Khối trắng một cột nằm trong trang có menu: điểm danh, khảo sát, tra giấy. */
export function CardScreen({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-[calc(100svh-72px)] md:bg-soft md:py-12">
      <div className="mx-auto w-full max-w-[420px] bg-paper px-[18px] pb-16 pt-7 md:rounded-[26px] md:px-7 md:pb-9">{children}</div>
    </main>
  )
}

type AuthResultProps = { image: { src: string; width: number; height: number }; title: string; text: ReactNode; children: ReactNode }

/** Màn báo kết quả một bước: hình, câu báo, rồi các nút xếp dọc. Vừa hiện thì con trỏ về câu báo để trình đọc màn hình đọc ngay. */
export function AuthResult({ image, title, text, children }: AuthResultProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <AuthScreen>
      <div className="text-center">
        <img {...image} alt="" className="mx-auto mb-4" />
        <h1 ref={heading} tabIndex={-1} className={`${authTitleClass} text-[33px] !outline-none`}>
          {title}
        </h1>
        <p className="mb-5 mt-[7px]">{text}</p>
        <div className="grid gap-2.5">{children}</div>
      </div>
    </AuthScreen>
  )
}

/** Lỗi không thuộc ô nào: mất mạng, thử quá nhiều lần, lỗi máy chủ. */
export function FormAlert({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3 font-bold text-apc-red-deep">
      <Icon name="error" className="mt-0.5 text-[20px]" />
      {message}
    </p>
  )
}

/** Mật khẩu tạm quá 72 giờ: chỉ CLB cấp lại được. */
export function TemporaryPasswordExpired() {
  const fanpage = useFanpage()
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3">
      <Icon name="schedule" className="text-[22px] text-apc-red-deep" />
      <p>
        <b className="block text-apc-red-deep">Mật khẩu tạm này đã quá 72 giờ nên hết hạn rồi.</b>
        Bạn nhắn CLB để tụi mình gửi mật khẩu mới. <FanpageLink url={fanpage} className={authLinkClass} />
      </p>
    </div>
  )
}
