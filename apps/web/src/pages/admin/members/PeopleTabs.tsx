import { SubTabs } from '../../../components/SubTabs'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasRole } from '../../../lib/auth'
import { GROUPS } from './contacts/contactText'

export type PeopleCounts = { inside: number; followUp: number; alumni?: number; guests?: number; partners?: number }

/** Bốn nhóm người của trang Thành viên; trưởng ban chỉ có tab Trong CLB. `counts` khi trang đã tự tải số đếm. */
export function PeopleTabs({ counts }: { counts?: Partial<PeopleCounts> | undefined }) {
  const isBoard = hasRole(useAuth().user, 'BOARD')
  const own = useApi<PeopleCounts>(counts ? null : '/admin/members/counts')
  const data = counts ?? own.data
  return (
    <SubTabs
      label="Nhóm người"
      tabs={[
        { to: '/admin/members', label: 'Trong CLB', count: data?.inside },
        ...(isBoard ? GROUPS.map(({ key, tab }) => ({ to: `/admin/members?group=${key}`, label: tab, count: data?.[key] })) : []),
      ]}
    />
  )
}
