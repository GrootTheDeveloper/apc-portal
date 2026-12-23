import { Link, useLocation } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { FanpageLink } from '../../../components/FanpageLink'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { useSiteContext } from '../../../layouts/siteData'
import { safeHttpUrl } from '../../../lib/content'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen } from '../AuthScreen'
import { RequestLink } from './RequestLink'

/** Quên mật khẩu: máy chủ gửi được email thì tự xin link, không thì nhắn CLB để được cấp mật khẩu tạm. */
export function ForgotPasswordPage() {
  const { about } = useSiteContext()
  const fanpage = safeHttpUrl(about.data?.fanpage)
  return (
    <>
      <Seo title="Quên mật khẩu" path="/forgot-password" robots="noindex, nofollow" />
      {about.loading ? (
        <AuthScreen>
          <AsyncState loading empty={false}>
            {null}
          </AsyncState>
        </AuthScreen>
      ) : about.data?.canSendEmail ? (
        <RequestLink fanpage={fanpage} />
      ) : (
        <AskClub fanpage={fanpage} />
      )}
    </>
  )
}

/** Chưa hỏi được máy chủ (rớt mạng) cũng hiện màn này, vì nhắn fanpage lúc nào cũng được. */
function AskClub({ fanpage }: { fanpage: string | undefined }) {
  // Giữ `returnTo` để đăng nhập xong vẫn về đúng trang đang định vào.
  const { search } = useLocation()
  return (
    <AuthScreen
      guide={{
        tone: 'ink',
        mascot: 'song_quen',
        title: 'Để APC giúp bạn nhé',
        tips: [
          'Bạn nhắn riêng cho CLB và chuẩn bị mã số sinh viên để xác nhận tài khoản.',
          'Khi nhận được mật khẩu tạm, bạn dùng mật khẩu đó để đăng nhập rồi đặt mật khẩu mới.',
        ],
      }}
    >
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
