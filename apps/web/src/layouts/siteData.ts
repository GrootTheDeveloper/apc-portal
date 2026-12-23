import { useOutletContext } from 'react-router-dom'

import type { useApi } from '../hooks/useApi'
import type { Page } from '../lib/api'
import { formatDate } from '../lib/format'
import { daysUntil } from '../lib/vnTime'
import type { AboutData } from '../pages/about/types'
import type { RecruitmentRound } from '../pages/recruitment/types'

/** Đợt đang nhận đơn; `null` là không có đợt nào mở, `undefined` là chưa biết (đang tải hoặc tải lỗi). */
export type OpenRound = RecruitmentRound | null | undefined

export type SiteContext = {
  round: OpenRound
  rounds: ReturnType<typeof useApi<Page<RecruitmentRound>>>
  about: ReturnType<typeof useApi<AboutData>>
}

/** Đợt tuyển và thông tin CLB mà khung trang công khai đã tải sẵn; trang bên trong dùng lại, không gọi lần nữa. */
export const useSiteContext = () => useOutletContext<SiteContext>()

export const applyPath = (round: Pick<RecruitmentRound, 'slug'>) => `/recruitment/${round.slug}/apply`

/** "còn 9 ngày", hoặc "hôm nay là hạn cuối" khi đợt đóng ngay trong ngày. */
export function timeLeft(closesAt: string, now = new Date()): string {
  const days = daysUntil(closesAt, now)
  return days > 0 ? `còn ${days} ngày` : 'hôm nay là hạn cuối'
}

/** "31/12" */
export const shortDate = (value: string) => formatDate(value).slice(0, 5)
