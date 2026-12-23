import { DeniedState } from '../components/DeniedState'
import type { Role } from '../lib/auth'

/** PAGE-SYS-03: đã đăng nhập nhưng vai hiện có không mở được trang này. `compact` khi nằm trong khung portal, quản trị. */
export function Forbidden({ compact = false, roles }: { compact?: boolean; roles?: readonly Role[] | undefined }) {
  return (
    <main className={compact ? '' : 'grid min-h-[calc(100svh-72px)] place-items-center px-4 py-10'}>
      <DeniedState roles={roles} heading="h1" />
    </main>
  )
}
