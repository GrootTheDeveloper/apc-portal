import { PersonAvatar } from '../../../../components/PersonAvatar'
import type { InterviewQuestion } from '../../../../lib/questions'
import type { ApplicationDetail, InterviewItem } from '../../../recruitment/types'
import { shortName } from '../board'
import { RECOMMENDATIONS } from './interviewText'

type Sheet = InterviewItem['assessments'][number] & Partial<Pick<ApplicationDetail['interviews'][number]['assessments'][number], 'answers'>>

/** Phiếu của từng người phỏng vấn. Có `questions` thì xem được cả câu trả lời đã ghi. */
export function Sheets({ sheets, questions = [], className = '' }: { sheets: Sheet[]; questions?: InterviewQuestion[]; className?: string }) {
  return (
    <ul className={`grid gap-2.5 rounded-xl bg-soft p-2.5 ${className}`}>
      {sheets.map((sheet) => {
        const vote = RECOMMENDATIONS.find(({ value }) => value === sheet.recommendation)
        const answered = questions.filter(({ id }) => sheet.answers?.[id])
        return (
          <li key={sheet.interviewerId} className="min-w-0 rounded-[10px] bg-paper p-3">
            <div className="flex items-center gap-2">
              <PersonAvatar name={sheet.interviewer.fullName} src={sheet.interviewer.avatarUrl} size={32} />
              <p className="min-w-0 flex-1 font-extrabold [overflow-wrap:anywhere]">{shortName(sheet.interviewer.fullName)}</p>
              {vote ? <span className={`admin-badge ${vote.badge}`}>{vote.label}</span> : <span className="admin-badge">{sheet.submittedAt ? 'Đã ghi, còn kín' : 'Chưa ghi phiếu'}</span>}
            </div>
            {sheet.comment && <p className="mt-2 whitespace-pre-line [overflow-wrap:anywhere]">{sheet.comment}</p>}
            {answered.length > 0 && (
              <details className="mt-1">
                <summary className="min-h-11 cursor-pointer content-center font-extrabold text-apc-blue">Xem phần đã ghi</summary>
                <dl className="grid gap-2">
                  {answered.map((question) => (
                    <div key={question.id}>
                      <dt className="font-bold text-muted">{question.label}</dt>
                      <dd className="m-0 whitespace-pre-line [overflow-wrap:anywhere]">{String(sheet.answers![question.id])}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </li>
        )
      })}
    </ul>
  )
}
