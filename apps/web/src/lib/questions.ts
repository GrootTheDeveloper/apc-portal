// Câu hỏi thêm của đơn vào CLB và của buổi. Bản của API: apps/api/src/lib/questions.ts.

export type QuestionType = 'short_text' | 'long_text' | 'single_choice' | 'multiple_choice' | 'scale' | 'link'
export type QuestionOption = { id: string; label: string }

export type Question = {
  id: string
  type: QuestionType
  label: string
  required?: boolean
  options?: QuestionOption[]
  hidden?: boolean
  /** chỉ hỏi bạn chọn ban này; trống là hỏi mọi người */
  departmentId?: string | null
  /** câu lựa chọn có thêm ô "Khác" để tự gõ */
  allowOther?: boolean
  /** chữ ở hai đầu thang điểm */
  lowLabel?: string
  highLabel?: string
}

/** Câu người phỏng vấn ghi chú theo; `hidden` là câu không hỏi nữa nhưng phiếu cũ còn trả lời. */
export type InterviewQuestion = { id: string; label: string; hidden?: boolean }

export const QUESTION_TYPES: Record<QuestionType, { label: string; icon: string }> = {
  short_text: { label: 'Câu ngắn', icon: 'short_text' },
  long_text: { label: 'Đoạn văn', icon: 'notes' },
  single_choice: { label: 'Chọn một', icon: 'radio_button_checked' },
  multiple_choice: { label: 'Chọn nhiều', icon: 'check_box' },
  scale: { label: 'Thang điểm', icon: 'linear_scale' },
  link: { label: 'Đường link', icon: 'link' },
}

export const SCALE = [1, 2, 3, 4, 5] as const
export const MAX_PER_DEPARTMENT = 2
/** Ý tự gõ ở ô "Khác" gửi lên dạng `other:<chữ>`, nằm chung chỗ với id của lựa chọn. */
export const OTHER_PREFIX = 'other:'

export const isChoice = (type: QuestionType) => type === 'single_choice' || type === 'multiple_choice'

/** Câu người điền thực sự thấy: câu chung và câu riêng của ban đã chọn (chưa rõ ban thì chỉ câu chung). */
export const visibleQuestions = (questions: readonly Question[], departmentId?: string | null) =>
  questions.filter((question) => !question.hidden && (!question.departmentId || question.departmentId === departmentId))

export const isAnswered = (value: unknown) => (Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && String(value).trim() !== '')

/** Câu trả lời thành chữ để đọc: id lựa chọn đổi ra nhãn, ý tự gõ bỏ phần đánh dấu. Chưa trả lời thì chuỗi rỗng. */
export function answerText(question: Pick<Question, 'options'> | undefined, value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => answerText(question, item)).join(', ')
  const text = String(value ?? '')
  const label = question?.options?.find((option) => option.id === text)?.label
  return label ?? (text.startsWith(OTHER_PREFIX) ? text.slice(OTHER_PREFIX.length) : text)
}
