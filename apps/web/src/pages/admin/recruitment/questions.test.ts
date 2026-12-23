import { describe, expect, it } from 'vitest'

import { answerText, isAnswered, type Question, visibleQuestions } from '../../../lib/questions'
import { copyableQuestions, newQuestion, questionChanges, questionProblem, questionsPayload, withType } from './questions'

const q = (id: string, more: Partial<Question> = {}): Question => ({ id, type: 'short_text', label: `Câu ${id}`, ...more })

describe('câu hỏi của đơn', () => {
  it('kể đúng những chỗ sẽ đổi', () => {
    const published = [q('1'), q('2'), q('3')]
    expect(questionChanges(published, [q('1', { options: [], required: false, departmentId: null }), q('2'), q('3')])).toEqual([])
    expect(questionChanges(published, [q('1', { hidden: true }), q('2', { required: true }), q('4')])).toEqual([
      { title: 'Câu 1', note: 'Ẩn khỏi đơn' },
      { title: 'Câu 2', note: 'Đã sửa' },
      { title: 'Câu 4', note: 'Câu mới' },
      { title: 'Câu 3', note: 'Bỏ khỏi đơn' },
    ])
    expect(questionChanges(published, [q('2'), q('1'), q('3')])).toEqual([{ title: 'Thứ tự câu hỏi', note: 'Đã đổi chỗ' }])
  })

  it('nói vì sao chưa đưa lên được', () => {
    expect(questionProblem([q('1')])).toBeUndefined()
    expect(questionProblem([q('1', { label: ' ' })])).toContain('Câu 1 chưa có nội dung')
    expect(questionProblem([newQuestion('single_choice', { label: 'Khóa mấy?' })])).toContain('lựa chọn còn trống')
    const own = ['1', '2', '3'].map((id) => q(id, { departmentId: 'ban' }))
    expect(questionProblem(own.slice(0, 2))).toBeUndefined()
    expect(questionProblem(own)).toContain('tối đa 2')
  })

  it('chép câu của đợt khác: bỏ câu đã có, câu ẩn, câu của ban không tuyển hoặc đã đủ câu', () => {
    const current = [q('1'), q('2', { departmentId: 'a' })]
    const from = [q('1'), q('x', { label: ' Câu 1 ' }), q('3'), q('4', { hidden: true }), q('5', { departmentId: 'a' }), q('6', { departmentId: 'a' }), q('7', { departmentId: 'b' })]
    expect(copyableQuestions(current, from, [{ id: 'a' }]).map(({ id }) => id)).toEqual(['3', '5'])
  })

  it('đổi sang câu chữ thì không gửi lựa chọn, đổi lại vẫn còn', () => {
    const choice = q('1', { type: 'single_choice', options: [{ id: 'a', label: 'A' }], allowOther: true })
    const text = withType(choice, 'long_text')
    expect(questionsPayload([text])[0]).toMatchObject({ options: [], allowOther: false })
    expect(withType(text, 'multiple_choice').options).toEqual(choice.options)
  })

  it('ai chọn ban nào thì thấy câu riêng của ban đó', () => {
    const questions = [q('1'), q('2', { departmentId: 'x' }), q('3', { hidden: true })]
    expect(visibleQuestions(questions).map((item) => item.id)).toEqual(['1'])
    expect(visibleQuestions(questions, 'x').map((item) => item.id)).toEqual(['1', '2'])
  })

  it('đọc câu trả lời thành chữ', () => {
    expect(answerText({ options: [{ id: 'a', label: 'Thứ Bảy' }] }, ['a', 'other:chiều thứ Tư'])).toBe('Thứ Bảy, chiều thứ Tư')
    expect([isAnswered([]), isAnswered(' '), isAnswered(undefined), isAnswered(3)]).toEqual([false, false, false, true])
  })
})
