import { describe, expect, it } from 'vitest'

import { answerText, checkAnswers, DraftQuestionsSchema, normalizeLink, type Question, QuestionsSchema } from './questions.js'

const q = (id: string, type: Question['type'], more: Partial<Question> = {}): Question => ({ id, type, label: `Câu ${id}`, required: false, options: [], hidden: false, ...more })
const options = [{ id: 'a', label: 'Tối' }, { id: 'b', label: 'Sáng' }]

describe('bộ câu hỏi', () => {
  it('bản nháp được thiếu chữ, bản đưa lên web thì không', () => {
    const draft = [q('1', 'short_text', { label: '' }), q('2', 'single_choice')]
    expect(DraftQuestionsSchema.safeParse(draft).success).toBe(true)
    const result = QuestionsSchema.safeParse(draft)
    expect(result.error!.issues.map((issue) => issue.path)).toEqual([[0, 'label'], [1, 'options']])
  })

  it('mỗi ban tối đa 2 câu riêng, câu ẩn không tính', () => {
    const own = (id: string, hidden = false) => q(id, 'link', { departmentId: 'ban', hidden })
    expect(QuestionsSchema.safeParse([own('1'), own('2'), own('3', true)]).success).toBe(true)
    expect(QuestionsSchema.safeParse([own('1'), own('2'), own('3')]).success).toBe(false)
  })

  it('từ chối id trùng và ô Khác ở câu không có lựa chọn', () => {
    expect(QuestionsSchema.safeParse([q('1', 'scale'), q('1', 'scale')]).success).toBe(false)
    expect(QuestionsSchema.safeParse([q('1', 'scale', { allowOther: true })]).success).toBe(false)
  })
})

describe('câu trả lời', () => {
  it('chỉ giữ câu bạn ấy thấy, bỏ câu của ban khác và câu ẩn', () => {
    const questions = [q('chung', 'short_text'), q('ban', 'short_text', { departmentId: 'x', required: true }), q('an', 'short_text', { hidden: true, required: true })]
    const answers = { chung: ' có ', ban: 'riêng', an: 'thừa', la: 'không có câu này' }
    expect(checkAnswers(questions, answers, 'y')).toEqual({ clean: { chung: 'có' }, issues: [] })
    expect(checkAnswers(questions, answers, null).clean).toEqual({ chung: 'có' })
    expect(checkAnswers(questions, answers, 'x').clean).toEqual({ chung: 'có', ban: 'riêng' })
    expect(checkAnswers(questions, {}, 'x').issues.map((issue) => issue.path)).toEqual([['answers', 'ban']])
  })

  it('thang điểm nhận 1 tới 5', () => {
    const check = (value: unknown) => checkAnswers([q('1', 'scale')], { 1: value }, null)
    expect(check(5).clean).toEqual({ 1: 5 })
    expect(check('3').clean).toEqual({ 1: 3 })
    for (const wrong of [0, 6, 2.5, 'nhiều', true]) expect(check(wrong).issues).toHaveLength(1)
  })

  it('đường link tự thêm https và chặn địa chỉ lạ', () => {
    expect(normalizeLink('behance.net/ban')).toBe('https://behance.net/ban')
    for (const wrong of ['javascript:alert(1)', 'data:text/html,x', 'khong phai link', 'localhost', 'https://a@b.vn']) expect(normalizeLink(wrong)).toBeNull()
  })

  it('ô Khác chỉ nhận khi câu cho phép và có chữ', () => {
    const check = (value: unknown, allowOther: boolean) => checkAnswers([q('1', 'multiple_choice', { options, allowOther })], { 1: value }, null)
    expect(check(['a', 'other: chiều thứ Tư ', 'a'], true).clean).toEqual({ 1: ['a', 'other:chiều thứ Tư'] })
    expect(check(['a', 'other:x'], false).issues).toHaveLength(1)
    expect(check(['other:  '], true).issues).toEqual([expect.objectContaining({ message: expect.stringContaining('chưa ghi gì') })])
  })

  it('đọc lại thành chữ', () => {
    expect(answerText({ options }, ['a', 'other:chiều'])).toBe('Tối, chiều')
    expect(answerText(undefined, 4)).toBe('4')
  })
})
