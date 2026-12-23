import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { FilterSelect } from '../../../components/FilterSelect'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { fillTemplate } from '../../../lib/email'
import { formatTime, formatWeekday, fromVnDatetimeInput } from '../../../lib/format'
import type { ApplicationListItem, InterviewSheet } from '../../recruitment/types'
import type { MessageItem } from '../message-templates/types'
import { departmentLabel, givenName, shortName } from './board'
import { OfferDates } from './OfferDates'
import { type Decision, DECISION_BADGES, DECISION_LABELS, type DecisionRound, DECISIONS, defaultDepartment, offerDateBody, type OfferDateValues, offerDateValues } from './results'

/** Phần của đơn mà hộp chốt cần; `updatedAt` để máy chủ biết đơn vừa có người khác sửa. */
export type DecidableApplication = Pick<ApplicationListItem, 'id' | 'applicantName' | 'updatedAt' | 'status' | 'decision' | 'desiredDepartment' | 'decidedDepartment' | 'interview'>

type DecisionDialogProps = {
  round: DecisionRound
  applications: readonly DecidableApplication[]
  /** chọn sẵn kết quả này cho mọi bạn */
  decision?: Decision | undefined
  /** link sang tab Báo kết quả, hiện ở khung xong; không có thì chốt xong là đóng hộp */
  resultsTo?: string
  /** đã chốt xong */
  onDone: () => void
  onClose: () => void
  /** đơn vừa có người khác sửa: tải lại */
  onReload: () => void
}

type Choice = { decision: Decision; departmentId: string }

/** Chốt kết quả một hoặc nhiều bạn: tất cả hoặc không ai. Chưa báo cho bạn nào, việc đó ở tab Báo kết quả. */
export function DecisionDialog({ round, applications, decision: preset, resultsTo, onDone, onClose, onReload }: DecisionDialogProps) {
  // Chốt xong thì danh sách phía sau tải lại, hộp vẫn nói về đúng những bạn vừa chốt.
  const [people] = useState(applications)
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(
      people.map((app) => [app.id, { decision: preset ?? app.decision ?? (app.status === 'NEW' ? 'REJECT' : 'ACCEPT'), departmentId: defaultDepartment(app, round.departments) }]),
    ),
  )
  const [dates, setDates] = useState(() => offerDateValues(round))
  const [preview, setPreview] = useState(false)
  const [pending, setPending] = useState(false)
  const [waitlisted, setWaitlisted] = useState<string[] | null>(null)
  const errors = useFormErrors()

  const count = people.length
  const chosen = people.map((app) => ({ app, ...choices[app.id]! }))
  const missing = chosen.filter(({ decision, departmentId }) => decision === 'ACCEPT' && !departmentId)
  const hasAccepted = chosen.some(({ decision }) => decision === 'ACCEPT')
  const change = (id: string, next: Partial<Choice>) => {
    errors.reset()
    setChoices((current) => ({ ...current, [id]: { ...current[id]!, ...next } }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (missing.length > 0 || pending) return
    setPending(true)
    try {
      const saved = await api<{ waitlisted: string[] }>(`/admin/recruitment/${round.id}/decisions`, {
        body: {
          items: chosen.map(({ app, decision, departmentId }) => ({ applicationId: app.id, updatedAt: app.updatedAt, decision, departmentId: decision === 'REJECT' ? null : departmentId || null })),
          ...(hasAccepted ? offerDateBody(dates) : {}),
        },
      })
      onDone()
      if (resultsTo) setWaitlisted(saved.waitlisted)
      else onClose()
    } catch (error) {
      errors.fail(error, 'Tụi mình chưa chốt được. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  if (waitlisted) return <DecidedModal key="done" decisions={chosen.map(({ decision }) => decision)} waitlisted={waitlisted} resultsTo={resultsTo!} onClose={onClose} />

  return (
    <AdminModal key="form" narrow title={count === 1 ? `Chốt kết quả cho ${people[0]!.applicantName}` : `Chốt kết quả ${count} bạn`} onClose={onClose}>
      <form {...errors.form} onSubmit={(event) => void submit(event)} noValidate>
        <ul className="grid gap-2">
          {chosen.map(({ app, decision, departmentId }) => {
            const lacksDepartment = decision === 'ACCEPT' && !departmentId
            return (
              <li key={app.id} className={`flex gap-2.5 rounded-xl p-2.5 ${lacksDepartment ? 'bg-apc-red-pale' : 'bg-soft'}`}>
                <PersonAvatar name={app.applicantName} size={38} />
                <div className="min-w-0 flex-1">
                  <p className="leading-snug">
                    <b className="font-extrabold">{app.applicantName}</b> <span className="text-[15px] text-muted">{app.desiredDepartment ? departmentLabel(app.desiredDepartment) : 'Chưa chọn ban'}</span>
                  </p>
                  <Votes sheets={app.interview?.assessments ?? []} />
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <div role="group" aria-label={`Kết quả của ${app.applicantName}`} className="flex flex-wrap gap-1.5">
                      {DECISIONS.map((key) => (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={decision === key}
                          // Đơn chưa ai mở ra xem thì chỉ có thể không nhận.
                          disabled={app.status === 'NEW' && key !== 'REJECT'}
                          className={`${pillClass(decision === key)} disabled:opacity-50 ${decision === key ? '' : '!bg-paper hover:!bg-apc-blue-pale'}`}
                          onClick={() => change(app.id, { decision: key })}
                        >
                          {DECISION_LABELS[key]}
                        </button>
                      ))}
                    </div>
                    {decision === 'ACCEPT' && (
                      <FilterSelect
                        label={`Ban nhận ${app.applicantName}`}
                        value={departmentId}
                        invalid={lacksDepartment}
                        className={`!bg-paper ${lacksDepartment ? '!text-apc-red-deep shadow-[inset_0_0_0_2px_#C23B22]' : '!text-ink'}`}
                        onChange={(id) => change(app.id, { departmentId: id })}
                      >
                        <option value="">Chọn ban</option>
                        {round.departments.map((department) => (
                          <option key={department.id} value={department.id}>
                            {departmentLabel(department)}
                          </option>
                        ))}
                      </FilterSelect>
                    )}
                  </div>
                  {lacksDepartment && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-[15px] font-bold text-apc-red-deep">
                      <Icon name="error" className="text-[18px]" />
                      Chọn ban cho {givenName(app.applicantName)}
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {hasAccepted && (
          <div className="mt-3">
            <OfferDates values={dates} errors={errors.fields} onChange={setDates} />
          </div>
        )}

        <button type="button" aria-haspopup="dialog" className="mt-2 flex min-h-11 w-full items-center gap-2 text-left font-extrabold hover:text-apc-blue" onClick={() => setPreview(true)}>
          <Icon name="chat" className="text-[20px] text-apc-blue" />
          Lời sẽ nhắn dành cho cả ba loại kết quả
          <Icon name="expand_more" className="ml-auto text-[22px]" />
        </button>
        <p className="mb-3 text-[15px] text-muted">Chốt kết quả sẽ chưa gửi tin ngay. Bạn sang Báo kết quả để nhắn từng bạn, và khi chưa nhắn thì bạn vẫn đổi lại được.</p>

        {errors.message && (
          <div role="alert" className="admin-note admin-note-red flex flex-wrap items-center gap-2">
            <p className="flex-1">{errors.message}</p>
            {errors.stale && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onReload()
                  onClose()
                }}
              >
                Tải lại
              </Button>
            )}
          </div>
        )}

        <div className="admin-actions items-center">
          {missing.length > 0 && (
            <p className="mr-auto max-w-[270px] text-[15px] text-muted max-sm:w-full max-sm:max-w-none">
              Bạn chọn ban cho {missing.map(({ app }) => givenName(app.applicantName)).join(', ')} trước để nút Chốt sáng lên.
            </p>
          )}
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending || errors.stale || missing.length > 0}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang chốt…' : count === 1 ? 'Chốt kết quả' : `Chốt ${count} bạn`}
          </Button>
        </div>
      </form>
      {preview && <MessagesModal people={chosen.map(({ app, ...choice }) => ({ name: app.applicantName, ...choice }))} round={round} dates={dates} onClose={() => setPreview(false)} />}
    </AdminModal>
  )
}

const VOTES = {
  YES: { label: 'Nên nhận', badge: '!bg-apc-blue !text-paper' },
  UNSURE: { label: 'Phân vân', badge: 'admin-badge-gold' },
  NO: { label: 'Không nhận', badge: 'admin-badge-red' },
} as const

/** Phiếu của từng người phỏng vấn. */
function Votes({ sheets }: { sheets: readonly InterviewSheet[] }) {
  if (sheets.length === 0) return <p className="text-[15px] text-muted">Chưa có phiếu phỏng vấn</p>
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] text-muted">
      {sheets.map(({ interviewerId, interviewer, recommendation, submittedAt }) => (
        <span key={interviewerId} className="inline-flex items-center gap-1.5">
          {shortName(interviewer.fullName)}:
          <span className={`admin-badge ${recommendation ? VOTES[recommendation].badge : '!bg-paper'}`}>{recommendation ? VOTES[recommendation].label : submittedAt ? 'Phiếu còn kín' : 'Chưa ghi'}</span>
        </span>
      ))}
    </p>
  )
}

const TEMPLATES = { ACCEPT: 'APPLICATION_ACCEPTED', WAITLIST: 'APPLICATION_WAITLISTED', REJECT: 'APPLICATION_REJECTED' } as const

/** "thứ Hai 04/01", đứng giữa câu nên không viết hoa chữ đầu */
const weekday = (value: string) => formatWeekday(value).replace(/^./, (letter) => letter.toLowerCase())

/** Lời nhắn của ba loại kết quả, điền sẵn theo bạn đầu tiên của mỗi loại. */
function MessagesModal({ people, round, dates, onClose }: { people: (Choice & { name: string })[]; round: DecisionRound; dates: OfferDateValues; onClose: () => void }) {
  const { data, loading, error, reload } = useApi<{ items: MessageItem[] }>('/admin/message-templates')

  function textFor(decision: Decision) {
    const item = data?.items.find(({ key }) => key === TEMPLATES[decision])
    if (!item) return null
    const person = people.find((one) => one.decision === decision)
    const department = round.departments.find(({ id }) => id === person?.departmentId)
    const meeting = dates.firstMeetingAt && fromVnDatetimeInput(dates.firstMeetingAt)
    return fillTemplate(item.body, {
      ...item.samples,
      ...(person && { 'Tên': givenName(person.name) }),
      ...(department && { Ban: `Ban ${departmentLabel(department)}` }),
      ...(meeting && { 'Buổi đầu tiên': `${formatTime(meeting)} ${weekday(meeting)}` }),
      ...(dates.replyDueAt && { 'Hạn trả lời': weekday(fromVnDatetimeInput(`${dates.replyDueAt}T12:00`)) }),
    }).text
  }

  return (
    <AdminModal narrow title="Lời sẽ nhắn" onClose={onClose}>
      <p className="mb-3 text-muted">
        Bạn có thể sửa ở mục Email, Mẫu lời nhắn. Tên và ban sẽ tự động điền cho từng bạn, còn link xem lại đơn và mã đơn thì tụi mình thêm vào cuối tin Nhận và Dự bị.
      </p>
      <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
        <dl className="mb-3 grid gap-3">
          {DECISIONS.map((decision) => (
            <div key={decision}>
              <dt className="mb-1.5">
                <span className={`admin-badge ${DECISION_BADGES[decision]}`}>{DECISION_LABELS[decision]}</span>
              </dt>
              <dd className="whitespace-pre-line rounded-xl bg-soft px-3.5 py-2.5 [overflow-wrap:anywhere]">{textFor(decision)}</dd>
            </div>
          ))}
        </dl>
      </AsyncState>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </AdminModal>
  )
}

/** Khung xong: đã ghi kết quả, việc kế tiếp là sang nhắn từng bạn. */
function DecidedModal({ decisions, waitlisted, resultsTo, onClose }: { decisions: Decision[]; waitlisted: string[]; resultsTo: string; onClose: () => void }) {
  const summary = DECISIONS.map((key) => ({ key, count: decisions.filter((decision) => decision === key).length })).filter(({ count }) => count > 0)
  return (
    <AdminModal narrow title={`Đã ghi kết quả ${decisions.length} bạn`} onClose={onClose}>
      <div role="status" className="flex items-center gap-4 rounded-xl bg-apc-blue-pale px-4 py-2 max-sm:flex-col max-sm:text-center">
        <img src="/assets/mascot/lua_loa.webp" alt="" width={116} height={112} className="h-28 w-auto shrink-0" />
        <div>
          <p className="font-display text-[19px] font-bold leading-tight">{summary.map(({ key, count }) => `${DECISION_LABELS[key]} ${count} bạn`).join(', ')}</p>
          <p>
            Bạn sang Báo kết quả để nhắn Zalo cho từng bạn.
            {decisions.includes('ACCEPT') && ' Nếu bạn nào đồng ý, bạn tạo tài khoản cho bạn ấy ngay ở đó.'}
          </p>
        </div>
      </div>
      {waitlisted.length > 0 && (
        <p className="mb-3 mt-3.5 flex items-start gap-2 font-bold">
          <Icon name="hourglass_top" className="text-[20px] text-[#6b4700]" />
          {waitlisted.length > 1 ? `${waitlisted.slice(0, -1).join(', ')} và ${waitlisted.at(-1)}` : waitlisted[0]} đang ở danh sách dự bị.
        </p>
      )}
      <div className="admin-actions mt-3">
        <ModalCloseButton>Tiếp tục xét đơn</ModalCloseButton>
        <Link to={resultsTo} className={buttonClass()}>
          <Icon name="campaign" className="text-[20px]" />
          Sang Báo kết quả
        </Link>
      </div>
    </AdminModal>
  )
}
