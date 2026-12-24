import type { Dispatch, SetStateAction } from 'react'

import type { AdminRoundRow, ApplicationList } from '../../recruitment/types'
import type { NewAccount } from './resultActions'

/** Tài khoản vừa tạo theo mã đơn, kèm đã nhắn mật khẩu tạm hay chưa. */
export type NewAccounts = Record<string, NewAccount & { sent: boolean }>

/** Dữ liệu chung của ba tab: đợt đang xem và mọi đơn trong phạm vi của người xem. */
export type RecruitmentTabProps = { round: AdminRoundRow; list: ApplicationList; reload: () => void; accounts: NewAccounts; setAccounts: Dispatch<SetStateAction<NewAccounts>> }

/** Link tới một tab của trang Tuyển, giữ năm học và đợt đang xem. Không có `tab` là Xét đơn. */
export function recruitmentPath(current: URLSearchParams, tab?: 'interviews' | 'results') {
  const next = new URLSearchParams()
  for (const key of ['year', 'roundId']) if (current.get(key)) next.set(key, current.get(key)!)
  if (tab) next.set('tab', tab)
  return `/admin/recruitment${next.size > 0 ? `?${next}` : ''}`
}
