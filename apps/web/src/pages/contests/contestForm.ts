import { cohortFromStudentId, schoolEmailProblem } from '../recruitment/apply/applyData'
import { zaloLink } from '../../lib/zalo'

export type ContestValues = { fullName: string; studentId: string; cohort: string; faculty: string; otherFaculty: string; email: string; phoneNumber: string; judgeAccount: string }

export const EMPTY: ContestValues = { fullName: '', studentId: '', cohort: '', faculty: '', otherFaculty: '', email: '', phoneNumber: '', judgeAccount: '' }

export const OTHER_FACULTY = 'Khoa khác'
export const FACULTIES = ['Công nghệ', 'Kinh doanh', 'Truyền thông']

export const facultyOf = ({ faculty, otherFaculty }: Pick<ContestValues, 'faculty' | 'otherFaculty'>) => (faculty === OTHER_FACULTY ? otherFaculty : faculty).trim()

/** Khoa đang lưu đưa về ô chọn, khoa ngoài danh sách thì vào ô tự gõ. */
export const facultyFields = (saved: string | null) => (!saved || FACULTIES.includes(saved) ? { faculty: saved ?? '', otherFaculty: '' } : { faculty: OTHER_FACULTY, otherFaculty: saved })

/** Đổi MSSV thì khóa theo luôn, trừ khi bạn ấy đã tự chọn khóa khác. */
export function withStudentId(values: ContestValues, studentId: string): ContestValues {
  const auto = !values.cohort || values.cohort === cohortFromStudentId(values.studentId)
  return { ...values, studentId, ...(auto ? { cohort: cohortFromStudentId(studentId) } : {}) }
}

/** Lỗi thấy được ngay trên web, theo tên trường của API. `withEmail`: form sửa không có ô email. */
export function contestErrors(values: ContestValues, withEmail: boolean): Record<string, string[]> {
  const problems: Record<string, string | false | undefined> = {
    fullName: values.fullName.trim().length < 2 && 'Bạn ghi đủ họ và tên giúp tụi mình nhé.',
    studentId: !/^[a-z0-9-]{4,20}$/i.test(values.studentId.trim()) && 'Bạn ghi mã số sinh viên, từ 4 tới 20 ký tự nhé.',
    cohort: !values.cohort && 'Bạn chọn khóa của mình nhé.',
    faculty: !facultyOf(values) && (values.faculty === OTHER_FACULTY ? 'Bạn ghi tên khoa đang học nhé.' : 'Bạn chọn khoa đang học nhé.'),
    email: withEmail && schoolEmailProblem(values.email)?.message,
    phoneNumber: !zaloLink(values.phoneNumber) && 'Số Zalo gồm 10 chữ số, bắt đầu bằng số 0. Bạn xem lại giúp tụi mình nhé. Bạn xem lại giúp tụi mình nhé.',
  }
  return Object.fromEntries(Object.entries(problems).flatMap(([name, message]) => (message ? [[name, [message]]] : [])))
}

export const toBody = (values: ContestValues) => ({
  fullName: values.fullName,
  studentId: values.studentId,
  cohort: values.cohort,
  faculty: facultyOf(values),
  phoneNumber: values.phoneNumber,
  judgeAccount: values.judgeAccount,
})
