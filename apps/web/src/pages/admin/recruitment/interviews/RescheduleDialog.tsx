import { type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { api } from '../../../../lib/api'
import { fromVnDatetimeInput, toVnDatetimeInput } from '../../../../lib/format'
import type { InterviewItem } from '../../../recruitment/types'
import { fullTimeLabel, givenName } from '../board'
import { placeLabel } from './interviewText'
import { OverlapNote } from './OverlapNote'
import { useOverlap } from './useOverlap'

type RescheduleDialogProps = {
  roundId: string
  applicantName: string
  interview: Pick<InterviewItem, 'id' | 'startAt' | 'mode' | 'location' | 'onlineUrl' | 'invitedAt' | 'rescheduleRequest' | 'updatedAt'>
  onClose: () => void
  /** đã đổi xong, hoặc cần tải lại vì có người vừa sửa */
  onDone: () => void
}

/** Đổi giờ hẹn của một bạn. */
export function RescheduleDialog({ roundId, applicantName, interview, onClose, onDone }: RescheduleDialogProps) {
  const toast = useToast()
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  const [date, setDate] = useState(toVnDatetimeInput(interview.startAt).slice(0, 10))
  const [time, setTime] = useState(toVnDatetimeInput(interview.startAt).slice(11))
  const [reason, setReason] = useState('')
  const overlap = useOverlap(`${date} ${time}`)
  const name = givenName(applicantName)

  function finish() {
    onClose()
    onDone()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!date || !time) return errors.reject({ startAt: ['Bạn chọn đủ ngày và giờ mới nhé.'] })
    errors.reset()
    setPending(true)
    try {
      await api(`/admin/recruitment/${roundId}/interviews/${interview.id}`, {
        method: 'PATCH',
        body: { startAt: fromVnDatetimeInput(`${date}T${time}`), reason, updatedAt: interview.updatedAt, allowOverlap: overlap.messages !== null },
      })
      toast(`Đã đổi giờ, bạn nhắn lại cho ${name} giúp tụi mình nhé`)
      finish()
    } catch (caught) {
      if (!overlap.catch(caught)) errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <AdminModal small title={`Đổi giờ cho ${applicantName}`} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-3.5 px-1 pb-4 sm:px-2">
          <p>
            Lịch hẹn hiện tại: <b>{fullTimeLabel(interview.startAt)}</b>, {placeLabel(interview)}.
            {interview.invitedAt && ' Vì bạn ấy đã nhận tin hẹn này, nên sau khi đổi bạn nhớ nhắn lại cho bạn ấy.'}
          </p>
          {interview.rescheduleRequest && (
            <p className="font-bold text-[#6b4700]">
              {name} nhắn: {interview.rescheduleRequest}
            </p>
          )}
          {errors.message && (
            <div role="alert" className="admin-note admin-note-red mb-0 flex flex-wrap items-center gap-2">
              {errors.message}
              {errors.stale && (
                <Button type="button" variant="outline" onClick={finish}>
                  Tải lại
                </Button>
              )}
            </div>
          )}
          <div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className={labelClass}>
                Ngày
                <input type="date" name="startAt" className={inputClass} value={date} aria-invalid={!!errors.fields.startAt} aria-describedby="reschedule-error" onChange={(event) => setDate(event.target.value)} />
              </label>
              <label className={labelClass}>
                Giờ mới
                <input type="time" name="startAt" className={inputClass} value={time} aria-invalid={!!errors.fields.startAt} aria-describedby="reschedule-error" onChange={(event) => setTime(event.target.value)} />
              </label>
            </div>
            <FieldError id="reschedule-error" messages={errors.fields.startAt} />
          </div>
          <label className={labelClass}>
            <span>
              Lý do đổi giờ <span className="text-[14.5px] font-normal text-muted">(nếu có)</span>
            </span>
            <input name="reason" className={inputClass} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
            <FieldError messages={errors.fields.reason} />
          </label>
          <OverlapNote messages={overlap.messages} />
          <p className="flex items-center gap-3 rounded-xl bg-apc-gold-pale px-3.5 py-3 font-bold">
            <Icon name="info" className="text-[22px] text-[#8A5B00]" />
            Sau khi lưu, dòng của {name} sẽ báo Cần nhắn lại và có nút Nhắn Zalo.
          </p>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending || errors.stale}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : overlap.messages ? 'Vẫn lưu giờ này' : 'Lưu giờ mới'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
