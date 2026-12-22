import { describe, expect, it } from 'vitest'

import { contestErrors, EMPTY, facultyFields, facultyOf, OTHER_FACULTY, withStudentId } from './contestForm'

describe('biểu mẫu dự thi', () => {
  it('khóa tự theo MSSV, bạn đã tự chọn thì giữ nguyên', () => {
    const auto = withStudentId(EMPTY, '20240093')
    expect(auto.cohort).toBe('Khóa 3')
    expect(withStudentId(auto, '20230001').cohort).toBe('Khóa 2')
    expect(withStudentId({ ...auto, cohort: 'Khóa 1' }, '20230001').cohort).toBe('Khóa 1')
  })
  it('khoa ngoài danh sách nằm ở ô tự gõ', () => {
    expect(facultyFields('Luật')).toEqual({ faculty: OTHER_FACULTY, otherFaculty: 'Luật' })
    expect(facultyFields('Công nghệ')).toEqual({ faculty: 'Công nghệ', otherFaculty: '' })
    expect(facultyOf({ faculty: OTHER_FACULTY, otherFaculty: ' Luật ' })).toBe('Luật')
  })
  it('chỉ báo ô sai; form sửa không đòi email', () => {
    const good = { ...EMPTY, fullName: 'Trương Nhã Kỳ', studentId: '20260188', cohort: 'Khóa 5', faculty: 'Công nghệ', phoneNumber: '0900 000 188' }
    expect(contestErrors(good, false)).toEqual({})
    expect(Object.keys(contestErrors(good, true))).toEqual(['email'])
    expect(Object.keys(contestErrors({ ...good, phoneNumber: '12', cohort: '' }, false))).toEqual(['cohort', 'phoneNumber'])
  })
})
