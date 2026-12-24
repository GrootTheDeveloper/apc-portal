import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { Icon } from '../components/Icon'
import { PersonAvatar } from '../components/PersonAvatar'
import { useAuth } from '../hooks/useAuth'
import { portalAccount } from '../lib/menu'
import { type MyProfile, myTitle, usePresentThisYear } from './myProfile'
import { useLogout } from './useLogout'

function PresentCount() {
  const count = usePresentThisYear()
  return count ? <span className="ml-auto text-[14.5px] font-bold text-muted">{count} buổi</span> : null
}

/** Bấm vào tên thì mở menu của riêng mình. Dùng chung cho khung thành viên và khung quản trị. */
export function AccountMenu({ profile, showName = true, className = '' }: { profile: MyProfile | undefined; showName?: boolean; className?: string }) {
  const { user } = useAuth()
  const { logout, leaveDialog } = useLogout()
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDetailsElement>(null)
  const close = () => {
    if (menu.current) menu.current.open = false
  }
  const name = user?.fullName ?? ''
  return (
    <>
      <details
        ref={menu}
        className={`account-menu ${className}`}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && close()}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !menu.current?.open) return
          close()
          menu.current.querySelector('summary')?.focus()
        }}
      >
        <summary role="button" aria-expanded={open} aria-label={`Menu của ${name || 'tôi'}`}>
          {showName && <span className="max-w-[200px] truncate max-xl:hidden">{name}</span>}
          <PersonAvatar key={profile?.avatarUrl} name={name || '?'} src={profile?.avatarUrl} size={40} />
          <Icon name={open ? 'arrow_drop_up' : 'arrow_drop_down'} className="text-[24px]" />
        </summary>
        {/* Chỉ dựng khi mở: số buổi đã đi là một lượt gọi API riêng. */}
        {open && (
          <div tabIndex={-1}>
            <div className="flex items-center gap-3 border-b border-[var(--line)] px-[18px] py-4">
              <PersonAvatar name={name || '?'} src={profile?.avatarUrl} size={54} />
              <p className="min-w-0 leading-tight">
                <b className="block font-display text-[20px] font-bold [overflow-wrap:anywhere]">{name}</b>
                <span className="text-[14.5px] text-muted">{myTitle(user, profile)}</span>
              </p>
            </div>
            <ul>
              {portalAccount(user).map((item) => (
                <li key={item.to}>
                  <Link to={item.to} onClick={close}>
                    <Icon name={item.icon} className="text-[24px] text-apc-blue" />
                    {item.label}
                    {item.to === '/portal/journey' && <PresentCount />}
                  </Link>
                </li>
              ))}
            </ul>
            <ul className="border-t border-[var(--line)]">
              <li>
                <Link to="/" onClick={close}>
                  <Icon name="home" className="text-[24px] text-apc-blue" />
                  Trang chủ CLB
                </Link>
              </li>
              <li>
                <button type="button" onClick={logout} className="text-apc-red-deep">
                  <Icon name="logout" className="text-[24px]" />
                  Đăng xuất
                </button>
              </li>
            </ul>
          </div>
        )}
      </details>
      {leaveDialog}
    </>
  )
}
