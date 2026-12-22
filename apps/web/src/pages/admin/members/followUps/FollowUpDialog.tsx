import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api } from '../../../../lib/api'
import { formatDayMonth } from '../../../../lib/format'
import { copyText, zaloLink } from '../../../../lib/zalo'
import { vnDate } from '../../accounts/accountTypes'
import { absentDays, careText, type OpenFollowUp, OUTCOMES, type Outcome, whyText } from './followUpText'
import { markMessaged } from './markMessaged'

const DAY = 86_400_000
const inDays = (days: number) => vnDate(new Date(Date.now() + days * DAY))

type Props = { item: OpenFollowUp; canRecord: boolean; onClose: () => void; /** có gì vừa được ghi: tải lại danh sách */ onChanged: () => void }

/** Hỏi thăm một bạn: tin soạn sẵn, phản hồi, hẹn xem lại. Trưởng ban nhắn được, còn ghi kết quả là việc của Ban Chủ nhiệm. */
export function FollowUpDialog({ item, canRecord, onClose, onChanged }: Props) {
  const toast = useToast()
  const errors = useFormErrors()
  const [quick] = useState(() => [inDays(7), inDays(14)])
  const [initial] = useState(() => ({ outcome: item.outcome, note: item.outcomeNote ?? '', reviewOn: item.reviewAt ? vnDate(item.reviewAt) : quick[1]! }))
  const [version, setVersion] = useState(item.updatedAt)
  const [outcome, setOutcome] = useState<Outcome | null>(initial.outcome)
  const [note, setNote] = useState(initial.note)
  const [reviewOn, setReviewOn] = useState(initial.reviewOn)
  const [picking, setPicking] = useState(!quick.includes(initial.reviewOn))
  const [pending, setPending] = useState(false)
  useUnsaved((outcome !== initial.outcome || note !== initial.note || reviewOn !== initial.reviewOn) && !pending)

  const text = careText(item)
  const pausing = outcome === 'WANTS_PAUSE'

  /** Tin mở ở Zalo ngay, việc ghi "đã nhắn" chạy theo sau. */
  async function messaged() {
    if (!canRecord || pending) return
    setPending(true)
    const updatedAt = await markMessaged(item.id, version, toast)
    if (updatedAt) setVersion(updatedAt)
    setPending(false)
    onChanged()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!outcome) return errors.reject({ outcome: ['Bạn chọn phản hồi của bạn ấy giúp nhé.'] })
    if (picking && !reviewOn) return errors.reject({ reviewOn: ['Bạn chọn ngày xem lại giúp nhé.'] })
    setPending(true)
    try {
      await api(`/admin/follow-ups/${item.id}`, { method: 'PATCH', body: { updatedAt: version, outcome, note, reviewOn: reviewOn || null } })
      toast(pausing ? `Đã lưu và chuyển ${item.fullName} sang tạm nghỉ` : reviewOn ? `Đã lưu, tụi mình nhắc lại ngày ${formatDayMonth(reviewOn)}` : 'Đã lưu kết quả và khép lượt hỏi thăm này')
      onChanged()
      onClose()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  const review = (value: string) => {
    setPicking(false)
    setReviewOn(value)
    errors.edited('reviewOn')
  }

  return (
    <AdminModal small title={`Hỏi thăm ${item.fullName}`} onClose={onClose}>
      <form {...errors.form} onSubmit={handleSubmit} noValidate className="follow-up-box">
        <div className="grid gap-3.5 px-2.5 pb-4">
          <div className="flex items-center gap-3">
            <PersonAvatar name={item.fullName} src={item.avatarUrl} size={52} />
            <div className="min-w-0 leading-tight">
              <Link className="font-display text-[19px] font-bold hover:text-apc-blue hover:underline" to={`/admin/members/${item.id}`}>
                {item.fullName}
              </Link>
              <p className="text-muted">{absentDays(item.recent) ?? [whyText(item), item.reason].filter(Boolean).join(': ')}</p>
            </div>
          </div>
          {item.doNotContact ? (
            <p className="admin-note !mb-0">Bạn ấy đã nhờ CLB đừng liên hệ. Bạn gặp trực tiếp ở buổi sinh hoạt rồi hỏi thăm nhé.</p>
          ) : (
            <div className="rounded-[10px] bg-apc-blue-pale px-3.5 py-3">
              <p>{text}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {zaloLink(item.phoneNumber) ? (
                  <ZaloButton phone={item.phoneNumber} text={text} onSent={() => void messaged()} />
                ) : (
                  <>
                    <Button type="button" variant="blue" onClick={async () => toast((await copyText(text)) ? 'Đã chép tin' : 'Trình duyệt chưa cho chép, bạn bôi đen rồi chép tay giúp nhé.')}>
                      <Icon name="content_copy" className="text-[20px]" />
                      Chép tin
                    </Button>
                    <span className="text-[15px]">Bạn ấy chưa có số Zalo.</span>
                  </>
                )}
              </div>
            </div>
          )}
          {canRecord ? (
            <>
              {errors.message && (
                <div role="alert" className="admin-note admin-note-red !mb-0 flex flex-wrap items-center justify-between gap-2">
                  {errors.message}
                  {errors.stale && (
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => {
                        onChanged()
                        onClose()
                      }}
                    >
                      Tải lại
                    </Button>
                  )}
                </div>
              )}
              <div role="group" aria-label="Phản hồi của bạn ấy" className={labelClass}>
                Phản hồi của bạn ấy
                <div className="flex flex-wrap gap-1.5">
                  {OUTCOMES.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      className={pillClass(outcome === value)}
                      aria-pressed={outcome === value}
                      aria-invalid={!!errors.fields.outcome}
                      onClick={() => {
                        setOutcome(value)
                        errors.edited('outcome')
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <FieldError messages={errors.fields.outcome} />
              </div>
              <label>
                <span className="sr-only">Ghi chú thêm</span>
                <input name="note" className={inputClass} placeholder="Ghi chú thêm" maxLength={500} autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} aria-invalid={!!errors.fields.note} />
                <FieldError messages={errors.fields.note} />
              </label>
              <div role="group" aria-label="Hẹn xem lại" className={labelClass}>
                Hẹn xem lại
                <div className="flex flex-wrap gap-1.5">
                  {quick.map((day) => (
                    <button key={day} type="button" className={pillClass(!picking && reviewOn === day)} aria-pressed={!picking && reviewOn === day} onClick={() => review(day)}>
                      {formatDayMonth(day)}
                    </button>
                  ))}
                  <button type="button" className={pillClass(picking)} aria-pressed={picking} onClick={() => setPicking(true)}>
                    Chọn ngày
                  </button>
                  <button type="button" className={pillClass(!picking && !reviewOn)} aria-pressed={!picking && !reviewOn} onClick={() => review('')}>
                    Không cần
                  </button>
                </div>
                {picking && <input type="date" name="reviewOn" aria-label="Ngày xem lại" className={inputClass} min={inDays(1)} value={reviewOn} onChange={(event) => setReviewOn(event.target.value)} aria-invalid={!!errors.fields.reviewOn} />}
                <FieldError messages={errors.fields.reviewOn} />
              </div>
            </>
          ) : (
            <p className="text-muted">Khi bạn ấy trả lời, bạn báo Ban Chủ nhiệm ghi lại kết quả giúp nhé.</p>
          )}
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          {canRecord && (
            <Button type="submit" disabled={pending}>
              <Icon name={pausing ? 'pause_circle' : 'check'} className="text-[20px]" />
              {pausing ? 'Lưu và chuyển tạm nghỉ' : 'Lưu kết quả'}
            </Button>
          )}
        </div>
      </form>
    </AdminModal>
  )
}
