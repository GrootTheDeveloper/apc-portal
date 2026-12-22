import { expect, it } from 'vitest'

import { copyQuestions, isTick, moveQuestion, newEventQuestion, questionKind, questionProblems, readyToSave } from './eventQuestions'
import type { EventQuestion } from './types'

const question = (id: string, extra: Partial<EventQuestion> = {}): EventQuestion => ({ id, type: 'short_text', label: `Câu ${id}`, options: [], ...extra })

it('đổi thứ tự câu, ra ngoài danh sách thì giữ nguyên', () => {
  const list = [question('a'), question('b'), question('c')]
  const ids = (id: string, to: number) => moveQuestion(list, id, to).map((item) => item.id).join('')
  expect(ids('a', 2)).toBe('bca')
  expect(ids('c', 0)).toBe('cab')
  expect(ids('a', -1)).toBe('abc')
  expect(ids('c', 3)).toBe('abc')
  expect(ids('x', 0)).toBe('abc')
})

it('chọn nhiều chỉ có một lựa chọn là ô tick', () => {
  const tick = question('a', { type: 'multiple_choice', options: [{ id: '1', label: 'Đồng ý' }] })
  expect(isTick(tick)).toBe(true)
  expect(questionKind(tick).label).toBe('Ô tick')
  expect(isTick({ ...tick, type: 'single_choice' })).toBe(false)
  const blank = { ...tick, options: [{ id: '1', label: '' }] }
  expect(questionProblems([blank])).toEqual({})
  expect(readyToSave([blank])[0]!.options).toEqual([{ id: '1', label: 'Đồng ý' }])
  expect(newEventQuestion('scale').options).toEqual([])
})

it('bản sao có mã mới ở cả câu và lựa chọn', () => {
  const source = question('a', { type: 'single_choice', options: [{ id: '1', label: 'Có' }] })
  const [copy] = copyQuestions([source])
  expect(copy).toMatchObject({ label: 'Câu a', options: [{ label: 'Có' }] })
  expect(copy!.id).not.toBe('a')
  expect(copy!.options![0]!.id).not.toBe('1')
})

it('báo câu và lựa chọn còn trống theo đường dẫn', () => {
  expect(questionProblems([question('a'), question('b', { label: ' ', type: 'single_choice', options: [{ id: '1', label: '' }] })])).toEqual({
    'questions.1.label': [expect.any(String)],
    'questions.1.options.0.label': [expect.any(String)],
  })
})
