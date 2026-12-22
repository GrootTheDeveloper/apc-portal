import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../../../components/Button'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { formatDayMonth, formatTime } from '../../../../lib/format'
import type { ApplicationListItem, InterviewItem } from '../../../recruitment/types'
import { capitalize, columnLinkClass, departmentLabel, givenName } from '../board'
import { InviteButton } from './InviteButton'
import { interviewerNames, inviteState, movedFrom, placeLabel, sheetCount } from './interviewText'

/** Mỗi lần hiện chừng này bạn chưa có lịch, còn lại bấm mới mở. */
const FIRST_WAITING = 8

/** Các bạn chưa có lịch, mỗi bạn một nút hẹn. */
export function WaitingColumn({ items, onSchedule }: { items: ApplicationListItem[]; onSchedule: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby="no-interview" className="rounded-xl bg-soft p-2.5">
      <h2 id="no-interview" className="mb-2 flex items-center justify-between px-1 font-display text-[18px] font-bold leading-tight">
        Chưa có lịch <span>{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <p className="px-1 pb-1 text-muted">Bạn nào cũng đã có lịch rồi.</p>
      ) : (
        <ul className="grid gap-1.5">
          {(open ? items : items.slice(0, FIRST_WAITING)).map((item) => (
            <li key={item.id} className="flex items-center gap-2.5 rounded-[10px] bg-paper px-2.5 py-1.5">
              <PersonAvatar name={item.applicantName} size={34} />
              <div className="min-w-0 flex-1 leading-snug">
                <p className="font-extrabold [overflow-wrap:anywhere]">{item.applicantName}</p>
                <p className="text-[14.5px] text-muted">{capitalize(departmentLabel(item.desiredDepartment))}</p>
              </div>
              <button type="button" aria-label={`Hẹn ${item.applicantName} phỏng vấn`} title="Hẹn phỏng vấn" className="grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-apc-blue-pale text-apc-blue-deep hover:bg-apc-blue hover:text-paper" onClick={() => onSchedule(item.id)}>
                <Icon name="add" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!open && items.length > FIRST_WAITING && (
        <button type="button" className={columnLinkClass} onClick={() => setOpen(true)}>
          Xem {items.length - FIRST_WAITING} bạn nữa
        </button>
      )}
    </section>
  )
}

const openPath = (roundId: string, { application }: InterviewItem) => `/admin/recruitment/${roundId}/applications/${application.id}`

type UpcomingRowProps = {
  roundId: string
  interview: InterviewItem
  /** cả ngày không cùng một chỗ gặp nên từng ca phải ghi */
  showPlace: boolean
  onSent: () => void
  onFail: (message: string) => void
  onReschedule: (interview: InterviewItem) => void
}

/** Một ca sắp tới: giờ, ai gặp ai, đã nhắn chưa. */
export function UpcomingRow({ roundId, interview, showPlace, onSent, onFail, onReschedule }: UpcomingRowProps) {
  const { application, assessments, invitedAt, previousStartAt, rescheduleRequest, startAt } = interview
  const state = inviteState(interview)
  return (
    <article className="flex gap-3.5 rounded-[10px] bg-paper px-3 py-2 shadow-[inset_0_0_0_1px_#d5dde8]">
      <p className="w-[56px] shrink-0 font-display text-[21px] font-bold leading-tight text-apc-blue">{formatTime(startAt)}</p>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 pt-0.5 [overflow-wrap:anywhere]">
            <Link to={openPath(roundId, interview)} className="tap font-extrabold hover:text-apc-blue hover:underline">
              {application.applicantName}
            </Link>{' '}
            <span className="font-normal text-muted">{capitalize(departmentLabel(application.desiredDepartment))}</span>
          </h3>
          <span className={`admin-badge ${state.badge}`}>{state.label}</span>
        </div>
        {rescheduleRequest && (
          <p className="font-bold text-[#6b4700] [overflow-wrap:anywhere]">
            {givenName(application.applicantName)} nhắn: {rescheduleRequest}
          </p>
        )}
        {previousStartAt && !invitedAt && <p className="font-bold text-[#6b4700]">{movedFrom(previousStartAt, startAt)}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex min-h-9 items-center gap-2 text-muted">
            <span className="flex shrink-0 -space-x-1.5">
              {assessments.map(({ interviewer }) => (
                <PersonAvatar key={interviewer.id} name={interviewer.fullName} src={interviewer.avatarUrl} size={26} />
              ))}
            </span>
            {interviewerNames(assessments)}
            {showPlace && `, ${placeLabel(interview)}`}
          </p>
          <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:flex-nowrap max-sm:[&>.btn]:flex-1 max-sm:[&>.btn]:!px-2">
            <InviteButton roundId={roundId} interview={interview} applicant={application} variant={invitedAt || rescheduleRequest ? 'outline' : 'blue'} onSent={onSent} onFail={onFail} />
            <Button type="button" variant={rescheduleRequest ? 'blue' : 'outline'} aria-label={`Đổi giờ của ${application.applicantName}`} onClick={() => onReschedule(interview)}>
              <Icon name="edit_calendar" className="text-[20px]" />
              Đổi giờ
            </Button>
          </div>
        </div>
      </div>
    </article>
  )
}

const doneRowClass = 'flex min-h-12 w-full items-center gap-2.5 rounded-[10px] bg-soft px-3 py-1.5 text-left hover:bg-apc-blue-pale'

/** Một ca đã qua: mở phiếu, hoặc mở đơn nếu bạn ấy không tới. */
export function DoneRow({ roundId, interview, next, onOpen }: { roundId: string; interview: InterviewItem; next: InterviewItem | undefined; onOpen: () => void }) {
  const { application, assessments, status } = interview
  const missed = status === 'NO_SHOW'
  const badge = missed ? { label: 'Không đến', badge: 'admin-badge-red' } : sheetCount(assessments)
  const note = missed ? (next ? `Đã hẹn lại ${formatDayMonth(next.startAt)}` : 'Chưa hẹn lại') : capitalize(departmentLabel(application.desiredDepartment))
  const content = (
    <>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <b>{application.applicantName}</b> <span className="text-muted">{note}</span>
      </span>
      <span className={`admin-badge ${badge.badge}`}>{badge.label}</span>
      <Icon name="chevron_right" className="text-[20px]" />
    </>
  )
  return (
    <li>
      {missed ? (
        <Link to={openPath(roundId, interview)} className={doneRowClass}>
          {content}
        </Link>
      ) : (
        <button type="button" className={doneRowClass} onClick={onOpen}>
          {content}
        </button>
      )}
    </li>
  )
}
