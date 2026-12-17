import { useState } from 'react'

import { ROLE_LABEL } from '../../admin/members/members.types'
import { type DirectoryRole, formatDirectoryRole, safeAvatarSrc } from './types'

export function MemberAvatar({
  fullName,
  avatarUrl,
  size = 'md',
}: {
  fullName: string
  avatarUrl: string | null
  size?: 'md' | 'lg'
}) {
  const [broken, setBroken] = useState(false)
  const src = broken ? null : safeAvatarSrc(avatarUrl)
  const initial = fullName.trim().charAt(0).toUpperCase() || '?'
  const boxClass = size === 'lg' ? 'h-14 w-14 text-xl' : 'h-8 w-8 text-[13px]'

  return (
    <div className={`${boxClass} shrink-0 overflow-hidden rounded-full bg-apc-blue-pale`}>
      {src ? (
        <img
          src={src}
          alt={fullName}
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <div
          aria-hidden
          className="flex h-full w-full items-center justify-center font-bold text-apc-blue-deep"
        >
          {initial}
        </div>
      )}
    </div>
  )
}

export function DirectoryRoleBadges({
  roles,
  showAll = false,
}: {
  roles: DirectoryRole[]
  showAll?: boolean
}) {
  const elevated = roles.filter((r) => r.role !== 'MEMBER')
  const visible = showAll || elevated.length === 0 ? roles : elevated

  return (
    <div className="flex flex-wrap gap-1">
      {visible.map((grant, index) => {
        const badgeClass =
          grant.role === 'BOARD'
            ? 'admin-badge-blue'
            : grant.role === 'DEPARTMENT_MANAGER'
              ? 'admin-badge-gold'
              : grant.role === 'TECH_ADMIN'
                ? 'admin-badge-ink'
                : ''
        return (
          <span
            key={`${grant.role}-${grant.departmentId ?? 'all'}-${index}`}
            className={`admin-badge ${badgeClass}`}
          >
            {showAll ? formatDirectoryRole(grant) : ROLE_LABEL[grant.role]}
          </span>
        )
      })}
    </div>
  )
}

export function DirectoryTagList({
  items,
  limit,
  emptyText,
}: {
  items: string[]
  limit?: number
  emptyText?: string
}) {
  if (items.length === 0) {
    return emptyText ? <p className="text-muted">{emptyText}</p> : null
  }
  const shown = limit ? items.slice(0, limit) : items
  const remaining = limit ? Math.max(0, items.length - limit) : 0

  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((item, index) => (
        <span key={`${item}-${index}`} className="admin-badge !whitespace-normal [overflow-wrap:anywhere]">
          {item}
        </span>
      ))}
      {remaining > 0 && (
        <span className="admin-badge admin-badge-blue">+{remaining}</span>
      )}
    </div>
  )
}
