import type { ReactNode } from 'react'

import { safeHttpUrl } from '../../../../lib/content'
import { OTHER_PREFIX, SCALE } from '../../../../lib/questions'
import type { ApplicationDetail, RecruitmentQuestion } from '../../../recruitment/types'

// Đọc mềm: câu hỏi là JSON theo từng đợt, đợt cũ có thể thiếu trường.
type Question = Omit<RecruitmentQuestion, 'type'> & { type: string; departmentId?: string | null }

/** Id lựa chọn đổi ra nhãn; ý tự gõ lưu dạng `other:<chữ>`. */
function choiceLabel(question: Question, value: unknown) {
  const text = String(value)
  return question.options?.find(({ id }) => id === text)?.label ?? (text.startsWith(OTHER_PREFIX) ? `Khác: ${text.slice(OTHER_PREFIX.length)}` : text)
}

function Answer({ question, value }: { question: Question; value: unknown }): ReactNode {
  const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
  if (empty) return <p className="italic text-muted">Bạn ấy để trống câu này</p>
  if (question.type === 'single_choice' || question.type === 'multiple_choice') {
    return (
      <ul className="flex flex-wrap gap-1.5">
        {(Array.isArray(value) ? value : [value]).map((item) => (
          <li key={String(item)} className="admin-badge admin-badge-blue !whitespace-normal !text-[14.5px]">
            {choiceLabel(question, item)}
          </li>
        ))}
      </ul>
    )
  }
  if (question.type === 'scale') {
    return (
      <>
        <p className="sr-only">
          {String(value)} trên {SCALE.length}
        </p>
        <ol aria-hidden className="flex gap-1.5">
          {SCALE.map((step) => (
            <li key={step} className={`grid h-10 w-10 place-items-center rounded-lg font-extrabold ${step === Number(value) ? 'bg-apc-blue text-paper' : 'bg-soft text-muted'}`}>
              {step}
            </li>
          ))}
        </ol>
      </>
    )
  }
  const link = question.type === 'link' ? safeHttpUrl(String(value)) : undefined
  if (link) {
    return (
      <a href={link} target="_blank" rel="noreferrer" className="tap font-bold text-apc-blue underline underline-offset-2 [overflow-wrap:anywhere]">
        {link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}
        <span className="sr-only"> (mở tab mới)</span>
      </a>
    )
  }
  return <p className="whitespace-pre-line [overflow-wrap:anywhere]">{String(value)}</p>
}

/** Câu trả lời của đơn. Câu đã ẩn hoặc hỏi riêng ban khác chỉ hiện khi bạn ấy có trả lời. */
export function Answers({ application }: { application: ApplicationDetail }) {
  const answers = application.answers ?? {}
  const questions = (application.recruitmentRound.questions as Question[]).filter(
    ({ id, hidden, departmentId }) => answers[id] !== undefined || (!hidden && (!departmentId || departmentId === application.desiredDepartmentId)),
  )
  const items: { question: Question; value: unknown }[] = [
    ...questions.map((question) => ({ question, value: answers[question.id] })),
    ...(application.skills ? [{ question: { id: 'skills', type: 'long_text', label: 'Kỹ năng' }, value: application.skills }] : []),
    ...(application.experience ? [{ question: { id: 'experience', type: 'long_text', label: 'Kinh nghiệm' }, value: application.experience }] : []),
  ]
  if (items.length === 0) return <p className="italic text-muted">Đợt này không hỏi thêm câu nào</p>
  return (
    <dl className="grid gap-3.5 leading-relaxed">
      {items.map(({ question, value }) => (
        <div key={question.id}>
          <dt className="mb-0.5 font-bold text-muted">{question.label}</dt>
          <dd className="m-0">
            <Answer question={question} value={value} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
