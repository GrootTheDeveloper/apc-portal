import { expect, it } from 'vitest'

import { ApiError } from './api'
import { fieldErrors, pathErrors, withoutFields } from './formErrors'

it('groups 422 issues by field and ignores other errors', () => {
  const error = new ApiError(422, 'validation', 'Có phần chưa đúng, bạn xem lại giúp tụi mình nhé.', [
    { path: ['newPassword'], message: 'Mật khẩu phải có ít nhất 15 ký tự.' },
    { path: ['newPassword'], message: 'Mật khẩu quá phổ biến.' },
    { path: ['confirmPassword'], message: 'Mật khẩu nhập lại không khớp.' },
  ])
  expect(fieldErrors(error)).toEqual({
    newPassword: ['Mật khẩu phải có ít nhất 15 ký tự.', 'Mật khẩu quá phổ biến.'],
    confirmPassword: ['Mật khẩu nhập lại không khớp.'],
  })
  expect(fieldErrors(new ApiError(403, 'forbidden', 'x'))).toEqual({})
  expect(fieldErrors(new Error('x'))).toEqual({})
})

it('keeps the full path of nested fields and maps a 409 that names its field', () => {
  const nested = new ApiError(422, 'validation', 'x', [
    { path: ['questions', 1, 'label'], message: 'Phần này còn trống, bạn điền giúp nhé.' },
    { path: ['questions', 2, 'label'], message: 'Phần này còn trống, bạn điền giúp nhé.' },
  ])
  expect(pathErrors(nested)).toEqual({ 'questions.1.label': ['Phần này còn trống, bạn điền giúp nhé.'], 'questions.2.label': ['Phần này còn trống, bạn điền giúp nhé.'] })
  expect(fieldErrors(nested)).toEqual({ questions: ['Phần này còn trống, bạn điền giúp nhé.'] })

  const duplicate = new ApiError(409, 'conflict', 'Mã số sinh viên đã tồn tại.', [], { field: 'studentId' })
  expect(fieldErrors(duplicate)).toEqual({ studentId: ['Mã số sinh viên đã tồn tại.'] })
})

it('clears only the edited field and keeps the other questions marked', () => {
  const errors = { fields: { title: ['a'], questions: ['b'] }, paths: { title: ['a'], 'questions.1.label': ['b'], 'questions.10.label': ['b'] } }
  expect(withoutFields(errors, ['questions.1'])).toEqual({ fields: errors.fields, paths: { title: ['a'], 'questions.10.label': ['b'] } })
  expect(withoutFields(errors, ['questions', 'title'])).toEqual({ fields: {}, paths: {} })
})
