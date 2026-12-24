import { z } from 'zod'

// Câu hỏi thêm của đơn vào CLB và của buổi, lưu ở cột JSON `questions`. Bản của web: apps/web/src/lib/questions.ts.

export const QUESTION_TYPES = ['short_text', 'long_text', 'single_choice', 'multiple_choice', 'scale', 'link'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]

/** Thang điểm chạy từ 1 tới số này. */
export const SCALE_MAX = 5
/** Mỗi ban có tối đa chừng này câu hỏi riêng. */
export const MAX_PER_DEPARTMENT = 2
/** Ý tự gõ ở ô "Khác" lưu dạng `other:<chữ>`, nằm chung chỗ với id của lựa chọn. */
const OTHER_PREFIX = 'other:'

const isChoice = (type: QuestionType) => type === 'single_choice' || type === 'multiple_choice'

/** Câu đang soạn: cho phép còn trống chữ, chưa có lựa chọn. */
const DraftQuestionSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(QUESTION_TYPES),
  label: z.string().trim().max(500, 'Nội dung câu hỏi tối đa 500 ký tự.'),
  required: z.boolean().default(false),
  options: z
    .array(z.object({ id: z.string().min(1).max(64), label: z.string().trim().max(200, 'Mỗi lựa chọn tối đa 200 ký tự.') }))
    .max(30, 'Mỗi câu có tối đa 30 lựa chọn.')
    .optional()
    .default([]),
  hidden: z.boolean().optional().default(false),
  /** chỉ hỏi bạn chọn ban này; trống là hỏi mọi người */
  departmentId: z.string().min(1).max(64).nullish(),
  /** câu lựa chọn có thêm ô "Khác" để tự gõ */
  allowOther: z.boolean().optional(),
  /** chữ ở hai đầu thang điểm */
  lowLabel: z.string().trim().max(60, 'Chữ ở hai đầu thang điểm tối đa 60 ký tự.').optional(),
  highLabel: z.string().trim().max(60, 'Chữ ở hai đầu thang điểm tối đa 60 ký tự.').optional(),
})
export type Question = z.infer<typeof DraftQuestionSchema>

function noDuplicateIds(items: readonly { id: string }[], ctx: z.RefinementCtx, path: (string | number)[] = []) {
  const seen = new Set<string>()
  items.forEach((item, index) => {
    if (seen.has(item.id)) ctx.addIssue({ code: 'custom', message: `Có hai mục trùng mã "${item.id}". Bạn xóa một mục rồi thêm lại nhé.`, path: [...path, index, 'id'] })
    seen.add(item.id)
  })
}

export const DraftQuestionsSchema = z.array(DraftQuestionSchema).max(50, 'Tối đa 50 câu hỏi.').superRefine((questions, ctx) => noDuplicateIds(questions, ctx))

/** Bộ câu hỏi đưa ra cho người điền: mọi câu phải đủ chữ, đủ lựa chọn. */
export const QuestionsSchema = DraftQuestionsSchema.superRefine((questions, ctx) => {
  const perDepartment = new Map<string, number>()
  questions.forEach((question, index) => {
    const add = (message: string, ...path: (string | number)[]) => ctx.addIssue({ code: 'custom', message, path: [index, ...path] })
    const name = question.label ? `Câu "${question.label}"` : `Câu ${index + 1}`

    if (!question.label) add(`Câu ${index + 1} chưa có nội dung.`, 'label')
    if (isChoice(question.type)) {
      if (question.options.length === 0) add(`${name} cần ít nhất một lựa chọn, bạn thêm giúp nhé.`, 'options')
      question.options.forEach((option, position) => !option.label && add(`${name} có lựa chọn còn trống, bạn điền nốt hoặc xóa đi nhé.`, 'options', position, 'label'))
      noDuplicateIds(question.options, ctx, [index, 'options'])
    } else {
      if (question.options.length > 0) add(`${name} không phải câu lựa chọn nên không có danh sách lựa chọn.`, 'options')
      if (question.allowOther) add(`${name} không phải câu lựa chọn nên không có ô Khác.`, 'allowOther')
    }

    if (question.departmentId && !question.hidden) {
      const count = (perDepartment.get(question.departmentId) ?? 0) + 1
      perDepartment.set(question.departmentId, count)
      if (count > MAX_PER_DEPARTMENT) add(`Mỗi ban có tối đa ${MAX_PER_DEPARTMENT} câu hỏi riêng.`, 'departmentId')
    }
  })
})

/** Câu người phỏng vấn ghi chú theo; câu cũ đã có phiếu thì giữ lại và ẩn đi. */
export const InterviewQuestionsSchema = z
  .array(z.object({ id: z.string().min(1).max(64), label: z.string().trim().max(500, 'Nội dung câu hỏi tối đa 500 ký tự.'), hidden: z.boolean().optional() }))
  .max(30, 'Tối đa 30 câu phỏng vấn.')
  .superRefine((questions, ctx) => noDuplicateIds(questions, ctx))
export type InterviewQuestion = z.infer<typeof InterviewQuestionsSchema>[number]

/** Câu người điền thực sự thấy: câu chung và câu riêng của ban đã chọn (chưa rõ ban thì chỉ câu chung). */
export const visibleQuestions = (questions: readonly Question[], departmentId: string | null | undefined) =>
  questions.filter((question) => !question.hidden && (!question.departmentId || question.departmentId === departmentId))

/** "behance.net/ban" → "https://behance.net/ban"; không phải đường link web thì null. */
export function normalizeLink(value: string): string | null {
  const text = value.trim()
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') && !url.username && !/\s/.test(text) ? url.href : null
  } catch {
    return null
  }
}

type Answer = string | number | string[]
type Checked = { value: Answer | undefined } | { error: string }

function checkText(value: unknown, max: number): Checked {
  if (typeof value !== 'string') return { error: 'Bạn trả lời câu này bằng chữ nhé.' }
  const text = value.trim()
  return text.length > max ? { error: `Câu trả lời dài tối đa ${max.toLocaleString('vi-VN')} ký tự.` } : { value: text || undefined }
}

/** Một lựa chọn: id có trong câu hỏi, hoặc ý tự gõ khi câu cho phép. */
function checkChoice(question: Question, value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (question.options.some((option) => option.id === value)) return value
  if (!question.allowOther || !value.startsWith(OTHER_PREFIX)) return null
  const text = value.slice(OTHER_PREFIX.length).trim()
  return text && text.length <= 200 ? OTHER_PREFIX + text : null
}

const WRONG_CHOICE = 'Lựa chọn này không có trong câu hỏi, hoặc ý bạn ghi ở ô Khác dài quá 200 ký tự. Bạn xem lại giúp nhé.'
const BLANK_OTHER = 'Bạn chọn Khác mà chưa ghi gì. Bạn gõ ý của mình, hoặc bỏ chọn mục này nhé.'
const choiceError = (value: unknown) => ([value].flat().some((item) => typeof item === 'string' && item.startsWith(OTHER_PREFIX) && !item.slice(OTHER_PREFIX.length).trim()) ? BLANK_OTHER : WRONG_CHOICE)

function checkAnswer(question: Question, value: unknown): Checked {
  switch (question.type) {
    case 'short_text':
      return checkText(value, 500)
    case 'long_text':
      return checkText(value, 5000)
    case 'link': {
      const text = checkText(value, 500)
      if ('error' in text || text.value === undefined) return text
      const link = normalizeLink(String(text.value))
      return link ? { value: link } : { error: 'Đường link này chưa đúng, bạn dán lại cả địa chỉ trang giúp nhé.' }
    }
    case 'scale': {
      const score = typeof value === 'string' && /^\d$/.test(value) ? Number(value) : value
      return typeof score === 'number' && Number.isInteger(score) && score >= 1 && score <= SCALE_MAX ? { value: score } : { error: `Bạn chọn một số từ 1 tới ${SCALE_MAX} nhé.` }
    }
    case 'single_choice': {
      const choice = checkChoice(question, value)
      return choice ? { value: choice } : { error: choiceError(value) }
    }
    case 'multiple_choice': {
      if (!Array.isArray(value)) return { error: WRONG_CHOICE }
      const choices = value.map((item) => checkChoice(question, item))
      if (choices.includes(null)) return { error: choiceError(value) }
      const unique = [...new Set(choices as string[])]
      return { value: unique.length > 0 ? unique : undefined }
    }
  }
}

/** Kiểm câu trả lời của đơn. Chỉ giữ câu người điền thấy; `issues` theo đường dẫn `answers.<id câu>`. */
export function checkAnswers(questions: readonly Question[], answers: Record<string, unknown>, departmentId: string | null | undefined) {
  const clean: Record<string, Answer> = {}
  const issues: { code: 'custom'; path: string[]; message: string }[] = []
  for (const question of visibleQuestions(questions, departmentId)) {
    const raw = answers[question.id]
    const checked: Checked = raw === undefined || raw === null || raw === '' ? { value: undefined } : checkAnswer(question, raw)
    if ('error' in checked) issues.push({ code: 'custom', path: ['answers', question.id], message: checked.error })
    else if (checked.value !== undefined) clean[question.id] = checked.value
    else if (question.required) issues.push({ code: 'custom', path: ['answers', question.id], message: 'Bạn trả lời giúp tụi mình câu này nhé.' })
  }
  return { clean, issues }
}

/** Câu trả lời thành chữ để đọc: id lựa chọn đổi ra nhãn, ý tự gõ bỏ phần đánh dấu. */
export function answerText(question: Pick<Question, 'options'> | undefined, value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => answerText(question, item)).join(', ')
  const text = String(value ?? '')
  const label = question?.options?.find((option) => option.id === text)?.label
  return label ?? (text.startsWith(OTHER_PREFIX) ? text.slice(OTHER_PREFIX.length) : text)
}
