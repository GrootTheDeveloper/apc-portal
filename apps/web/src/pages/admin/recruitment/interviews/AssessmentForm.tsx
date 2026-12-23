import { type FormEvent, useId, useState } from 'react'

import { Button } from '../../../../components/Button'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api } from '../../../../lib/api'
import type { ApplicationDetail, InterviewRecommendation } from '../../../recruitment/types'
import { givenName } from '../board'
import { joinNames, RECOMMENDATIONS } from './interviewText'

type AssessmentFormProps = {
  app: ApplicationDetail
  interview: ApplicationDetail['interviews'][number]
  viewerId: string
  /** màn điện thoại: Lưu phiếu là việc chính của cả màn */
  primary?: boolean
  /** đã lưu, hoặc cần tải lại vì ca hay đơn vừa đổi */
  onSaved: () => void
}

/** Phiếu của người đang xem. Câu hỏi bỏ trống được, chỉ cần chọn một mức. */
export function AssessmentForm({ app, interview, viewerId, primary = false, onSaved }: AssessmentFormProps) {
  const id = useId()
  const toast = useToast()
  const errors = useFormErrors()
  const mine = interview.assessments.find(({ interviewerId }) => interviewerId === viewerId)
  const [initial] = useState(() => ({
    answers: Object.fromEntries(Object.entries(mine?.answers ?? {}).map(([key, value]) => [key, String(value)])) as Record<string, string>,
    recommendation: mine?.recommendation ?? (null as InterviewRecommendation | null),
    comment: mine?.comment ?? '',
  }))
  const [values, setValues] = useState(initial)
  const [pending, setPending] = useState(false)
  // Ghi chú chung bên cạnh tự lưu trong lúc đang gõ phiếu, nên phiếu phải tự báo là mình chưa lưu.
  useUnsaved(!pending && JSON.stringify(values) !== JSON.stringify(initial))

  const questions = app.recruitmentRound.interviewQuestions.filter((question) => !question.hidden || initial.answers[question.id])
  const others = interview.assessments.filter(({ interviewerId }) => interviewerId !== viewerId)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!values.recommendation) return errors.reject({ recommendation: [`Bạn chọn một mức để tụi mình biết bạn thấy ${givenName(app.applicantName)} thế nào nhé.`] })
    errors.reset()
    setPending(true)
    try {
      await api(`/admin/recruitment/${app.recruitmentRoundId}/interviews/${interview.id}/assessment`, { method: 'PUT', body: values })
      toast('Đã lưu phiếu của bạn')
      onSaved()
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <form {...errors.form} noValidate onSubmit={submit} className="grid gap-3">
      {errors.message && (
        <p role="alert" className="admin-note admin-note-red mb-0">
          {errors.message}{' '}
          {errors.stale && (
            <button type="button" className="min-h-11 underline" onClick={onSaved}>
              Tải lại
            </button>
          )}
        </p>
      )}
      {questions.map((question) => (
        <label key={question.id} className={`${labelClass} !text-ink`}>
          {question.label}
          <textarea
            rows={1}
            maxLength={2000}
            placeholder={primary ? 'Bạn có thể ghi ngắn gọn hoặc bỏ trống' : 'Ghi ngắn gọn'}
            className={`${inputClass} resize-y`}
            value={values.answers[question.id] ?? ''}
            onChange={(event) => setValues({ ...values, answers: { ...values.answers, [question.id]: event.target.value } })}
          />
        </label>
      ))}
      <fieldset aria-describedby={`${id}-error`}>
        <legend className={`mb-1.5 ${primary ? 'font-display text-[20px] font-bold leading-tight' : 'font-extrabold'}`}>Bạn thấy {givenName(app.applicantName)} thế nào?</legend>
        <div className="grid grid-cols-3 gap-2">
          {RECOMMENDATIONS.map(({ value, label, icon }) => (
            <label
              key={value}
              className="group grid min-h-16 cursor-pointer place-items-center content-center gap-0.5 rounded-[10px] bg-soft p-2 text-center font-extrabold hover:bg-apc-blue-pale has-[:checked]:bg-apc-blue has-[:checked]:text-paper has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue"
            >
              <input
                type="radio"
                name="recommendation"
                className="sr-only"
                aria-invalid={!!errors.fields.recommendation}
                checked={values.recommendation === value}
                onChange={() => setValues({ ...values, recommendation: value })}
              />
              <Icon name={icon} className="text-[24px] text-apc-blue group-has-[:checked]:text-paper" />
              {label}
            </label>
          ))}
        </div>
        <FieldError id={`${id}-error`} messages={errors.fields.recommendation} />
      </fieldset>
      <label className={`${labelClass} !text-ink`}>
        Một dòng nhận xét
        <textarea name="comment" rows={primary ? 3 : 1} maxLength={1000} className={`${inputClass} resize-y`} value={values.comment} onChange={(event) => setValues({ ...values, comment: event.target.value })} />
        <FieldError messages={errors.fields.comment} />
      </label>
      <div className={primary ? 'grid gap-3' : 'flex items-center gap-3'}>
        {!mine?.submittedAt && others.length > 0 && (
          <p className={`flex items-start gap-2 text-[14.5px] text-muted ${primary ? '' : 'order-1'}`}>
            <Icon name="visibility_off" className="text-[20px]" />
            Sau khi lưu phiếu của mình, bạn mới xem được phiếu của {joinNames(others.map(({ interviewer }) => interviewer.fullName))}.
          </p>
        )}
        <Button type="submit" variant={primary ? 'primary' : 'blue'} disabled={pending}>
          <Icon name="check" className="text-[20px]" />
          {pending ? 'Đang lưu…' : 'Lưu phiếu'}
        </Button>
      </div>
    </form>
  )
}
