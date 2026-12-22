import { Link } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'
import { ownersText, type Role, whoText } from '../lib/auth'
import { buttonClass } from './buttonClass'
import { MascotState } from './MascotState'
import { PageTitle } from './Seo'

/**
 * Màn không vào được: phần này của ai, bạn đang là ai, và lối về. `roles` là các vai được mở trang; API từ chối mà không biết
 * vai nào thì bỏ trống. Chỉ dùng cho 403 theo vai; dữ liệu ngoài phạm vi ban là 404, không nói gì thêm.
 */
export function DeniedState({ roles, heading }: { roles?: readonly Role[] | undefined; heading?: 'h1' | 'h2' }) {
  const { user } = useAuth()
  const title = roles?.length ? `Trang này của ${ownersText(roles)}` : 'Bạn chưa mở được phần này'
  return (
    <>
      <PageTitle title={title} />
      <MascotState
        kind="denied"
        title={title}
        text={whoText(user)}
        {...(heading ? { heading } : {})}
        action={
          <Link className={buttonClass('outline')} to={user ? '/portal' : '/'}>
            {user?.alumni ? 'Về trang của bạn' : user ? 'Về Bảng tin' : 'Về trang chủ'}
          </Link>
        }
      />
    </>
  )
}
