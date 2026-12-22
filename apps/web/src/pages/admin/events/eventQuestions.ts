import type { EventQuestion } from './types'

export const QUESTION_KINDS: { type: EventQuestion['type']; label: string; icon: string }[] = [
  { type: 'short_text', label: 'Câu ngắn', icon: 'short_text' },
  { type: 'long_text', label: 'Đoạn văn', icon: 'notes' },
  { type: 'single_choice', label: 'Chọn một', icon: 'radio_button_checked' },
  { type: 'multiple_choice', label: 'Chọn nhiều', icon: 'check_box' },
  { type: 'scale', label: 'Thang điểm', icon: 'linear_scale' },
  { type: 'link', label: 'Đường link', icon: 'link' },
]

const isChoice = (type: EventQuestion['type']) => type === 'single_choice' || type === 'multiple_choice'

/** Câu "chọn nhiều" chỉ có một lựa chọn là một ô tick. */
export const isTick = (question: EventQuestion) => question.type === 'multiple_choice' && question.options?.length === 1

export function questionKind(question: EventQuestion) {
  const kind = QUESTION_KINDS.find((item) => item.type === question.type) ?? QUESTION_KINDS[0]!
  return isTick(question) ? { ...kind, label: 'Ô tick' } : kind
}

export const newEventQuestion = (type: EventQuestion['type']): EventQuestion => ({
  id: crypto.randomUUID(),
  type,
  label: '',
  required: false,
  // Hai lựa chọn trống để gõ; xóa còn một thì câu chọn nhiều thành ô tick.
  options: isChoice(type) ? [1, 2].map(() => ({ id: crypto.randomUUID(), label: '' })) : [],
})

/** Bản sao có mã mới, để câu trả lời của hai câu không lẫn nhau. */
export const copyQuestions = (questions: readonly EventQuestion[]): EventQuestion[] =>
  questions.map((question) => ({ ...question, id: crypto.randomUUID(), options: question.options?.map((option) => ({ ...option, id: crypto.randomUUID() })) ?? [] }))

/** Đưa câu `id` tới vị trí `to`; ngoài danh sách thì giữ nguyên. */
export function moveQuestion(questions: readonly EventQuestion[], id: string, to: number): EventQuestion[] {
  const question = questions.find((item) => item.id === id)
  const rest = questions.filter((item) => item.id !== id)
  if (!question || to < 0 || to > rest.length) return [...questions]
  return [...rest.slice(0, to), question, ...rest.slice(to)]
}

/** Ô tick chỉ hiện nội dung câu hỏi, nhưng API vẫn cần chữ cho lựa chọn duy nhất của nó. */
export const readyToSave = (questions: readonly EventQuestion[]) =>
  questions.map((question) => (isTick(question) ? { ...question, options: question.options!.map((option) => ({ ...option, label: option.label.trim() || 'Đồng ý' })) } : question))

/** Lỗi theo đường dẫn giống lỗi 422 của API: `questions.1.label`. */
export function questionProblems(questions: readonly EventQuestion[]): Record<string, string[]> {
  const problems: Record<string, string[]> = {}
  for (const [index, question] of questions.entries()) {
    if (!question.label.trim()) problems[`questions.${index}.label`] = ['Bạn viết nội dung câu hỏi nhé.']
    if (isTick(question)) continue
    for (const [position, option] of (question.options ?? []).entries()) {
      if (!option.label.trim()) problems[`questions.${index}.options.${position}.label`] = ['Lựa chọn này còn trống, bạn điền nội dung hoặc xóa đi nhé.']
    }
  }
  return problems
}
