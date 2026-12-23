import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../../components/ActionMenu'
import { AdminModal, ModalTitle } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PageTitle } from '../../../../components/Seo'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useAutoSave } from '../../../../hooks/useAutoSave'
import { api, ApiError } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { safeHttpUrl } from '../../../../lib/content'
import { formatDateTime, formatDayMonth } from '../../../../lib/format'
import { zaloLink } from '../../../../lib/zalo'
import type { ApplicationDetail, ApplicationStatus } from '../../../recruitment/types'
import { cohortLabel, dayLabel, departmentLabel, fullTimeLabel, givenName, shortName } from '../board'
import { type DecidableApplication, DecisionDialog } from '../DecisionDialog'
import { AssessmentForm } from '../interviews/AssessmentForm'
import { InviteButton } from '../interviews/InviteButton'
import { RescheduleDialog } from '../interviews/RescheduleDialog'
import { recruitmentPath } from '../recruitmentPath'
import type { Decision } from '../results'
import { type MovableApplication, ScheduleDialog } from '../ScheduleDialog'
import { Answers } from './Answers'
import { getConvertActionState } from './applicationConvertState'
import { DuplicateNote } from './DuplicateNote'
import { InterviewPanel } from './InterviewPanel'

const STATUS: Record<ApplicationStatus, { label: string; badge: string }> = {
  NEW: { label: 'Đơn mới', badge: 'admin-badge-gold' },
  REVIEWING: { label: 'Đang xem', badge: 'admin-badge-gold' },
  INTERVIEW: { label: 'Phỏng vấn', badge: 'admin-badge-blue' },
  WAITLISTED: { label: 'Dự bị', badge: 'admin-badge-gold' },
  ACCEPTED: { label: 'Đã nhận', badge: 'admin-badge-ink' },
  REJECTED: { label: 'Không nhận', badge: 'admin-badge-red' },
  WITHDRAWN: { label: 'Đã rút', badge: '' },
}
const DECISION_LABELS = { ACCEPT: 'nhận', WAITLIST: 'dự bị', REJECT: 'không nhận' }

/** Một đơn, mở thành hộp thoại trên trang Tuyển. */
export function AdminApplicationDetailPage() {
  const { id = '', applicationId = '' } = useParams<{ id: string; applicationId: string }>()
  const path = `/admin/recruitment/${id}/applications/${applicationId}`
  const { data, loading, error, reload } = useApi<ApplicationDetail>(path)
  const [version, setVersion] = useState(0)
  return (
    <main>
      <AsyncState loading={loading} error={error} empty={!data} emptyText="Tụi mình không tìm thấy đơn này." onRetry={reload}>
        {data && (
          <ApplicationRecord key={`${data.id}:${version}`} app={data} path={path} onReload={reload} onNoteChanged={() => setVersion((current) => current + 1)} />
        )}
      </AsyncState>
    </main>
  )
}

type Dialog = { kind: 'schedule' } | { kind: 'decision'; decision: Decision } | { kind: 'withdraw' | 'history' | 'reschedule' | 'no-show' | 'assess' }

type ApplicationRecordProps = {
  app: ApplicationDetail
  path: string
  onReload: () => void
  /** người khác vừa sửa ghi chú: dựng lại hộp để ô ghi chú theo bản mới */
  onNoteChanged: () => void
}

function ApplicationRecord({ app, path, onReload, onNoteChanged }: ApplicationRecordProps) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [target, setTarget] = useState<DecidableApplication & MovableApplication>(() => ({ ...app, interview: app.interviews[0] ?? null }))

  // Mốc cập nhật mới nhất của đơn: mỗi lần ghi đều gửi kèm để không đè lên bản người khác vừa sửa.
  const stamp = useRef(app.updatedAt)
  /** ghi chú trên máy chủ mà bản đang gõ dựa vào */
  const base = useRef(app.internalNote)

  // Mở đơn mới là chuyển sang Đang xem. Nhãn trên hộp giữ "Đơn mới" tới lần mở sau.
  const opening = useRef<Promise<void> | null>(null)
  const isNew = app.status === 'NEW'
  useEffect(() => {
    if (!isNew || opening.current) return
    opening.current = api<{ updatedAt: string }>(`${path}/status`, { body: { status: 'REVIEWING', updatedAt: stamp.current } }).then(
      (saved) => {
        stamp.current = saved.updatedAt
      },
      // Có người mở trước một nhịp thì lấy bản mới; lỗi khác thì đơn vẫn là đơn mới, lần mở sau thử lại.
      (error: unknown) => {
        if (error instanceof ApiError && error.status === 409) onReload()
      },
    )
  })

  const [note, setNote] = useState(app.internalNote ?? '')
  const [theirs, setTheirs] = useState<ApplicationDetail | null>(null)
  const save = useAutoSave(note, async (value) => {
    await opening.current
    const internalNote = value.trim() || null
    const send = () => api<{ updatedAt: string }>(`${path}/review`, { method: 'PATCH', body: { internalNote, updatedAt: stamp.current } })
    let saved
    try {
      saved = await send()
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 409)) throw error
      const latest = await api<ApplicationDetail>(path)
      // Mốc cũ giữ nguyên tới khi người viết chọn bản nào, để không đường nào đè được lên bản kia.
      if (latest.internalNote !== base.current) {
        setTheirs(latest)
        throw error
      }
      stamp.current = latest.updatedAt
      // Chỉ bước của đơn vừa đổi, ghi chú còn nguyên nên lưu tiếp được.
      saved = await send()
    }
    stamp.current = saved.updatedAt
    base.current = internalNote
    setTheirs(null)
  })

  const takeTheirs = useRef(false)
  useEffect(() => {
    if (app.updatedAt < stamp.current) return
    // Ghi chú do chính mình vừa lưu thì không dựng lại, kẻo mất phiếu đang gõ dở bên cạnh.
    if (app.internalNote !== base.current) {
      if (save.dirty && !takeTheirs.current) return setTheirs(app)
      onNoteChanged()
    }
    stamp.current = app.updatedAt
    // oxlint-disable-next-line react/exhaustive-deps -- chỉ xét khi có bản mới từ máy chủ
  }, [app.updatedAt])

  /** Lưu nốt ghi chú rồi mới mở hộp, để hộp gửi đúng mốc mới nhất. Chưa lưu được thì lỗi hiện cạnh ghi chú. */
  async function open(next: Dialog) {
    try {
      await opening.current
      await save.flush()
    } catch {
      return
    }
    setTarget({ ...app, interview: app.interviews[0] ?? null, updatedAt: stamp.current })
    setDialog(next)
  }

  const roundId = app.recruitmentRoundId
  const close = () => setDialog(null)
  const moveProps = { applications: [target], onDone: onReload, onClose: close, onReload }
  const resultsTo = recruitmentPath(new URLSearchParams({ roundId }), 'results')

  const convert = getConvertActionState(user, app)
  const interviewing = app.status === 'INTERVIEW' && !app.decision
  const interview = app.interviews.find(({ status }) => status === 'SCHEDULED')
  const missed = !interview && interviewing ? app.interviews[0] : undefined
  const sheets = interview?.assessments ?? []
  /** chưa ai lưu phiếu thì lịch hẹn còn đổi được */
  const canReschedule = interviewing && !!interview && sheets.every(({ submittedAt }) => !submittedAt)
  const canNoShow = canReschedule && new Date(interview.startAt) <= new Date()
  const mustAssess = interviewing && sheets.some(({ interviewerId, submittedAt }) => interviewerId === user?.id && !submittedAt)
  // Màn hẹp: chưa ghi phiếu thì việc chính là ghi phiếu, phần chốt hiện ra sau khi ghi xong.
  const later = mustAssess ? 'max-lg:hidden' : ''
  const meetingUrl = interviewing && interview?.mode === 'ONLINE' ? safeHttpUrl(interview.onlineUrl) : undefined
  const canSchedule = !app.decision && (app.status === 'NEW' || app.status === 'REVIEWING' || (interviewing && !interview))
  const canDecide = isBoard && (app.status === 'INTERVIEW' || app.status === 'WAITLISTED')
  const canClose = isBoard && (canDecide || app.status === 'NEW' || app.status === 'REVIEWING')

  const contactButtons = <ContactButtons app={app} interview={interviewing ? interview : undefined} meetingUrl={meetingUrl} onSent={onReload} />

  return (
    <>
      <PageTitle title={app.applicantName} />
      <ModalTitle>{app.applicantName}</ModalTitle>
      <div className={`grid items-start gap-5 px-1 pb-4 ${sheets.length > 0 ? 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_270px]' : 'lg:grid-cols-[minmax(0,1fr)_280px]'}`}>
        <div className="min-w-0">
          <p className="mb-3.5 flex flex-wrap gap-1.5">
            <span className={`admin-badge ${STATUS[app.status].badge}`}>{STATUS[app.status].label}</span>
            {interviewing && interview && <span className="admin-badge admin-badge-gold">Hẹn {fullTimeLabel(interview.startAt)}</span>}
            {missed && <span className="admin-badge admin-badge-red">Không đến ngày {formatDayMonth(missed.startAt)}</span>}
            {app.decision && !app.resultNotifiedAt && <span className="admin-badge admin-badge-gold">Đã chốt {DECISION_LABELS[app.decision]}, chưa báo</span>}
            {app.status === 'ACCEPTED' && (
              <span className="admin-badge admin-badge-blue">{app.offerReply === 'DECLINE' ? 'Không tham gia' : app.offerReply || app.convertedUserId ? 'Đã đồng ý tham gia' : 'Chờ bạn ấy trả lời'}</span>
            )}
            {app.cohort && <span className="admin-badge !text-ink">{cohortLabel(app.cohort)}</span>}
            <span className="admin-badge !text-ink">{app.desiredDepartment ? departmentLabel(app.desiredDepartment) : 'Chưa chọn ban'}</span>
            <span className="admin-badge !text-ink">Nộp {dayLabel(app.submittedAt)}</span>
            {app.source !== 'WEB' && <span className="admin-badge !text-ink">{app.source === 'INVITE' ? 'Được mời' : 'Từ Microsoft Forms'}</span>}
          </p>
          {interviewing && interview && <div className="mb-4 grid gap-2 lg:hidden">{contactButtons}</div>}
          {isBoard && !app.convertedUserId && app.status !== 'WITHDRAWN' && <DuplicateNote app={app} />}
          <Answers application={app} />
        </div>

        {interview && user && sheets.length > 0 && <InterviewPanel app={app} interview={interview} viewerId={user.id} open={interviewing} onSaved={onReload} />}

        <aside className="min-w-0 rounded-xl bg-soft p-3.5">
          <Contact app={app} />
          <div className={`grid gap-2 ${interviewing && interview ? 'max-lg:hidden' : ''}`}>{contactButtons}</div>
          <label htmlFor="application-note" className="mt-4 block font-extrabold">
            Ghi chú chung
          </label>
          <p id="application-note-hint" className="mb-1.5 text-[14.5px] text-muted">
            Chỉ người xét đơn xem được
          </p>
          <textarea
            id="application-note"
            aria-describedby="application-note-hint"
            rows={4}
            maxLength={5000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className={`${inputClass} resize-y`}
          />
          {theirs ? (
            <div role="alert" className="admin-note admin-note-gold mt-2 grid gap-2">
              <p>{shortName(theirs.reviewedBy?.fullName ?? 'Một bạn khác')} vừa sửa ghi chú này:</p>
              <p className="whitespace-pre-line font-normal [overflow-wrap:anywhere]">{theirs.internalNote ?? '(đã xóa hết chữ)'}</p>
              <Button
                variant="blue"
                onClick={() => {
                  base.current = theirs.internalNote
                  stamp.current = theirs.updatedAt
                  void save.flush().catch(() => {})
                }}
              >
                Giữ bản của mình
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  if (theirs.updatedAt === app.updatedAt) return onNoteChanged()
                  takeTheirs.current = true
                  onReload()
                }}
              >
                Dùng bản mới
              </Button>
            </div>
          ) : save.error ? (
            <div role="alert" className="admin-note admin-note-red mt-2 grid gap-2">
              <p>{save.error.message}</p>
              <Button variant="outline" onClick={() => void save.flush().catch(() => {})}>
                Lưu lại
              </Button>
            </div>
          ) : (
            <p role="status" className="mt-2 flex items-start gap-1.5 text-[14.5px] text-muted">
              <Icon name={save.dirty ? 'edit_note' : 'cloud_done'} className="text-[19px] text-apc-blue" />
              {save.dirty
                ? 'Đang lưu…'
                : save.savedAt
                  ? 'Đã tự lưu, bạn sửa lần cuối'
                  : app.reviewedBy && app.internalNote
                    ? `Đã tự lưu, ${app.reviewedBy.id === user?.id ? 'bạn' : shortName(app.reviewedBy.fullName)} sửa lần cuối`
                    : 'Bạn cứ viết, tụi mình tự lưu'}
            </p>
          )}
        </aside>
      </div>

      <div className="admin-actions items-center">
        <div className="mr-auto flex items-center gap-2 max-sm:w-full">
          <Siblings currentId={app.id} roundId={roundId} beforeLeave={save.flush} />
          <ApplicationMenu app={app} onHistory={() => setDialog({ kind: 'history' })} onNoShow={canNoShow ? () => setDialog({ kind: 'no-show' }) : undefined} onWithdraw={canClose ? () => void open({ kind: 'withdraw' }) : undefined} />
        </div>
        {mustAssess && canNoShow && (
          <Button variant="text" className="max-sm:order-1 max-sm:!basis-full lg:hidden" onClick={() => setDialog({ kind: 'no-show' })}>
            <Icon name="person_off" className="text-[20px]" />
            Bạn ấy không tới
          </Button>
        )}
        {mustAssess && (
          <Button className="max-sm:!basis-full lg:hidden" onClick={() => setDialog({ kind: 'assess' })}>
            <Icon name="edit_note" className="text-[20px]" />
            Ghi phiếu
          </Button>
        )}
        {canReschedule && (
          <Button variant="outline" className={later} onClick={() => setDialog({ kind: 'reschedule' })}>
            <Icon name="edit_calendar" className="text-[20px]" />
            Đổi giờ hẹn
          </Button>
        )}
        {canClose && (
          <Button variant="danger" className={later} onClick={() => void open({ kind: 'decision', decision: 'REJECT' })}>
            Không nhận
          </Button>
        )}
        {canSchedule && (
          <Button variant={canDecide ? 'outline' : 'primary'} onClick={() => void open({ kind: 'schedule' })}>
            <Icon name="event" className="text-[20px]" />
            Hẹn phỏng vấn
          </Button>
        )}
        {canDecide && app.status === 'INTERVIEW' && (
          <Button variant="outline" className={later} onClick={() => void open({ kind: 'decision', decision: 'WAITLIST' })}>
            <Icon name="hourglass_top" className="text-[20px]" />
            Dự bị
          </Button>
        )}
        {canDecide && (
          <Button className={later} onClick={() => void open({ kind: 'decision', decision: 'ACCEPT' })}>
            <Icon name="check" className="text-[20px]" />
            Nhận
          </Button>
        )}
        {!isBoard && app.status === 'INTERVIEW' && !mustAssess && <p className="text-muted">Ban Chủ nhiệm sẽ chốt kết quả giúp bạn.</p>}
        {convert === 'BOARD_ONLY' && <p className="text-muted">Ban Chủ nhiệm sẽ tạo tài khoản cho bạn ấy.</p>}
        {convert === 'CAN_CONVERT' && (
          <Link to={resultsTo} className={buttonClass()}>
            <Icon name="campaign" className="text-[20px]" />
            Mở Báo kết quả
          </Link>
        )}
        {convert === 'ALREADY_CONVERTED' && (
          <Link to={`/admin/members/${app.convertedUserId}`} className={buttonClass('outline')}>
            Mở hồ sơ thành viên
          </Link>
        )}
      </div>

      {dialog?.kind === 'schedule' && <ScheduleDialog roundId={roundId} {...moveProps} />}
      {dialog?.kind === 'reschedule' && interview && <RescheduleDialog roundId={roundId} applicantName={app.applicantName} interview={interview} onClose={close} onDone={onReload} />}
      {dialog?.kind === 'assess' && interview && user && (
        <AdminModal small title="Phiếu của bạn" onClose={close}>
          <div className="px-1 pb-2">
            <h2 className="mb-3 max-w-[14ch] font-display text-[26px] font-bold leading-tight">Ghi chép trong lúc phỏng vấn</h2>
            <AssessmentForm
              primary
              app={app}
              interview={interview}
              viewerId={user.id}
              onSaved={() => {
                close()
                onReload()
              }}
            />
          </div>
        </AdminModal>
      )}
      <ConfirmDialog
        open={dialog?.kind === 'no-show'}
        danger
        title={`Ghi ${app.applicantName} không tới?`}
        description="Ca này sẽ đóng lại. Bạn ấy quay về nhóm Chưa có lịch để bạn hẹn một ca khác, và tụi mình không gửi email nào."
        confirmLabel="Bạn ấy không tới"
        reason="none"
        onConfirm={async () => {
          await api(`/admin/recruitment/${roundId}/interviews/${interview?.id}/no-show`, { body: { updatedAt: interview?.updatedAt } })
          onReload()
        }}
        onClose={close}
        onReload={onReload}
      />
      {dialog?.kind === 'decision' && <DecisionDialog {...moveProps} round={app.recruitmentRound} decision={dialog.decision} resultsTo={resultsTo} />}
      {dialog?.kind === 'history' && <HistoryModal app={app} onClose={close} />}
      <ConfirmDialog
        open={dialog?.kind === 'withdraw'}
        danger
        title={`Rút đơn của ${app.applicantName}?`}
        description="Bạn ấy sẽ nhận email báo đơn đã rút, và đơn dừng lại ở đây."
        cancelLabel="Giữ lại"
        confirmLabel="Rút đơn"
        onConfirm={async ({ reason }) => {
          await api(`${path}/status`, { body: { status: 'WITHDRAWN', reason, updatedAt: target.updatedAt } })
          onReload()
        }}
        onClose={close}
        onReload={onReload}
      />
    </>
  )
}

function ApplicationMenu({ app, onHistory, onNoShow, onWithdraw }: { app: ApplicationDetail; onHistory: () => void; onNoShow: (() => void) | undefined; onWithdraw: (() => void) | undefined }) {
  const items: ActionItem[] = [
    ...(app.statusHistories.length > 0 ? [{ label: 'Xem lịch sử đơn', icon: 'history', onClick: onHistory }] : []),
    ...(onNoShow ? [{ label: 'Bạn ấy không tới', icon: 'person_off', onClick: onNoShow }] : []),
    ...(onWithdraw ? [{ label: 'Rút đơn thay bạn ấy', icon: 'undo', danger: true, onClick: onWithdraw }] : []),
  ]
  if (items.length === 0) return null
  return <ActionMenu compact label={`Việc khác với đơn của ${app.applicantName}`} items={items} />
}

function Contact({ app }: { app: ApplicationDetail }) {
  return (
    <>
      <h2 className="mb-1.5 font-extrabold">Liên hệ</h2>
      <ul className="mb-2.5 text-[15px] leading-normal [overflow-wrap:anywhere]">
        <li>{app.applicantEmail}</li>
        <li>{[`MSSV ${app.studentId}`, cohortLabel(app.cohort)].filter(Boolean).join(', ')}</li>
        {(app.major || app.faculty) && <li>{app.major || app.faculty}</li>}
        {app.phoneNumber && <li>Zalo {app.phoneNumber.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')}</li>}
      </ul>
    </>
  )
}

type ContactButtonsProps = {
  app: ApplicationDetail
  /** ca đang hẹn: tin nhắn sẵn là lời mời kèm giờ */
  interview: ApplicationDetail['interviews'][number] | undefined
  meetingUrl: string | undefined
  onSent: () => void
}

function ContactButtons({ app, interview, meetingUrl, onSent }: ContactButtonsProps) {
  const [error, setError] = useState<string | null>(null)
  const greeting = `Chào ${givenName(app.applicantName)}, tụi mình là CLB APC đây. Tụi mình đã nhận được đơn của bạn và muốn hỏi thêm một chút, bạn rảnh lúc nào thì nhắn lại tụi mình nhé.`
  return (
    <>
      {meetingUrl && (
        <a href={meetingUrl} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
          <Icon name="videocam" className="text-[20px]" />
          Vào phòng họp
          <span className="sr-only"> (mở tab mới)</span>
        </a>
      )}
      {interview?.message && new Date(interview.endAt) > new Date() ? (
        <InviteButton roundId={app.recruitmentRoundId} interview={interview} applicant={app} onSent={onSent} onFail={setError} />
      ) : zaloLink(app.phoneNumber) ? (
        <ZaloButton phone={app.phoneNumber} text={greeting} />
      ) : (
        <a href={`mailto:${app.applicantEmail}`} className={buttonClass('blue')}>
          <Icon name="mail" className="text-[20px]" />
          Gửi email
        </a>
      )}
      {error && (
        <p role="alert" className="admin-note admin-note-red mb-0">
          {error}
        </p>
      )}
    </>
  )
}

/** Sang đơn trước, đơn sau trong cột vừa mở. Mở đơn bằng link thẳng thì không biết cột nào nên không hiện. */
function Siblings({ currentId, roundId, beforeLeave }: { currentId: string; roundId: string; beforeLeave: () => Promise<void> }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const { siblings, step: arrivedBy } = (state ?? {}) as { siblings?: unknown; step?: number }
  // Đơn mới hiện ra thì con trỏ ở lại nút vừa bấm; tới đơn đầu, đơn cuối thì nút đó tắt nên sang nút kia.
  const group = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!arrivedBy) return
    const buttons = [...(group.current?.querySelectorAll('button') ?? [])]
    if (arrivedBy > 0) buttons.reverse()
    buttons.find((button) => !button.disabled)?.focus()
    // oxlint-disable-next-line react/exhaustive-deps -- chỉ lúc vừa dựng
  }, [])
  if (!Array.isArray(siblings)) return null
  const index = siblings.indexOf(currentId)
  if (index < 0 || siblings.length < 2) return null

  const go = async (step: number) => {
    try {
      await beforeLeave()
    } catch {
      return
    }
    // Thay chỗ trong lịch sử, để đóng hộp là về đúng danh sách.
    navigate(`/admin/recruitment/${roundId}/applications/${siblings[index + step]}`, { replace: true, state: { siblings, step } })
  }
  const stepClass = 'grid h-11 w-11 place-items-center rounded-[9px] bg-soft hover:bg-apc-blue-pale disabled:pointer-events-none disabled:opacity-40'
  return (
    <div ref={group} role="group" aria-label="Các đơn cùng cột" className="flex items-center gap-2">
      <button type="button" aria-label="Đơn trước" disabled={index === 0} onClick={() => void go(-1)} className={stepClass}>
        <Icon name="chevron_left" />
      </button>
      <span className="font-extrabold">
        {index + 1}/{siblings.length}
      </span>
      <button type="button" aria-label="Đơn sau" disabled={index === siblings.length - 1} onClick={() => void go(1)} className={stepClass}>
        <Icon name="chevron_right" />
      </button>
    </div>
  )
}

function HistoryModal({ app, onClose }: { app: ApplicationDetail; onClose: () => void }) {
  return (
    <AdminModal narrow title={`Lịch sử đơn của ${app.applicantName}`} onClose={onClose}>
      <ol className="divide-y divide-[#d5dde8] px-1">
        {app.statusHistories.map((step) => (
          <li key={step.id} className="py-2.5">
            <p className="font-bold">
              {STATUS[step.fromStatus].label} sang {STATUS[step.toStatus].label}
            </p>
            {step.reason && <p className="[overflow-wrap:anywhere]">Lý do: {step.reason}</p>}
            <p className="text-[14.5px] text-muted">
              {step.changedBy?.fullName ?? 'Ứng viên'}, {formatDateTime(step.changedAt)}
            </p>
          </li>
        ))}
      </ol>
    </AdminModal>
  )
}
