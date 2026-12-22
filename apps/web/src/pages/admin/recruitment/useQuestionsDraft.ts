import { useRef, useState } from 'react'

import { useAutoSave } from '../../../hooks/useAutoSave'
import { api } from '../../../lib/api'
import type { InterviewQuestion, Question } from '../../../lib/questions'
import type { AdminRecruitmentRound } from '../../recruitment/types'
import { questionsPayload } from './questions'

/** Câu hỏi đang soạn của một đợt, sửa tới đâu tự lưu tới đó. Đơn trên web chỉ đổi khi đưa lên. */
export function useQuestionsDraft(round: AdminRecruitmentRound) {
  const [questions, setQuestions] = useState<Question[]>(round.questionsDraft ?? round.questions)
  const [interview, setInterview] = useState<InterviewQuestion[]>(() => round.interviewQuestions.filter((question) => !question.hidden))
  const updatedAt = useRef(round.updatedAt)
  const save = useAutoSave({ questions: questionsPayload(questions), interviewQuestions: interview }, async (body) => {
    const saved = await api<{ updatedAt: string }>(`/admin/recruitment/${round.id}/questions-draft`, { method: 'PATCH', body: { ...body, updatedAt: updatedAt.current } })
    updatedAt.current = saved.updatedAt
  })
  /** Đưa bản đã lưu lên đơn cho mọi người thấy. */
  async function publish() {
    const saved = await api<{ updatedAt: string }>(`/admin/recruitment/${round.id}/questions/publish`, { body: { updatedAt: updatedAt.current } })
    updatedAt.current = saved.updatedAt
  }
  return { questions, setQuestions, interview, setInterview, save, publish }
}
