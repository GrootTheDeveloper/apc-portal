import { Link, useLocation } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { buttonClass } from '../../components/buttonClass'
import { Icon } from '../../components/Icon'
import { Seo } from '../../components/Seo'
import { useAuth } from '../../hooks/useAuth'
import { ACTIVATE_PATH, needsActivation } from '../../lib/auth'
import { CheckInRedirect } from './CheckInRedirect'
import { GuestCheckIn } from './GuestCheckIn'
import { MemberCheckIn } from './MemberCheckIn'
import { Message, Offline, Stage } from './screens'

/** PAGE-PUB-23: điểm danh bằng mã trên màn chiếu (FLOW-16). Đã đăng nhập thì một nút, khách thì gõ email. */
export function CheckInPage() {
  const { hash } = useLocation()
  // Quét mã mới khi trang đang mở cũng đi qua đây, nên hai màn bên dưới luôn dựng lại với mã mới.
  if (hash) return <CheckInRedirect />
  return (
    <>
      <Seo title="Điểm danh" path="/check-in" robots="noindex, nofollow" />
      <Screen />
    </>
  )
}

function Screen() {
  const { status, user, refresh } = useAuth()
  if (user && needsActivation(user))
    return (
      <Stage>
        <Message mascot="lua_the" title="Bạn đặt mật khẩu mới trước nhé" text="Đặt xong, bạn quét lại mã trên màn chiếu là tụi mình ghi nhận ngay.">
          <Link to={ACTIVATE_PATH} className={buttonClass('primary', 'w-full')}>
            Đặt mật khẩu
          </Link>
        </Message>
      </Stage>
    )
  // Cựu thành viên tới chơi thì điểm danh như khách.
  if (user && !user.alumni) return <MemberCheckIn key={user.id} user={user} />
  if (user || status === 'guest') return <GuestCheckIn />
  return (
    <Stage>
      {status === 'error' ? (
        <>
          <Link to="/" className="-mt-5 mb-2 flex min-h-11 w-fit items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
            <Icon name="arrow_back" className="text-[20px]" />
            Trang chủ
          </Link>
          <Offline onRetry={() => void refresh()} />
        </>
      ) : (
        <AsyncState loading empty={false}>
          {null}
        </AsyncState>
      )}
    </Stage>
  )
}
