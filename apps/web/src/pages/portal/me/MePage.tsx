import { useContext } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useAuth } from '../../../hooks/useAuth'
import { MyProfileContext, usePresentThisYear } from '../../../layouts/myProfile'
import { noticeView, useNotices } from '../../../layouts/notices'
import { useLogout } from '../../../layouts/useLogout'
import { ADMIN_ROLES, hasAnyRole } from '../../../lib/auth'
import { portalAccount } from '../../../lib/menu'
import { departmentLabel } from '../feed/text'

// Hai mục đứng riêng thành ô lớn, phần còn lại của menu dưới tên nằm trong danh sách.
const TILES = ['/portal/journey', '/portal/card']
const rowClass = 'flex min-h-[50px] w-full items-center gap-3 rounded-lg px-1.5 text-left font-bold hover:bg-soft'
const tileClass = 'flex min-h-[140px] flex-col justify-between rounded-2xl p-3.5 text-paper'

/** Lời mời lên trang Gương mặt còn chờ mình trả lời. */
const Invite = ({ title, text, action, to }: ReturnType<typeof noticeView>) => (
  <section className="mt-4 flex items-center gap-3 rounded-2xl bg-apc-gold-pale px-3.5 py-3">
    <Icon name="face" className="text-[30px] text-[#6B4700]" />
    <div className="min-w-0 flex-1 leading-snug">
      <h2 className="font-extrabold">{title}</h2>
      <p className="text-[14.5px] text-[#6B4700]">{text}</p>
    </div>
    <Link to={to} className={buttonClass('blue', 'shrink-0')}>
      {action}
    </Link>
  </section>
)

/** Trang Tôi: nơi vào các trang riêng của mình trên điện thoại (máy tính có menu dưới tên). */
export function MePage() {
  const { user } = useAuth()
  const profile = useContext(MyProfileContext)
  const { logout, leaveDialog } = useLogout()
  const present = usePresentThisYear()
  // Trả lời xong thì API thôi gửi thông báo này, thẻ tự mất.
  const invite = useNotices().items?.find((notice) => notice.type === 'FEATURE_INVITE')
  const canManage = hasAnyRole(user, ['DEPARTMENT_MANAGER', 'BOARD'])
  const about = profile && [profile.department ? departmentLabel(profile.department.name) : 'Chưa vào ban', profile.studentId && `MSSV ${profile.studentId}`].filter(Boolean).join(', ')

  return (
    <main className="mx-auto max-w-[560px]">
      <div className="flex items-center gap-3.5">
        <PersonAvatar key={profile?.avatarUrl} name={user?.fullName ?? '?'} src={profile?.avatarUrl} size={72} />
        <div className="min-w-0">
          <h1 className="font-display text-[26px] font-extrabold leading-[1.1] [overflow-wrap:anywhere]">{user?.fullName}</h1>
          <p className="min-h-[1.45em] text-muted">{about}</p>
        </div>
      </div>

      {invite && <Invite {...noticeView(invite)} />}

      <div className={`${invite ? 'mt-3' : 'mt-4'} grid grid-cols-2 gap-2.5`}>
        <Link to={TILES[0]!} className={`${tileClass} bg-apc-blue`}>
          <Icon name="workspace_premium" className="text-[30px] text-apc-gold-soft" />
          <span>
            <b className="block font-display text-[21px] font-bold leading-tight">Hành trình</b>
            {present !== undefined && !user?.alumni ? `${present} buổi năm nay` : 'Các buổi bạn đã tham gia'}
          </span>
        </Link>
        <Link to={user?.alumni ? '/portal/alumni' : TILES[1]!} className={`${tileClass} bg-ink`}>
          <Icon name={user?.alumni ? 'waving_hand' : 'badge'} className="text-[30px] text-apc-gold-soft" />
          <span>
            <b className="block font-display text-[21px] font-bold leading-tight">{user?.alumni ? 'Giữ liên lạc' : 'Thẻ của tôi'}</b>
            {user?.alumni ? 'Xem hoặc sửa câu trả lời của bạn' : 'Chạm để mở thẻ'}
          </span>
        </Link>
      </div>

      {hasAnyRole(user, ADMIN_ROLES) && (
        <Link to="/admin" className="mt-2.5 flex items-center gap-3 rounded-2xl bg-apc-gold-pale px-3.5 py-3">
          <Icon name="admin_panel_settings" className="text-[26px]" />
          <span className="min-w-0 flex-1">
            <b className="block font-extrabold">Vào khu quản trị</b>
            <span className="text-[14.5px] font-semibold">{canManage ? 'Xét đơn, tạo sự kiện, điểm danh' : 'Tài khoản, phân quyền, nhật ký'}</span>
          </span>
          <Icon name="chevron_right" />
        </Link>
      )}

      <ul className="mt-3.5 border-t-2 border-ink pt-0.5">
        {portalAccount(user).filter((item) => !TILES.includes(item.to)).map((item) => (
          <li key={item.to}>
            <Link to={item.to} className={rowClass}>
              <Icon name={item.icon} className="text-[23px] text-apc-blue" />
              {item.label}
            </Link>
          </li>
        ))}
        <li>
          <button type="button" onClick={logout} className={`${rowClass} text-apc-red`}>
            <Icon name="logout" className="text-[23px]" />
            Đăng xuất
          </button>
        </li>
      </ul>
      {leaveDialog}
    </main>
  )
}
