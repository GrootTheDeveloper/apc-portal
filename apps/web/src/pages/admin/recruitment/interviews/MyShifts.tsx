import { Link } from 'react-router-dom'

import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { formatTime, formatWeekday } from '../../../../lib/format'
import type { InterviewItem } from '../../../recruitment/types'
import { applicationSummary, givenName, shortName } from '../board'
import { countdown, placeLabel, shiftsTitle } from './interviewText'

const summary = ({ application: { cohort, desiredDepartment } }: InterviewItem) => applicationSummary({ cohort, desiredDepartment })

/** Ca của người đang xem, đứng đầu tab trên điện thoại: ca kế tiếp, các ca cùng ngày, rồi ngày sau đó. */
export function MyShifts({ roundId, days, viewerId, now }: { roundId: string; days: InterviewItem[][]; viewerId: string | undefined; now: Date }) {
  const [today, later] = days
  const [first, ...rest] = today ?? []
  if (!today || !first) return null
  const partners = (items: InterviewItem[]) => [...new Set(items.flatMap(({ assessments }) => assessments.filter(({ interviewerId }) => interviewerId !== viewerId).map(({ interviewer }) => shortName(interviewer.fullName))))].join(', ')
  const open = (item: InterviewItem) => `/admin/recruitment/${roundId}/applications/${item.application.id}`
  const place = placeLabel(first)

  const row = (item: InterviewItem, note: string) => (
    <li key={item.id}>
      <Link to={open(item)} className="flex min-h-[72px] items-center gap-3.5 rounded-xl bg-soft px-3 py-2 hover:bg-apc-blue-pale">
        <span className="font-display text-[21px] font-bold text-apc-blue">{formatTime(item.startAt)}</span>
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block font-extrabold [overflow-wrap:anywhere]">{item.application.applicantName}</span>
          <span className="block text-[14.5px] text-muted">{note}</span>
        </span>
        <Icon name="chevron_right" className="text-[22px]" />
      </Link>
    </li>
  )

  return (
    <section aria-labelledby="my-shifts" className="mb-6 md:hidden">
      <p className="font-bold text-muted">
        {formatWeekday(first.startAt)}, {place === 'online' ? place : `gặp tại ${place}`}
      </p>
      <h2 id="my-shifts" className="mb-3 font-display text-[30px] font-extrabold leading-tight">
        {shiftsTitle(today, now)}
      </h2>
      <div className="mb-3 rounded-2xl bg-ink p-4 text-paper">
        <p className="font-extrabold text-apc-gold-soft">{countdown(first, now)}</p>
        <div className="mb-3 flex items-center gap-3.5">
          <span className="font-display text-[42px] font-extrabold leading-none">{formatTime(first.startAt)}</span>
          <span className="min-w-0 leading-snug">
            <span className="block font-display text-[21px] font-bold [overflow-wrap:anywhere]">{first.application.applicantName}</span>
            <span className="block">{summary(first)}</span>
          </span>
        </div>
        <Link to={open(first)} className={buttonClass('primary', 'w-full')}>
          <Icon name="description" className="text-[20px]" />
          Mở đơn của {givenName(first.application.applicantName)}
        </Link>
      </div>
      {rest.length > 0 && <ul className="grid gap-2">{rest.map((item) => row(item, summary(item)))}</ul>}
      {partners(today) && (
        <p className="mt-3 flex items-center gap-2 text-muted">
          <Icon name="group" className="text-[21px] text-apc-blue" />
          Bạn phỏng vấn cùng {partners(today)}.
        </p>
      )}
      {later && (
        <>
          <h3 className="mb-2 mt-4 font-display text-[18px] font-bold">Ca sau, {formatWeekday(later[0]!.startAt).replace(/^Thứ/, 'thứ')}</h3>
          <ul className="grid gap-2">
            {later.map((item) => {
              const others = partners([item])
              const where = placeLabel(item)
              return row(item, `${where === 'online' ? 'Online' : `Gặp ở ${where}`}${others ? `, cùng ${others}` : ''}`)
            })}
          </ul>
        </>
      )}
    </section>
  )
}
