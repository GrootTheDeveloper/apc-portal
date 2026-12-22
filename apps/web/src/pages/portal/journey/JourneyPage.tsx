import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { useApi } from '../../../hooks/useApi'
import { formatDate, formatTime, vnParts } from '../../../lib/format'
import type { ActivityResponse } from '../activity/activity'
import type { PortalEventListItem } from '../events/types'
import { weeklyStreak } from './streak'

const MONTHS = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6]
const BAR_PX = 34
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']
// kind: 'present' tính theo số buổi có mặt, 'streak' theo chuỗi tuần dài nhất.
const MILESTONES = [
  { need: 1, kind: 'present', label: 'Sự kiện đầu tiên', circle: 'bg-[#F2A900] text-[#081F3D]', unit: 'sự kiện' },
  { need: 5, kind: 'present', label: 'Tham gia 5 sự kiện', circle: 'bg-[#1568C9] text-white', unit: 'sự kiện' },
  { need: 10, kind: 'present', label: 'Tham gia 10 sự kiện', circle: 'bg-[#D2391C] text-white', unit: 'sự kiện' },
  { need: 3, kind: 'streak', label: 'Ba tuần liên tiếp', circle: 'bg-[#0B4A94] text-white', unit: 'tuần' },
] as const

/** Tháng (1–12) và năm của một thời điểm theo giờ Việt Nam. */
const monthOf = (iso: string) => {
  const { year, month } = vnParts(iso)
  return { month, year }
}

/** "Thứ Ba 22/12 · 19:00 · Hội trường A" (giờ Việt Nam). */
function whenWhere(event: { startAt: string; location?: string | null; onlineUrl?: string | null }) {
  const { year, month, day } = vnParts(event.startAt)
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
  const place = event.location || (event.onlineUrl ? 'Trực tuyến' : 'Chưa cập nhật địa điểm')
  return `${weekday} ${formatDate(event.startAt).slice(0, 5)} · ${formatTime(event.startAt)} · ${place}`
}

type JourneyProfile = { skills: string[]; interestAreas: string[] }

/** Hành trình của tôi: sự kiện tiếp theo, số buổi có mặt theo tháng trong năm học (9–6), cột mốc và gợi ý. */
export function JourneyPage() {
  const activity = useApi<ActivityResponse>('/portal/me/activity?page=1&pageSize=100')
  const profile = useApi<JourneyProfile>('/portal/me/profile')
  const events = useApi<{ items: PortalEventListItem[] }>('/portal/events?page=1&pageSize=50')
  const [now] = useState(() => Date.now())

  const registered = (activity.data?.items ?? []).filter((item) => item.status === 'REGISTERED')
  const upcoming = registered.filter((item) => Date.parse(item.event.endAt) > now).sort((a, b) => a.event.startAt.localeCompare(b.event.startAt))
  const present = registered.filter((item) => item.attendanceStatus === 'PRESENT')
  const held = registered.filter((item) => Date.parse(item.event.endAt) < now)
  // Chỉ chia trong các buổi đã xong: buổi chưa kết thúc mà đã điểm danh sẽ đẩy tỷ lệ quá 100%.
  const rate = held.length > 0 ? `${Math.round((held.filter((item) => present.includes(item)).length / held.length) * 100)}%` : '—'
  const streak = weeklyStreak(held.map((item) => ({ endAt: item.event.endAt, present: item.attendanceStatus === 'PRESENT' })))

  // Gợi ý: sự kiện sắp tới chưa đăng ký; ưu tiên khớp lĩnh vực quan tâm hoặc kỹ năng trong tên/loại.
  const keywords = [...(profile.data?.interestAreas ?? []), ...(profile.data?.skills ?? [])]
  const open = (events.data?.items ?? [])
    .filter((event) => Date.parse(event.startAt) > now && event.myRegistrationStatus !== 'REGISTERED')
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
  const matchedBy = (event: PortalEventListItem) => keywords.find((word) => `${event.title} ${event.eventType}`.toLowerCase().includes(word.toLowerCase()))
  const matched = open.filter((event) => matchedBy(event))
  const topic = matched[0] ? matchedBy(matched[0]) : undefined

  // Năm học đang diễn ra: từ tháng 9 năm đó (tháng 1–8 thuộc năm học bắt đầu năm trước).
  const today = monthOf(new Date(now).toISOString())
  const startYear = today.month >= 9 ? today.year : today.year - 1
  const bars = MONTHS.map((month) => {
    const year = month >= 9 ? startYear : startYear + 1
    const inMonth = (items: typeof registered) => items.filter((item) => {
      const at = monthOf(item.event.startAt)
      return at.month === month && at.year === year
    }).length
    return { month, done: inMonth(present), planned: inMonth(upcoming) }
  })

  const next = upcoming[0]
  const left = next ? Math.max(0, Date.parse(next.event.startAt) - now) : 0
  const days = Math.floor(left / 86_400_000)
  const hours = Math.floor((left % 86_400_000) / 3_600_000)

  return (
    <main>
      <h1 className="sr-only">Hành trình của tôi</h1>
      <AsyncState loading={activity.loading} error={activity.error} empty={!activity.data} onRetry={activity.reload}>
        <div className="flex flex-wrap items-start gap-6">
          <div className="grid min-w-0 flex-[999] basis-[560px] gap-4">
            <section className="flex flex-wrap items-center justify-between gap-5 rounded-lg bg-[#081F3D] px-7 py-6 text-white">
              <div className="min-w-0">
                <p className="text-[14px] font-extrabold uppercase text-[#F2A900]">Sự kiện tiếp theo của bạn</p>
                {next ? (
                  <>
                    <Link to={`/portal/events/${next.event.id}`} className="mt-1 block font-display text-[30px] font-bold leading-tight text-white hover:underline">
                      {next.event.title}
                    </Link>
                    <p className="mt-1 text-[#DCE9FA]">{whenWhere(next.event)}</p>
                  </>
                ) : (
                  <>
                    <p className="mt-1 font-display text-[30px] font-bold leading-tight">Bạn chưa đăng ký sự kiện nào sắp tới</p>
                    <p className="mt-1">
                      <Link to="/portal/events" className="font-bold text-[#DCE9FA] underline">
                        Xem các sự kiện đang mở
                      </Link>
                    </p>
                  </>
                )}
              </div>
              {next && (
                <div className="flex gap-2.5 text-center" aria-label={`Còn ${days} ngày ${hours} giờ`}>
                  {[
                    [days, 'ngày'],
                    [hours, 'giờ'],
                  ].map(([value, unit]) => (
                    <div key={unit} className="min-w-16 rounded-lg bg-[#1568C9] px-2.5 py-2">
                      <p className="font-display text-[30px] font-bold leading-none">{value}</p>
                      <p className="text-[13px]">{unit}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="grid grid-cols-3 gap-3">
              {[
                ['Buổi có mặt', String(present.length), 'bg-[#1568C9] text-white'],
                ['Tuần liên tiếp', String(streak.current), 'bg-[#F2A900] text-[#081F3D]'],
                ['Tỷ lệ tham gia', rate, 'bg-[#EEF3F9] text-[#081F3D]'],
              ].map(([label, value, tone]) => (
                <div key={label} className={`rounded-lg px-5 py-4 ${tone}`}>
                  <p className="font-display text-[40px] font-bold leading-none max-sm:text-[30px]">{value}</p>
                  <p className="mt-1 font-bold">{label}</p>
                </div>
              ))}
            </div>

            <section className="portal-card px-5 py-[18px]">
              <div className="flex flex-wrap justify-between gap-3">
                <h2 className="portal-h2">
                  Năm học {startYear}–{startYear + 1}
                </h2>
                <Link to="/portal/activity-history" className="font-bold text-apc-blue underline">
                  Xem từng buổi đã đăng ký
                </Link>
                <p className="basis-full text-[14px] text-[#4F6178]">Số buổi bạn có mặt theo tháng, nét đứt là sự kiện đã đăng ký và chưa diễn ra</p>
              </div>
              <ol className="mt-3.5 grid h-[170px] grid-cols-10 items-end gap-2.5">
                {bars.map(({ month, done, planned }) => (
                  <li key={month} className="flex h-full flex-col justify-end gap-0.5" aria-label={`Tháng ${month}: ${done} buổi có mặt, ${planned} sắp tới`}>
                    {planned > 0 && <div className="box-border rounded-t border-2 border-dashed border-[#1568C9]" style={{ height: planned * BAR_PX }} />}
                    {done > 0 ? (
                      <div className={`relative bg-[#1568C9] ${planned > 0 ? '' : 'rounded-t'}`} style={{ height: done * BAR_PX }}>
                        <span className="absolute inset-x-0 -top-[22px] text-center text-[14px] font-extrabold">{done}</span>
                      </div>
                    ) : (
                      planned === 0 && <div className="h-[3px] bg-[#D5DDE8]" />
                    )}
                  </li>
                ))}
              </ol>
              <ol className="mt-1.5 grid grid-cols-10 gap-2.5 text-center text-[13px] font-bold text-[#4F6178]" aria-hidden>
                {bars.map(({ month }) => (
                  <li key={month}>T{month}</li>
                ))}
              </ol>
            </section>
          </div>

          <aside className="grid min-w-0 flex-1 basis-[300px] gap-4 lg:max-w-[380px]">
            <section className="portal-card px-5 py-[18px]">
              <h2 className="portal-h2">Cột mốc</h2>
              <ul className="mt-2.5 grid gap-2">
                {MILESTONES.map(({ need, kind, label, circle, unit }) => {
                  const have = kind === 'present' ? present.length : streak.longest
                  const got = have >= need
                  return (
                    <li key={label} className={`flex items-center gap-3 rounded-lg bg-[#EEF3F9] px-3.5 py-3 ${got ? '' : 'opacity-45'}`}>
                      <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-full font-display text-[16px] font-bold ${circle}`}>
                        {need}
                      </span>
                      <div>
                        <p className="font-extrabold">{label}</p>
                        <p className="text-[14px] text-[#4F6178]">{got ? 'Đã đạt' : `Còn ${need - have} ${unit} nữa`}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
            <section className="portal-card px-5 py-[18px]">
              <h2 className="portal-h2">Gợi ý cho bạn</h2>
              {matched.length > 0 ? (
                <p className="mt-2">
                  Bạn quan tâm <b>{topic}</b>. Có {matched.length} sự kiện phù hợp sắp tới.
                </p>
              ) : open.length > 0 ? (
                <p className="mt-2">Sự kiện gần nhất bạn chưa đăng ký: {open[0]!.title}.</p>
              ) : (
                <p className="mt-2 text-[#4F6178]">Chưa có sự kiện nào để gợi ý lúc này.</p>
              )}
              {open.length > 0 && (
                <p className="mt-2.5">
                  <Link to={`/portal/events/${(matched[0] ?? open[0]!).id}`} className="font-bold text-apc-blue underline">
                    Xem sự kiện gợi ý
                  </Link>
                </p>
              )}
            </section>
          </aside>
        </div>
      </AsyncState>
    </main>
  )
}
