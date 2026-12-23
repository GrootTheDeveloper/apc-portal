import { isChoice, MAX_PER_DEPARTMENT, type Question, type QuestionType } from '../../../lib/questions'

export type RoundStep = 'questions' | 'opened' | 'waiting' | null

/** Link mở hộp RoundDialog: mở đợt mới, hoặc sửa đợt có sẵn. `current`: giữ năm học, đợt, tab đang xem ở phía sau. */
export function roundDialogLink(id = 'new', step: RoundStep = null, current?: URLSearchParams) {
  const params = new URLSearchParams(current)
  params.set('edit', id)
  if (step) params.set('step', step)
  return `/admin/recruitment?${params}`
}

/** "Chuyên môn" → "Ban Chuyên môn"; tên đã có chữ Ban thì giữ nguyên. */
export const fullDepartmentName = (name: string) => (name.startsWith('Ban ') ? name : `Ban ${name}`)

export const newOption = () => ({ id: crypto.randomUUID(), label: '' })

export const newQuestion = (type: QuestionType, more: Partial<Question> = {}): Question => ({
  id: crypto.randomUUID(),
  type,
  label: '',
  required: false,
  options: isChoice(type) ? [newOption()] : [],
  ...more,
})

/** Câu chung hay dùng, bấm là thêm vào đơn. */
export const SUGGESTIONS: readonly Omit<Question, 'id'>[] = [
  {
    type: 'multiple_choice',
    label: 'Bạn biết APC qua đâu?',
    options: ['Bạn bè rủ', 'Fanpage APC', 'Một buổi của APC'].map((label, index) => ({ id: `kenh-${index + 1}`, label })),
    allowOther: true,
  },
  { type: 'short_text', label: 'Bạn đang ở CLB nào khác?' },
  { type: 'long_text', label: 'Bạn mong đợi gì ở APC?' },
]

/** Đổi loại câu: sang lựa chọn thì có sẵn một ô để gõ; sang câu chữ thì giữ lựa chọn trên màn phòng khi đổi lại, lúc gửi mới bỏ. */
export const withType = (question: Question, type: QuestionType): Question => ({
  ...question,
  type,
  options: isChoice(type) && !question.options?.length ? [newOption()] : question.options,
})

/** Câu hỏi đúng dạng API nhận: câu chữ không kèm lựa chọn và ô Khác. */
export const questionsPayload = (questions: readonly Question[]): Question[] =>
  questions.map((question) => (isChoice(question.type) ? question : { ...question, options: [], allowOther: false }))

/** Những câu của bộ khác mà bộ đang soạn chưa có, khớp theo id và theo chữ. */
export function withMissing<T extends { id: string; label: string; hidden?: boolean }>(current: readonly T[], from: readonly T[]): T[] {
  return from.filter((question) => !question.hidden && !current.some((item) => item.id === question.id || item.label.trim() === question.label.trim()))
}

/** Những câu của đợt khác chép sang được: chưa có ở đây, và ban của câu riêng thì đang tuyển, còn chỗ. */
export function copyableQuestions(current: readonly Question[], from: readonly Question[], departments: readonly { id: string }[]): Question[] {
  const room = new Map(departments.map(({ id }) => [id, MAX_PER_DEPARTMENT - countFor(current, id)]))
  return withMissing(current, from).filter(({ departmentId }) => {
    if (!departmentId) return true
    const left = room.get(departmentId) ?? 0
    room.set(departmentId, left - 1)
    return left > 0
  })
}

/** Số câu riêng đang hiện của một ban. */
export const countFor = (questions: readonly Question[], departmentId: string) => questions.filter((question) => !question.hidden && question.departmentId === departmentId).length

/** Vì sao bộ câu hỏi chưa đưa lên web được; đủ hết thì undefined. Khớp với phép kiểm của API. */
export function questionProblem(questions: readonly Question[]): string | undefined {
  for (const [index, question] of questions.entries()) {
    if (!question.label.trim()) return `Câu ${index + 1} chưa có nội dung, bạn điền nốt rồi đưa lên nhé.`
    if (isChoice(question.type) && !question.options?.length) return `Câu "${question.label.trim()}" cần ít nhất một lựa chọn, bạn thêm giúp nhé.`
    if (isChoice(question.type) && question.options?.some((option) => !option.label.trim())) return `Câu "${question.label.trim()}" có lựa chọn còn trống, bạn điền nốt hoặc xóa đi nhé.`
    if (question.departmentId && !question.hidden && countFor(questions, question.departmentId) > MAX_PER_DEPARTMENT) return `Mỗi ban có tối đa ${MAX_PER_DEPARTMENT} câu hỏi riêng, bạn bớt giúp một câu nhé.`
  }
  return undefined
}

const shape = (question: Question) =>
  JSON.stringify([
    question.type,
    question.label.trim(),
    !!question.required,
    isChoice(question.type) ? (question.options ?? []).map((option) => [option.id, option.label.trim()]) : [],
    question.departmentId ?? null,
    isChoice(question.type) && !!question.allowOther,
    question.lowLabel?.trim() ?? '',
    question.highLabel?.trim() ?? '',
  ])

/** Những chỗ bản đang soạn khác bản trên web, để kể lại trước khi đưa lên. */
export function questionChanges(published: readonly Question[], draft: readonly Question[]): { title: string; note: string }[] {
  const before = new Map(published.map((question) => [question.id, question]))
  const kept = new Set(draft.map((question) => question.id))
  const changes = draft.flatMap((question) => {
    const title = question.label.trim() || 'Câu chưa có nội dung'
    const old = before.get(question.id)
    if (!old) return question.hidden ? [] : [{ title, note: 'Câu mới' }]
    if (!!old.hidden !== !!question.hidden) return [{ title, note: question.hidden ? 'Ẩn khỏi đơn' : 'Hiện lại trong đơn' }]
    return shape(old) === shape(question) ? [] : [{ title, note: 'Đã sửa' }]
  })
  changes.push(...published.filter((question) => !kept.has(question.id)).map((question) => ({ title: question.label, note: 'Bỏ khỏi đơn' })))
  const order = (questions: readonly Question[], among: (id: string) => boolean) => questions.map((question) => question.id).filter(among).join()
  if (order(published, (id) => kept.has(id)) !== order(draft, (id) => before.has(id))) changes.push({ title: 'Thứ tự câu hỏi', note: 'Đã đổi chỗ' })
  return changes
}
