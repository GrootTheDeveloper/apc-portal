import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { useApi } from '../../../hooks/useApi'
import { formatDate, formatDateTime } from '../../../lib/format'
import type { ActivityResponse } from '../activity/activity'

const MONTHS = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6]
const BAR_PX = 34
const MILESTONES = [
  { need: 1, label: 'Sự kiện đầu tiên', circle: 'bg-apc-gold text-ink' },
  { need: 5, label: 'Có mặt 5 sự kiện', circle: 'bg-apc-blue text-paper' },
  { need: 10, label: 'Có mặt 10 sự kiện', circle: 'bg-apc-red text-paper' },
]

/** Tháng (1–12) và năm của một thời điểm theo giờ Việt Nam: formatDate trả dd/mm/yyyy. */
const monthOf = (iso: string) => {
  const day = formatDate(iso)
  return { month: Number(day.slice(3, 5)), year: Number(day.slice(6)) }
}

/** Hành trình của tôi: sự kiện sắp tới, số buổi có mặt theo tháng trong năm học (9–6) và các cột mốc. Chỉ đọc từ /portal/me/activity. */
export function JourneyPage() {
  const activity = useApi<ActivityResponse>('/portal/me/activity?page=1&pageSize=100')
  const [now] = useState(() => Date.now())

  const registered = (activity.data?.items ?? []).filter((item) => item.status === 'REGISTERED')
  const upcoming = registered.filter((item) => Date.parse(item.event.endAt) > now).sort((a, b) => a.event.startAt.localeCompare(b.event.startAt))
  const present = registered.filter((item) => item.attendanceStatus === 'PRESENT')
  const held = registered.filter((item) => Date.parse(item.event.endAt) < now)
  const rate = held.length > 0 ? `${Math.round((present.length / held.length) * 100)}%` : '—'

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
        <section className="admin-panel flex flex-wrap items-center justify-between gap-4 p-5">
          {next ? (
            <>
              <div className="min-w-0 basis-80">
                <p className="text-[14px] font-extrabold uppercase text-muted">Sự kiện tiếp theo của bạn</p>
                <Link to={`/portal/events/${next.event.id}`} className="mt-1 block font-display text-[30px] font-bold leading-tight text-apc-blue hover:underline">
                  {next.event.title}
                </Link>
                <p className="text-muted">
                  {formatDateTime(next.event.startAt)} · {next.event.location || (next.event.onlineUrl ? 'Trực tuyến' : 'Chưa cập nhật địa điểm')}
                </p>
              </div>
              <div className="flex gap-2 text-center" aria-label={`Còn ${days} ngày ${hours} giờ`}>
                {[
                  [days, 'ngày'],
                  [hours, 'giờ'],
                ].map(([value, unit]) => (
                  <div key={unit} className="min-w-20 rounded-md bg-apc-gold px-3 py-2 text-ink">
                    <p className="font-display text-[40px] font-bold leading-none">{value}</p>
                    <p className="text-[13px] font-bold">{unit}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="min-w-0 basis-80">
              <p className="font-display text-[26px] font-bold leading-tight">Bạn chưa đăng ký sự kiện nào sắp tới</p>
              <p className="mt-1">
                <Link to="/portal/events" className="font-bold text-apc-blue hover:underline">
                  Xem các sự kiện đang mở
                </Link>
              </p>
            </div>
          )}
        </section>

        <div className="mt-2 flex flex-wrap items-start gap-2">
          <div className="grid min-w-0 flex-[999] basis-96 gap-2">
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['Buổi có mặt', String(present.length), 'text-apc-red'],
                ['Đã đăng ký', String(registered.length), 'text-apc-gold-deep'],
                ['Tỷ lệ tham gia', rate, 'text-apc-blue'],
              ].map(([label, value, color]) => (
                <div key={label} className="admin-panel !mt-0 px-2 py-3">
                  <p className={`font-display text-[36px] font-bold leading-none ${color}`}>{value}</p>
                  <p className="text-[14px] text-muted">{label}</p>
                </div>
              ))}
            </div>
            <section className="admin-panel p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="text-[14px] font-extrabold uppercase text-muted">
                  Năm học {startYear}–{startYear + 1}
                </h2>
                <p className="text-[14px] text-muted">Số buổi có mặt theo tháng · nét đứt là đã đăng ký, chưa diễn ra</p>
              </div>
              <ol className="mt-8 grid h-40 grid-cols-10 items-end gap-3">
                {bars.map(({ month, done, planned }) => (
                  <li key={month} className="flex h-full flex-col justify-end gap-0.5" aria-label={`Tháng ${month}: ${done} buổi có mặt, ${planned} sắp tới`}>
                    {planned > 0 && <div className="rounded-t-md border-2 border-dashed border-apc-blue" style={{ height: planned * BAR_PX }} />}
                    {done > 0 ? (
                      <div className={`relative bg-apc-blue ${planned > 0 ? '' : 'rounded-t-md'}`} style={{ height: done * BAR_PX }}>
                        <span className="absolute inset-x-0 -top-6 text-center font-display text-[20px] font-bold">{done}</span>
                      </div>
                    ) : (
                      planned === 0 && <div className="h-1 bg-ink/15" />
                    )}
                  </li>
                ))}
              </ol>
              <ol className="mt-2 grid grid-cols-10 gap-3 text-center text-[13px] text-muted" aria-hidden>
                {bars.map(({ month }) => (
                  <li key={month}>T{month}</li>
                ))}
              </ol>
            </section>
          </div>
          <section className="admin-panel min-w-0 flex-1 basis-72 p-4 lg:max-w-[380px]">
            <h2 className="text-[14px] font-extrabold uppercase text-muted">Cột mốc</h2>
            <ul className="mt-1 divide-y divide-[var(--line)]">
              {MILESTONES.map(({ need, label, circle }) => {
                const got = present.length >= need
                return (
                  <li key={need} className={`flex items-center gap-3 py-2.5 ${got ? '' : 'opacity-50'}`}>
                    <span aria-hidden className={`grid h-11 w-11 shrink-0 place-items-center rounded-full font-display text-[18px] font-bold ${circle}`}>
                      {need}
                    </span>
                    <div>
                      <p className="font-bold">{label}</p>
                      <p className="text-[14px] text-muted">{got ? 'Đã đạt' : `Còn ${need - present.length} buổi nữa`}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </AsyncState>
    </main>
  )
}
