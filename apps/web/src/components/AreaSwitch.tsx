import { Link } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'
import { ADMIN_ROLES, hasAnyRole } from '../lib/auth'
import { Icon } from './Icon'

const AREAS = [
  { key: 'me', label: 'Của tôi', to: '/portal', icon: 'person' },
  { key: 'admin', label: 'Quản trị', to: '/admin', icon: 'admin_panel_settings' },
] as const

/** Nút chuyển giữa khu thành viên và khu quản trị; người không có vai quản trị thì không thấy. Điện thoại chỉ hiện khu kia. */
export function AreaSwitch({ current, className = '' }: { current: 'me' | 'admin'; className?: string }) {
  const { user } = useAuth()
  if (!hasAnyRole(user, ADMIN_ROLES)) return null
  return (
    <div role="group" aria-label="Chuyển khu" className={`inline-flex shrink-0 rounded-[9px] bg-soft p-[3px] ${className}`}>
      {AREAS.map((area) => (
        <Link
          key={area.key}
          to={area.to}
          aria-current={area.key === current ? 'true' : undefined}
          className={`inline-flex min-h-11 lg:min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 text-[15px] font-extrabold ${
            area.key === current ? 'bg-ink text-paper max-lg:hidden' : 'text-ink hover:text-apc-blue'
          }`}
        >
          <Icon name={area.icon} className="text-[19px]" />
          <span className="max-[359px]:sr-only">{area.label}</span>
        </Link>
      ))}
    </div>
  )
}
