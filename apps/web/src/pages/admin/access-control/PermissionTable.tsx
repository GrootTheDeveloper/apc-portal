import { useState } from 'react'

import { AsyncState } from '../../../components/AsyncState'
import { pillClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import type { ManagedRole, RoleHolder } from '../accounts/accountTypes'

type Level = 'yes' | 'department' | 'press' | 'view' | 'incident' | 'no'
type Column = 'board' | 'manager' | 'tech' | 'member'
type Group = { label: string; icon: string; rows: ({ key: string; label: string; note?: string } & Record<Column, Level>)[] }

const LEVELS: Record<Level, { label: string; icon: string; tone: string }> = {
  yes: { label: 'Được', icon: 'check', tone: 'bg-apc-blue text-paper' },
  department: { label: 'Chỉ ban mình', icon: 'groups', tone: 'bg-apc-blue-pale text-apc-blue-deep' },
  press: { label: 'Truyền thông', icon: 'campaign', tone: 'bg-apc-blue-pale text-apc-blue-deep' },
  view: { label: 'Chỉ xem', icon: 'visibility', tone: 'bg-apc-gold-pale text-[#6b4700]' },
  incident: { label: 'Khi có sự cố', icon: 'warning', tone: 'bg-apc-gold-pale text-[#6b4700]' },
  no: { label: 'Không', icon: 'remove', tone: '!font-normal text-muted' },
}
const COLUMNS: { key: Column; role: ManagedRole | null; label: string; tone: string }[] = [
  { key: 'board', role: 'BOARD', label: 'Ban Chủ nhiệm', tone: 'bg-apc-blue text-paper' },
  { key: 'manager', role: 'DEPARTMENT_MANAGER', label: 'Trưởng ban', tone: 'bg-apc-blue-pale' },
  { key: 'tech', role: 'TECH_ADMIN', label: 'Quyền kỹ thuật', tone: 'bg-ink text-paper' },
  { key: 'member', role: null, label: 'Thành viên', tone: 'bg-soft' },
]

/**
 * "Ai làm được gì". Nội dung lấy từ API, nơi có test so với quyền thật. Điện thoại thì xem từng vai một.
 * Người giữ quyền kỹ thuật chỉ thấy ai cùng vai với mình, nên cột khác không có ảnh và số người.
 */
export function PermissionTable({ holders, memberCount }: { holders: readonly RoleHolder[]; memberCount: number }) {
  const table = useApi<{ groups: Group[] }>('/admin/access-control/permissions')
  const [shown, setShown] = useState<Column>('board')
  const only = (key: Column) => (key === shown ? '' : 'max-md:hidden')

  return (
    <section aria-label="Ai làm được gì" className="mt-6">
      <AsyncState loading={table.loading} error={table.error} empty={false} onRetry={table.reload}>
        <div role="group" aria-label="Xem quyền của vai" className="mb-3 flex flex-wrap gap-2 md:hidden">
          {COLUMNS.map((column) => (
            <button key={column.key} type="button" aria-pressed={column.key === shown} className={pillClass(column.key === shown)} onClick={() => setShown(column.key)}>
              {column.label}
            </button>
          ))}
        </div>
        <table className="permission-table">
          <thead>
            <tr>
              <td>
                <div className="flex items-end gap-3">
                  <img src="/assets/mascot/song_quen.webp" alt="" width={72} height={108} className="h-[108px] w-auto max-md:hidden" />
                  <p className="max-w-[260px] pb-1.5 text-muted">
                    Nếu một bạn giữ nhiều vai, bạn ấy sẽ có đầy đủ quyền của tất cả các vai đó. Riêng Ban Chủ nhiệm và quyền kỹ thuật thì không giữ cùng lúc.
                  </p>
                </div>
              </td>
              {COLUMNS.map((column) => {
                const people = holders.filter((holder) => holder.role === column.role)
                return (
                  <th key={column.key} scope="col" className={only(column.key)}>
                    <span className={`block rounded-[14px] px-1 py-3 ${column.tone}`}>
                      <span className="block whitespace-nowrap font-display text-[18px] font-bold leading-tight">{column.label}</span>
                      {people.length > 0 && (
                        <span className="my-1 flex h-8 items-center justify-center pl-2">
                          {people.slice(0, 5).map((holder) => (
                            <PersonAvatar key={holder.roleId} name={holder.fullName} src={holder.avatarUrl} size={30} className="-ml-2" />
                          ))}
                        </span>
                      )}
                      {!column.role && (
                        <span className="my-1 flex h-8 items-center justify-center">
                          <Icon name="diversity_3" className="text-[28px]" />
                        </span>
                      )}
                      <span className="block text-[14px]">{column.role ? people.length > 0 && `${people.length} bạn` : `cả ${memberCount} bạn`}</span>
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          {table.data?.groups.map((group) => (
            <tbody key={group.label}>
              <tr>
                <th scope="rowgroup" colSpan={5} className="permission-group">
                  <span className="flex items-center gap-3">
                    <Icon name={group.icon} className="text-[24px] text-apc-blue" />
                    {group.label}
                  </span>
                </th>
              </tr>
              {group.rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">
                    {row.label}
                    {row.note && <span className="block text-[14px] font-normal text-muted">{row.note}</span>}
                  </th>
                  {COLUMNS.map((column) => {
                    const level = LEVELS[row[column.key]]
                    return (
                      <td key={column.key} className={only(column.key)}>
                        <span className={`permission-level ${level.tone}`}>
                          <Icon name={level.icon} className="text-[19px]" />
                          {level.label}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        <p className="mt-3 flex items-center gap-2.5 rounded-xl bg-soft px-4 py-3 font-bold">
          <Icon name="lock" className="text-[20px] text-apc-blue" />
          Không thành viên nào có thể tự đổi vai của chính mình. Ngoài ra, Trưởng ban chỉ công bố được các buổi riêng của ban mình.
        </p>
      </AsyncState>
    </section>
  )
}
