import type { QuestionType, RecruitmentQuestion } from '../../recruitment/types'

export const isChoice = (type: QuestionType) => type === 'single_choice' || type === 'multiple_choice'
export const newOption = () => ({ id: crypto.randomUUID(), label: '' })

export const newQuestion = (type: QuestionType): RecruitmentQuestion => ({
  id: crypto.randomUUID(),
  type,
  label: '',
  required: false,
  options: isChoice(type) ? [newOption()] : [],
})

/** Đổi loại câu: sang lựa chọn thì có sẵn một ô để gõ; sang câu chữ thì giữ lựa chọn trên màn phòng khi đổi lại, lúc gửi mới bỏ. */
export const withType = (question: RecruitmentQuestion, type: QuestionType): RecruitmentQuestion => ({
  ...question,
  type,
  options: isChoice(type) && !question.options?.length ? [newOption()] : question.options,
})

/** Câu hỏi đúng dạng API nhận: câu chữ không kèm lựa chọn. */
export const questionsPayload = (questions: RecruitmentQuestion[]) => questions.map((question) => ({ ...question, options: isChoice(question.type) ? question.options : [] }))
