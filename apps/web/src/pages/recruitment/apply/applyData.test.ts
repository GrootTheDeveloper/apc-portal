import { describe, expect, it } from 'vitest'

import type { Question } from '../../../lib/questions'
import { answerErrors, cohortFromStudentId, cohortOptions, EMPTY, infoErrors, inviteTokenOf, OTHER_MAJOR, questionsFor, schoolEmailProblem, toBody, UNDECIDED, valuesFromInvite } from './applyData'

const now = new Date('2026-12-22T00:00:00Z')

describe('khóa', () => {
  it('đoán từ MSSV, không đúng dạng thì để trống', () => {
    expect(cohortFromStudentId('20260156', now)).toBe('Khóa 5')
    expect(cohortFromStudentId(' 20220001 ', now)).toBe('Khóa 1')
    // MSSV 10 số: hai số đầu là năm vào học
    expect(cohortFromStudentId('2301700001', now)).toBe('Khóa 2')
    expect(cohortFromStudentId('2601700001', now)).toBe('Khóa 5')
    for (const other of ['2026015', '20210001', '20270001', '2101700001', '2701700001', 'U1234567', '']) expect(cohortFromStudentId(other, now)).toBe('')
  })
  it('khóa mới nhất đứng đầu', () => expect(cohortOptions(now)).toEqual(['Khóa 5', 'Khóa 4', 'Khóa 3', 'Khóa 2', 'Khóa 1']))
})

describe('email trường', () => {
  it('nhận cả hai đuôi của trường', () => {
    expect(schoolEmailProblem('an.nguyen@st.umt.edu.vn')).toBeNull()
    expect(schoolEmailProblem(' An@UMT.edu.vn ')).toBeNull()
  })
  it('gõ gần đúng thì gợi ý sửa, email riêng thì chỉ nhắc', () => {
    for (const typo of ['an@st.umt.edu.vm', 'an@st.utm.edu.vn', 'an@', 'an']) expect(schoolEmailProblem(typo)?.fix).toBe('an@st.umt.edu.vn')
    expect(schoolEmailProblem('an@gmail.com')).toEqual({ message: 'Bạn dùng email trường có đuôi @st.umt.edu.vn nhé.' })
  })
})

describe('link mời', () => {
  it('chỉ nhận mã đúng dạng sau dấu #', () => {
    expect(inviteTokenOf(`#${'aB3-_'.repeat(4)}xy`)).toBe(`${'aB3-_'.repeat(4)}xy`)
    for (const other of ['', '#', '#cau-hoi', `#${'a'.repeat(23)}`, `#${'a'.repeat(21)}?`]) expect(inviteTokenOf(other)).toBeUndefined()
  })
  it('điền sẵn tên, số Zalo, ban; ban không còn tuyển thì để trống', () => {
    const invite = { fullName: 'Ngô Hà Vy', phoneNumber: '0900000112', department: { id: 'd1', name: 'Ban A' } }
    const round = { departments: [{ id: 'd1', name: 'Ban A', code: 'a' }] }
    expect(valuesFromInvite(invite, round)).toEqual({ ...EMPTY, applicantName: 'Ngô Hà Vy', phoneNumber: '0900000112', department: 'd1' })
    expect(valuesFromInvite(invite, { departments: [] }).department).toBe('')
    expect(valuesFromInvite({ ...invite, department: null }, round).department).toBe('')
  })
})

const filled = { ...EMPTY, applicantName: 'Bạn Thử', applicantEmail: 'ban@st.umt.edu.vn', studentId: '20260156', cohort: 'Khóa 5', major: 'Khoa học dữ liệu', phoneNumber: '0900 000 112', department: 'd1' }

describe('đơn', () => {
  it('phần 1 báo đúng ô còn thiếu', () => {
    expect(Object.keys(infoErrors(EMPTY))).toEqual(['applicantName', 'applicantEmail', 'studentId', 'cohort', 'major', 'phoneNumber', 'desiredDepartmentId'])
    expect(infoErrors(filled)).toEqual({})
    expect(infoErrors({ ...filled, major: OTHER_MAJOR })).toEqual({ major: ['Bạn ghi tên ngành đang học nhé.'] })
  })

  const question = (id: string, more: Partial<Question> = {}): Question => ({ id, type: 'short_text', label: id, required: true, options: [], hidden: false, ...more })
  const round = { questions: [question('chung'), question('an', { hidden: true }), question('cua-d1', { departmentId: 'd1' }), question('cua-d2', { departmentId: 'd2' })] }

  it('câu riêng của ban đứng trước, chưa rõ ban thì chỉ còn câu chung', () => {
    expect(questionsFor(round, filled).map(({ id }) => id)).toEqual(['cua-d1', 'chung'])
    expect(questionsFor(round, { ...filled, department: UNDECIDED }).map(({ id }) => id)).toEqual(['chung'])
  })

  it('chỉ gửi câu trả lời của ban đang chọn', () => {
    const values = { ...filled, answers: { chung: 'a', 'cua-d2': 'b' } }
    const questions = questionsFor(round, values)
    expect(Object.keys(answerErrors(questions, values.answers))).toEqual(['answers.cua-d1'])
    expect(toBody(values, questions, true)).toMatchObject({ desiredDepartmentId: 'd1', major: 'Khoa học dữ liệu', answers: { chung: 'a' } })
    expect(toBody({ ...values, department: UNDECIDED }, questions, true).desiredDepartmentId).toBeNull()
  })
})
