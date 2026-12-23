import { useState } from 'react'
import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { FilterSelect } from '../../../components/FilterSelect'
import { QuestionField } from '../../../components/QuestionField'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { visibleQuestions } from '../../../lib/questions'
import type { AboutData } from '../../about/types'
import { RecruitmentDetailContent } from '../../recruitment/detail/RecruitmentDetailContent'
import type { RecruitmentRound } from '../../recruitment/types'
import { fullDepartmentName } from './questions'

/** Xem như khách: trang của đợt và câu hỏi đang soạn, trước khi đưa lên web. */
export function AdminRecruitmentPreviewPage() {
  const { id } = useParams<{ id: string }>()
  const { data: round, loading, error, reload } = useApi<RecruitmentRound>(id ? `/admin/recruitment/${id}/preview` : null)
  const about = useApi<AboutData>('/public/about')
  return (
    <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
      {round && (
        <>
          <Seo title={`Xem trước: ${round.title}`} description={round.description.slice(0, 160)} path={`/admin/recruitment/${round.id}/preview`} robots="noindex, nofollow" />
          <p className="admin-note admin-note-gold">Đây là bản xem trước, khách chưa thấy những chỗ bạn chưa đưa lên web.</p>
          {/* Đợt nháp thì xem như đã mở, để thấy cả nút nộp đơn. */}
          <RecruitmentDetailContent round={round.status === 'DRAFT' ? { ...round, status: 'OPEN' } : round} about={about} />
          <Questions round={round} />
        </>
      )}
    </AsyncState>
  )
}

function Questions({ round }: { round: RecruitmentRound }) {
  const [departmentId, setDepartmentId] = useState('')
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const questions = visibleQuestions(round.questions, departmentId)
  return (
    <section className="mx-auto max-w-[640px] py-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[28px] font-extrabold leading-none">Câu hỏi trong đơn</h2>
        <FilterSelect label="Xem như bạn chọn ban" value={departmentId} onChange={setDepartmentId}>
          <option value="">Bạn chưa rõ ban</option>
          {round.departments.map((department) => (
            <option key={department.id} value={department.id}>
              Bạn chọn {fullDepartmentName(department.name)}
            </option>
          ))}
        </FilterSelect>
      </div>
      <div className="grid gap-6">
        {questions.length === 0 && <p className="text-muted">Đơn chưa có câu hỏi thêm.</p>}
        {questions.map((question) => (
          <QuestionField key={question.id} question={question} value={answers[question.id]} onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))} />
        ))}
      </div>
    </section>
  )
}
