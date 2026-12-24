import { type FormEvent, useRef, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { FilterSelect } from '../../../components/FilterSelect'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api, ApiError } from '../../../lib/api'
import { formatDayMonth } from '../../../lib/format'
import { zaloLink } from '../../../lib/zalo'
import type { ApplicationListItem } from '../../recruitment/types'
import { departmentLabel, givenName } from './board'
import { OfferDates } from './OfferDates'
import { applicationPath, markNotified } from './resultActions'
import { canOffer, type Decision, DECISION_LABELS, type DecisionRound, DECISIONS, defaultDepartment, offerDateBody, offerDateValues, resultLabel } from './results'

/** Tin soạn sẵn kèm nút nhắn; bạn chưa có số Zalo thì gửi bằng email của người bấm. */
function MessageBox({ label, text, app, onSent }: { label: string; text: string; app: ApplicationListItem; onSent?: () => void }) {
  return (
    <div className="rounded-xl bg-apc-blue-pale p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <b>{label}</b>
        {zaloLink(app.phoneNumber) ? (
          <ZaloButton phone={app.phoneNumber} text={text} {...(onSent && { onSent })} />
        ) : (
          <a href={`mailto:${app.applicantEmail}?subject=${encodeURIComponent('Tin từ CLB APC')}&body=${encodeURIComponent(text)}`} className={buttonClass('blue')} onClick={onSent}>
            <Icon name="mail" className="text-[20px]" />
            Gửi email
          </a>
        )}
      </div>
      <p className="whitespace-pre-line rounded-[10px] bg-paper px-3.5 py-2.5 [overflow-wrap:anywhere]">{text}</p>
    </div>
  )
}

type MessageDialogProps = {
  roundId: string
  app: ApplicationListItem
  kind: 'result' | 'reminder'
  /** vừa đánh dấu đã báo, hoặc đơn đã đổi: tải lại danh sách */
  onReload: () => void
  onClose: () => void
}

/** Nhắn báo kết quả hoặc nhắc trả lời. Báo lần đầu thì bấm nhắn là dòng chuyển sang đã báo. */
export function MessageDialog({ roundId, app, kind, onReload, onClose }: MessageDialogProps) {
  const { data, loading, error, reload } = useApi<{ text: string }>(`${applicationPath(roundId, app.id)}/message?kind=${kind}`)
  const first = kind === 'result' && !app.resultNotifiedAt
  const sent = useRef(false)
  const [state, setState] = useState<'saved' | ApiError | null>(null)

  async function send() {
    if (!first || sent.current) return
    sent.current = true
    setState(null)
    try {
      await markNotified(roundId, app)
      setState('saved')
      onReload()
    } catch (caught) {
      sent.current = false
      setState(caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa ghi lại được là bạn đã nhắn. Bạn thử ghi lại lần nữa giúp nhé.'))
    }
  }

  return (
    <AdminModal small title={`Nhắn ${zaloLink(app.phoneNumber) ? 'Zalo ' : ''}cho ${app.applicantName}`} onClose={onClose}>
      <p className="mb-3">
        {zaloLink(app.phoneNumber) ? 'Khi bạn bấm Nhắn Zalo, web sẽ chép sẵn tin nhắn rồi mở khung chat.' : 'Bạn ấy chưa có số Zalo đúng dạng, nên bạn gửi tin này qua email nhé.'}
        {first && ' Sau khi bạn nhắn xong, dòng này sẽ tự cập nhật thành Đã nhắn. Nếu đã kết nối hộp thư, bạn ấy cũng nhận email báo kết quả.'}
      </p>
      <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
        {data && <MessageBox label={kind === 'reminder' ? 'Tin nhắc trả lời' : `Tin báo ${app.decision ? DECISION_LABELS[app.decision] : ''}`} text={data.text} app={app} onSent={() => void send()} />}
      </AsyncState>
      {state === 'saved' && (
        <p role="status" className="admin-note mt-3">
          Tụi mình đã ghi lại là bạn báo rồi, nên kết quả của {givenName(app.applicantName)} được khóa từ bây giờ.
        </p>
      )}
      {state instanceof ApiError && (
        <div role="alert" className="admin-note admin-note-red mt-3 flex flex-wrap items-center gap-2">
          <p className="flex-1">{state.message}</p>
          <Button
            variant="outline"
            onClick={() => {
              if (state.status !== 409) return void send()
              onReload()
              onClose()
            }}
          >
            {state.status === 409 ? 'Tải lại' : 'Ghi lại lần nữa'}
          </Button>
        </div>
      )}
      <div className="admin-actions mt-3">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
    </AdminModal>
  )
}

/** Tin đính chính: đóng khi chưa nhắn thì hỏi lại, vì danh sách đã ghi là đã báo mà bạn ấy chưa biết. */
function CorrectionMessage({ text, app }: { text: string; app: ApplicationListItem }) {
  const [sent, setSent] = useState(false)
  useUnsaved(!sent, undefined, {
    title: `Bạn chưa nhắn cho ${givenName(app.applicantName)}`,
    text: 'Bạn ấy chưa biết kết quả đã đổi. Nếu để sau, bạn bấm nút ba chấm ở dòng này rồi chọn Nhắn lại kết quả nhé.',
    leave: 'Để sau',
    stay: 'Nhắn luôn',
  })
  return <MessageBox label="Tin đính chính" text={text} app={app} onSent={() => setSent(true)} />
}

const MOVED: Record<Decision, string> = { ACCEPT: 'được nhận', WAITLIST: 'chuyển sang danh sách dự bị', REJECT: 'chuyển sang nhóm không nhận' }

/** Sửa kết quả báo nhầm: chọn kết quả đúng, ghi lý do; lưu xong mới có tin đính chính. */
export function CorrectResultDialog({ round, app: current, onReload, onClose }: { round: DecisionRound; app: ApplicationListItem; onReload: () => void; onClose: () => void }) {
  // Lưu xong thì danh sách phía sau tải lại, hộp vẫn nói về kết quả đã báo nhầm.
  const [app] = useState(current)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [departmentId, setDepartmentId] = useState(() => defaultDepartment(app, round.departments))
  const [dates, setDates] = useState(() => offerDateValues(round))
  const [askDates] = useState(() => !canOffer(round))
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const errors = useFormErrors()
  const name = givenName(app.applicantName)
  const ready = decision !== null && reason.trim() !== '' && (decision !== 'ACCEPT' || departmentId !== '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || pending) return
    setPending(true)
    try {
      const accepted = decision === 'ACCEPT'
      const saved = await api<{ text: string }>(`${applicationPath(round.id, app.id)}/correct-result`, {
        body: { decision, reason, updatedAt: app.updatedAt, ...(accepted ? { departmentId, ...(askDates ? offerDateBody(dates) : {}) } : {}) },
      })
      setText(saved.text)
      onReload()
    } catch (error) {
      errors.fail(error, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  if (text !== null && decision) {
    return (
      <AdminModal key="saved" small title="Đã lưu kết quả mới" onClose={onClose}>
        <p role="status" className="mb-3">
          {name} hiện đã {MOVED[decision]}. Bạn nhắn tin đính chính để bạn ấy biết nhé.
        </p>
        <CorrectionMessage text={text} app={app} />
        <div className="admin-actions mt-3">
          <ModalCloseButton>Đóng</ModalCloseButton>
        </div>
      </AdminModal>
    )
  }

  return (
    <AdminModal key="form" small title="Sửa kết quả đã báo" onClose={onClose}>
      <form {...errors.form} onSubmit={(event) => void submit(event)} noValidate className="grid gap-3">
        <p>
          {app.applicantName}, đã nhắn <b>{resultLabel(app)}</b> ngày {formatDayMonth(app.resultNotifiedAt!)}.
        </p>
        <fieldset>
          <legend className="mb-1.5 font-extrabold">Kết quả đúng</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {DECISIONS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={decision === key}
                // Báo nhầm ban thì vẫn chọn lại Nhận để đổi ban; hai kết quả kia giống cũ thì không có gì để sửa.
                disabled={key === app.decision && key !== 'ACCEPT'}
                className={`${pillClass(decision === key)} disabled:opacity-50`}
                onClick={() => {
                  setDecision(key)
                  errors.edited('decision', 'departmentId')
                }}
              >
                {DECISION_LABELS[key]}
              </button>
            ))}
            {decision === 'ACCEPT' && (
              <FilterSelect
                label="Ban nhận bạn ấy"
                value={departmentId}
                invalid={!!errors.fields.departmentId}
                onChange={(id) => {
                  setDepartmentId(id)
                  errors.edited('decision', 'departmentId')
                }}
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
          <FieldError messages={errors.fields.decision ?? errors.fields.departmentId} />
        </fieldset>
        {decision === 'ACCEPT' && askDates && <OfferDates values={dates} errors={errors.fields} onChange={setDates} />}
        <div>
          <label htmlFor="correct-reason" className="font-extrabold">
            Lý do sửa
          </label>
          <p id="correct-reason-hint" className="mb-1.5 text-[15px] text-muted">
            Cần điền
          </p>
          <input
            id="correct-reason"
            name="reason"
            className={inputClass}
            maxLength={500}
            value={reason}
            aria-describedby="correct-reason-hint"
            aria-invalid={!!errors.fields.reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <FieldError messages={errors.fields.reason} />
        </div>
        <p className="text-[15px] text-muted">
          {app.offerReply && `Câu trả lời của ${name} cũng được gỡ, vì đó là trả lời cho kết quả cũ. `}
          Sau khi bạn lưu, tin đính chính sẽ hiện ra để bạn nhắn lại. Thao tác này cũng được ghi vào Nhật ký gồm ai sửa, lúc nào và vì sao.
        </p>
        {errors.message && (
          <div role="alert" className="admin-note admin-note-red !mb-0 flex flex-wrap items-center gap-2">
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
          {!ready && <p className="mr-auto max-w-[220px] text-[15px] text-muted max-sm:w-full max-sm:max-w-none">Bạn chọn kết quả đúng và ghi lý do để lưu nhé.</p>}
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" variant="blue" disabled={!ready || pending || errors.stale}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
