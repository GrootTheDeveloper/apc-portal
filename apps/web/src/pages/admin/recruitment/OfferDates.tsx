import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import type { OfferDateValues } from './results'

/** Hai mốc nằm trong tin báo nhận, dùng chung cho cả đợt. */
export function OfferDates({ values, errors, onChange }: { values: OfferDateValues; errors: Record<string, string[]>; onChange: (values: OfferDateValues) => void }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <label className={labelClass}>
        Buổi đầu tiên
        <input
          type="datetime-local"
          name="firstMeetingAt"
          className={inputClass}
          value={values.firstMeetingAt}
          aria-invalid={!!errors.firstMeetingAt}
          onChange={(event) => onChange({ ...values, firstMeetingAt: event.target.value })}
        />
        <FieldError messages={errors.firstMeetingAt} />
      </label>
      <label className={labelClass}>
        Trả lời trước
        <input
          type="date"
          name="replyDueAt"
          className={inputClass}
          value={values.replyDueAt}
          aria-invalid={!!errors.replyDueAt}
          onChange={(event) => onChange({ ...values, replyDueAt: event.target.value })}
        />
        <FieldError messages={errors.replyDueAt} />
      </label>
    </div>
  )
}
