import { Link } from 'react-router-dom'

import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasAnyRole, type Role } from '../../../lib/auth'
import { ADMIN_MENU, visibleMenu } from '../../../lib/menu'

const MANAGER_OR_BOARD = ['DEPARTMENT_MANAGER', 'BOARD'] as const
const BOARD_OR_TECH = ['BOARD', 'TECH_ADMIN'] as const

type Counted = { total?: number; items?: unknown[]; pending?: unknown[] }
type Tile = { label: string; roles: readonly Role[]; api: string; to: string }

// Mỗi ô đếm bằng chính API danh sách của trang đích nên luôn đúng phạm vi vai trò (quản lý ban chỉ thấy số của ban mình).
const TODO: readonly Tile[] = [
  { label: 'Yêu cầu dữ liệu cá nhân mới', roles: ['BOARD'], api: '/admin/data-requests?status=NEW&pageSize=1', to: '/admin/data-requests?status=NEW' },
  { label: 'Phân quyền chờ xử lý', roles: BOARD_OR_TECH, api: '/admin/access-control', to: '/admin/access-control' },
  { label: 'Vai trò sắp hết hạn', roles: ['BOARD'], api: '/admin/accounts/expiring-roles', to: '/admin/accounts' },
  { label: 'Tài khoản đang bị khóa', roles: BOARD_OR_TECH, api: '/admin/accounts?status=LOCKED&pageSize=1', to: '/admin/accounts?status=LOCKED' },
  { label: 'Email gửi lỗi', roles: MANAGER_OR_BOARD, api: '/admin/email-deliveries?status=FAILED&pageSize=1', to: '/admin/email-deliveries?status=FAILED' },
]
const RUNNING: readonly Tile[] = [
  { label: 'Đợt tuyển đang mở', roles: MANAGER_OR_BOARD, api: '/admin/recruitment?status=OPEN&pageSize=1', to: '/admin/recruitment' },
  { label: 'Sự kiện đang công bố', roles: MANAGER_OR_BOARD, api: '/admin/events?status=PUBLISHED&pageSize=1', to: '/admin/events?status=PUBLISHED' },
  { label: 'Sự kiện còn là bản nháp', roles: MANAGER_OR_BOARD, api: '/admin/events?status=DRAFT&pageSize=1', to: '/admin/events?status=DRAFT' },
  { label: 'Bài viết còn là bản nháp', roles: MANAGER_OR_BOARD, api: '/admin/content/posts?status=DRAFT&pageSize=1', to: '/admin/content/posts?status=DRAFT' },
]

/** Một ô số. `urgent`: có việc thì tô vàng. Ô lỗi thì thử lại riêng, không ảnh hưởng ô khác. */
function CountTile({ tile, urgent }: { tile: Tile; urgent?: boolean }) {
  const { data, loading, error, reload } = useApi<Counted>(tile.api)
  const count = data?.total ?? data?.pending?.length ?? data?.items?.length ?? 0
  if (error) {
    return (
      <div className="admin-panel admin-body h-full">
        <p className="font-bold">{tile.label}</p>
        <button type="button" className="font-bold text-apc-blue underline" onClick={reload}>
          Không tải được, thử lại
        </button>
      </div>
    )
  }
  return (
    <Link to={tile.to} className={`admin-panel admin-body block h-full ${urgent && count > 0 ? '!bg-apc-gold-pale hover:!bg-apc-gold-soft' : 'hover:bg-apc-blue-pale'}`}>
      <span className={`block font-display text-[32px] font-bold leading-none ${count > 0 ? '' : 'text-muted'}`}>{loading ? '…' : count}</span>
      <span className="mt-1 block font-bold">{tile.label}</span>
    </Link>
  )
}

/** PAGE-MGT-01: việc cần xử lý, việc đang chạy và lối tắt, theo đúng vai trò đang đăng nhập. */
export function AdminHomePage() {
  const { user } = useAuth()
  const items = visibleMenu(ADMIN_MENU, user).flatMap((group) => group.items).filter((item) => item.to !== '/admin')
  const groups = [
    { title: 'Cần xử lý', urgent: true, tiles: TODO.filter((tile) => hasAnyRole(user, tile.roles)) },
    { title: 'Đang chạy', urgent: false, tiles: RUNNING.filter((tile) => hasAnyRole(user, tile.roles)) },
  ].filter((group) => group.tiles.length > 0)
  return (
    <main className="grid gap-4">
      <h1 className="sr-only">Tổng quan quản trị</h1>
      {groups.map((group) => (
        <section key={group.title}>
          <h2 className="mb-1.5 text-[16px] font-extrabold">{group.title}</h2>
          <ul className="grid grid-cols-2 gap-2 lg:grid-cols-5">
            {group.tiles.map((tile) => (
              <li key={tile.label}>
                <CountTile tile={tile} urgent={group.urgent} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h2 className="mb-1.5 text-[16px] font-extrabold">Lối tắt</h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {items.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="admin-panel admin-body flex items-center justify-between font-bold hover:bg-apc-blue-pale">
                {item.title ?? item.label}
                <span aria-hidden>→</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
