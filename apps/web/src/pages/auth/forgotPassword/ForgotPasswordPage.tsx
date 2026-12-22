import { Link, useLocation } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { FanpageLink } from '../../../components/FanpageLink'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { useFanpage } from '../../../hooks/useFanpage'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen } from '../AuthScreen'

/** Quên mật khẩu: web không tự gửi mật khẩu qua email, CLB xác nhận người rồi cấp mật khẩu tạm. */
export function ForgotPasswordPage() {
  const fanpage = useFanpage()
  // Giữ `returnTo` để đăng nhập xong vẫn về đúng trang đang định vào.
  const { search } = useLocation()
  return (
    <AuthScreen>
      <Seo title="Quên mật khẩu" path="/forgot-password" robots="noindex, nofollow" />
      <img src="/assets/mascot/song_quen.webp" alt="" width={126} height={190} className="mx-auto mb-3" />
      <h1 className={`${authTitleClass} text-[34px]`}>Bạn quên mật khẩu?</h1>
      <p className="mb-5 mt-1.5">Không sao đâu, bạn nhắn cho CLB nhé. Tụi mình sẽ hỏi lại mã số sinh viên để xác nhận rồi gửi mật khẩu tạm cho bạn.</p>
      <FanpageLink url={fanpage} className={buttonClass('primary', 'w-full')}>
        <Icon name="chat" className="text-[21px]" />
        Nhắn fanpage
      </FanpageLink>
      <p className="mt-4 text-center">
        <Link to={`/login${search}`} className={`${authLinkClass} inline-flex min-h-11 items-center`}>
          Về trang đăng nhập
        </Link>
      </p>
    </AuthScreen>
  )
}
