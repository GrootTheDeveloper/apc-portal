import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatTime, formatWeekday } from '../../../lib/format'
import type { InterviewItem } from '../../recruitment/types'
import { RoundStrip } from './applications/RoundStrip'
import { columnOf, shortName } from './board'
import { DecisionDialog } from './DecisionDialog'
import { clashGroups, clashMove, clashTitle, dayNote, freeSlot, groupByDay, MINUTE, myShifts } from './interviews/interviewText'
import { MyShifts } from './interviews/MyShifts'
import { RescheduleDialog } from './interviews/RescheduleDialog'
import { DoneRow, UpcomingRow, WaitingColumn } from './interviews/rows'
import { SheetsDialog } from './interviews/SheetsDialog'
import { RecruitmentHead } from './RecruitmentHead'
import { recruitmentPath, type RecruitmentTabProps } from './recruitmentPath'
import { ScheduleDialog, type SchedulePreset } from './ScheduleDialog'

type Dialog =
  | { kind: 'schedule'; ids: string[]; pick?: boolean; preset?: SchedulePreset }
  | { kind: 'reschedule' | 'sheets'; interview: InterviewItem }
  | { kind: 'decide'; applicationId: string }

/** Giờ hiện tại, nhích mỗi nửa phút để "Còn 10 phút" và nhóm đã xong luôn đúng khi trang mở lâu. */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), MINUTE / 2)
    return () => clearInterval(timer)
  }, [])
  return now
}

const dayTitle = (items: InterviewItem[], done = false) => {
  const note = dayNote(items, done)
  return (
    <h2 className="mb-1.5 flex flex-wrap items-center gap-x-3 font-display text-[19px] font-bold leading-tight">
      {formatWeekday(items[0]!.startAt)}
      {note && (
        <span className="flex items-center gap-1.5 font-body text-[15px] font-normal text-muted">
          <Icon name={note.icon} className="text-[19px]" />
          {note.text}
        </span>
      )}
    </h2>
  )
}

/** Tab Phỏng vấn: ai chưa có lịch, ai gặp ai lúc nào, và phiếu của các ca đã xong. */
export function InterviewsTab({ round, list, reload }: RecruitmentTabProps) {
  const { user } = useAuth()
  const toast = useToast()
  const now = useNow()
  const [params] = useSearchParams()
  const isBoard = hasRole(user, 'BOARD')
  const schedule = useApi<{ items: InterviewItem[] }>(`/admin/recruitment/${round.id}/interviews`)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)

  const items = schedule.data?.items ?? []
  const upcoming = items.filter(({ status, endAt }) => status === 'SCHEDULED' && new Date(endAt) > now)
  const done = items.filter((item) => !upcoming.includes(item))
  const waiting = list.items.filter(({ status, decision, interview }) => !decision && ['NEW', 'REVIEWING', 'INTERVIEW'].includes(status) && interview?.status !== 'SCHEDULED')
  const shifts = myShifts(items, user?.id, now)
  const close = () => setDialog(null)

  function refresh() {
    setError(null)
    schedule.reload()
    reload()
  }

  async function move({ item, startAt }: { item: InterviewItem; startAt: string }) {
    if (moving) return
    setMoving(true)
    setError(null)
    try {
      await api(`/admin/recruitment/${round.id}/interviews/${item.id}`, { method: 'PATCH', body: { startAt, updatedAt: item.updatedAt } })
      toast(`Đã dời ${shortName(item.application.applicantName)} sang ${formatTime(startAt)}`)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa dời được giờ này. Bạn thử lại giúp nhé.')
    } finally {
      setMoving(false)
      schedule.reload()
    }
  }

  /** Chưa ghi lại được là đã nhắn thường vì giờ vừa đổi, nên lấy luôn lịch mới. */
  function failed(message: string) {
    setError(message)
    schedule.reload()
  }

  const rowProps = { roundId: round.id, onSent: refresh, onFail: failed, onReschedule: (interview: InterviewItem) => setDialog({ kind: 'reschedule', interview }) }

  return (
    <>
      <RecruitmentHead
        action={
          waiting.length > 0 && (
            // Điện thoại đã có nút đỏ Mở đơn ở ca của mình.
            <Button type="button" className={shifts.length > 0 ? 'max-md:!bg-apc-blue' : ''} onClick={() => setDialog({ kind: 'schedule', ids: waiting.map(({ id }) => id), pick: true })}>
              <Icon name="event" className="text-[20px]" />
              Hẹn phỏng vấn
            </Button>
          )
        }
      />
      <MyShifts roundId={round.id} days={shifts} viewerId={user?.id} now={now} />
      <RoundStrip round={round} accepted={list.items.filter((item) => columnOf(item) === 'accepted').length} wholeRound={list.wholeRound} canEdit={isBoard} />
      {error && (
        <p role="alert" className="admin-note admin-note-red">
          {error}
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[256px_minmax(0,1fr)]">
        {waiting.length + items.length > 0 && <WaitingColumn items={waiting} onSchedule={(id) => setDialog({ kind: 'schedule', ids: [id] })} />}
        <div className="min-w-0 max-lg:order-first">
          <AsyncState
            loading={schedule.loading}
            error={schedule.error}
            empty={items.length === 0}
            emptyText="Chưa có lịch phỏng vấn nào"
            emptyNote={waiting.length > 0 ? 'Bạn chọn một bạn ở nhóm Chưa có lịch để hẹn ca đầu tiên nhé.' : 'Khi có bạn nộp đơn, bạn hẹn phỏng vấn ở đây nhé.'}
            onRetry={schedule.reload}
          >
            <div className="grid gap-5">
              {groupByDay(upcoming).map((day) => {
                const free = waiting.length > 0 ? freeSlot(day, now) : null
                const showPlace = dayNote(day) === null
                return (
                  <section key={day[0]!.startAt.slice(0, 10) + day[0]!.id}>
                    {dayTitle(day)}
                    <div className="grid gap-2">
                      {clashGroups(day).map((group) => {
                        const row = (interview: InterviewItem) => <UpcomingRow key={interview.id} interview={interview} showPlace={showPlace} {...rowProps} />
                        if (!group[0]!.clash) return row(group[0]!)
                        const better = clashMove(group)
                        return (
                          <section key={group[0]!.id} aria-label={clashTitle(group)} className="rounded-xl bg-apc-red-pale p-2 shadow-[inset_0_0_0_2px_#C23B22]">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 pl-1.5">
                              <p className="flex items-center gap-2 font-extrabold text-apc-red-deep">
                                <Icon name="warning" className="text-[21px]" />
                                {clashTitle(group)}
                              </p>
                              {better && (
                                <Button type="button" variant="blue" disabled={moving} onClick={() => void move(better)}>
                                  Dời {shortName(better.item.application.applicantName)} sang {formatTime(better.startAt)}
                                </Button>
                              )}
                            </div>
                            <div className="grid gap-1.5">{group.map(row)}</div>
                          </section>
                        )
                      })}
                      {free && (
                        <button
                          type="button"
                          className="flex min-h-12 w-full items-center gap-4 rounded-[10px] border border-dashed border-[#6b7a90] px-3 text-left hover:bg-soft"
                          onClick={() =>
                            setDialog({
                              kind: 'schedule',
                              ids: waiting.map(({ id }) => id),
                              pick: true,
                              preset: {
                                startAt: free.startAt,
                                durationMinutes: (Date.parse(free.like.endAt) - Date.parse(free.like.startAt)) / MINUTE,
                                mode: free.like.mode,
                                location: free.like.location,
                                onlineUrl: free.like.onlineUrl,
                                interviewerIds: free.like.assessments.map(({ interviewerId }) => interviewerId),
                              },
                            })
                          }
                        >
                          <span className="font-display text-[19px] font-bold text-muted">{formatTime(free.startAt)}</span>
                          <span className="flex-1 text-muted">Còn trống</span>
                          <span className="flex items-center gap-1.5 font-extrabold text-apc-blue">
                            <Icon name="add" className="text-[20px]" />
                            Hẹn vào giờ này
                          </span>
                        </button>
                      )}
                    </div>
                  </section>
                )
              })}
              {groupByDay(done.toReversed()).map((day) => (
                <section key={day[0]!.id}>
                  {dayTitle(day, true)}
                  <ul className="grid gap-1.5">
                    {day.toReversed().map((interview) => (
                      <DoneRow
                        key={interview.id}
                        roundId={round.id}
                        interview={interview}
                        next={items.find(({ status, application, startAt }) => status === 'SCHEDULED' && application.id === interview.application.id && startAt > interview.startAt)}
                        onOpen={() => setDialog({ kind: 'sheets', interview })}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </AsyncState>
        </div>
      </div>

      {dialog?.kind === 'schedule' && (
        <ScheduleDialog roundId={round.id} applications={list.items.filter(({ id }) => dialog.ids.includes(id))} pick={dialog.pick ?? false} preset={dialog.preset} onDone={refresh} onClose={close} onReload={refresh} />
      )}
      {dialog?.kind === 'reschedule' && <RescheduleDialog roundId={round.id} applicantName={dialog.interview.application.applicantName} interview={dialog.interview} onClose={close} onDone={refresh} />}
      {dialog?.kind === 'sheets' && (
        <SheetsDialog
          roundId={round.id}
          interview={dialog.interview}
          viewerId={user?.id}
          decide={
            isBoard &&
            list.items.some(({ id }) => id === dialog.interview.application.id) && (
              <Button type="button" onClick={() => setDialog({ kind: 'decide', applicationId: dialog.interview.application.id })}>
                <Icon name="how_to_reg" className="text-[20px]" />
                Chốt kết quả
              </Button>
            )
          }
          onClose={close}
        />
      )}
      {dialog?.kind === 'decide' && (
        <DecisionDialog
          round={round}
          applications={list.items.filter(({ id }) => id === dialog.applicationId)}
          resultsTo={recruitmentPath(params, 'results')}
          onDone={refresh}
          onClose={close}
          onReload={refresh}
        />
      )}
    </>
  )
}
