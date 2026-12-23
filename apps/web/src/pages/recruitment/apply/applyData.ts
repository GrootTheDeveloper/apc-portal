import { schoolYearOf } from '../../../lib/clubYear'
import { isAnswered, type Question, visibleQuestions } from '../../../lib/questions'
import { zaloLink } from '../../../lib/zalo'
import type { RecruitmentRound } from '../types'

export type ApplyValues = {
  applicantName: string
  applicantEmail: string
  studentId: string
  cohort: string
  /** một ngành trong MAJORS, hoặc OTHER_MAJOR kèm `otherMajor` */
  major: string
  otherMajor: string
  phoneNumber: string
  /** id ban, UNDECIDED là "Mình chưa rõ", rỗng là chưa chọn */
  department: string
  answers: Record<string, unknown>
}

export const EMPTY: ApplyValues = { applicantName: '', applicantEmail: '', studentId: '', cohort: '', major: '', otherMajor: '', phoneNumber: '', department: '', answers: {} }

export const UNDECIDED = 'chua-ro'
export const OTHER_MAJOR = 'Ngành khác'
export const MAJORS = ['Công nghệ thông tin', 'Kỹ thuật phần mềm', 'Khoa học dữ liệu', 'Quản trị kinh doanh', 'Truyền thông đa phương tiện']

// Khóa 1 của trường vào học năm 2022.
const YEAR_BEFORE_FIRST_COHORT = 2021
const latestCohort = (now: Date) => schoolYearOf(now) - YEAR_BEFORE_FIRST_COHORT

/** Mới nhất đứng trước: "Khóa 5", "Khóa 4"… */
export const cohortOptions = (now = new Date()) => Array.from({ length: latestCohort(now) }, (_, index) => `Khóa ${latestCohort(now) - index}`)

/** "2601700156" hoặc "20260156" → "Khóa 5". Không đúng hai dạng này thì để trống cho bạn ấy tự chọn. */
export function cohortFromStudentId(studentId: string, now = new Date()): string {
  const [, short, long] = /^(?:(\d{2})\d{8}|20(\d{2})\d{4})$/.exec(studentId.trim()) ?? []
  const cohort = 2000 + Number(short ?? long) - YEAR_BEFORE_FIRST_COHORT
  return cohort >= 1 && cohort <= latestCohort(now) ? `Khóa ${cohort}` : ''
}

const SCHOOL_DOMAIN = '@st.umt.edu.vn'

/** Email trường gõ sai: câu báo dưới ô, kèm `fix` khi đoán được địa chỉ đúng để bấm một cái là sửa. */
export function schoolEmailProblem(value: string): { message: string; fix?: string } | null {
  const email = value.trim().toLowerCase()
  if (/^[^\s@]+@(st\.)?umt\.edu\.vn$/.test(email)) return null
  const [, local, domain] = /^([a-z0-9._+-]+)(?:@(.*))?$/.exec(email) ?? []
  // Thiếu đuôi, hoặc đuôi gần giống đuôi trường (st.umt.edu.vm, st.utm.edu.vn). Email riêng như gmail thì không tự đổi.
  if (local && (!domain || /umt|utm|^st\./.test(domain))) return { message: `Email trường có đuôi ${SCHOOL_DOMAIN}.`, fix: local + SCHOOL_DOMAIN }
  return { message: `Bạn dùng email trường có đuôi ${SCHOOL_DOMAIN} nhé.` }
}

export const majorOf = (values: ApplyValues) => (values.major === OTHER_MAJOR ? values.otherMajor : values.major).trim()

type Errors = Record<string, string[]>

/** Lỗi của phần 1, theo tên trường của API. */
export function infoErrors(values: ApplyValues): Errors {
  const email = schoolEmailProblem(values.applicantEmail)
  const problems: Record<string, string | false | undefined> = {
    applicantName: values.applicantName.trim().length < 2 && 'Bạn ghi đủ họ và tên giúp tụi mình nhé.',
    applicantEmail: email?.message,
    studentId: !/^[a-z0-9-]{4,20}$/i.test(values.studentId.trim()) && 'Bạn ghi mã số sinh viên, từ 4 tới 20 ký tự nhé.',
    cohort: !values.cohort && 'Bạn chọn khóa của mình nhé.',
    major: majorOf(values).length < 2 && (values.major === OTHER_MAJOR ? 'Bạn ghi tên ngành đang học nhé.' : 'Bạn chọn ngành đang học nhé.'),
    phoneNumber: !zaloLink(values.phoneNumber) && 'Số Zalo gồm 10 chữ số, bắt đầu bằng số 0. Bạn xem lại giúp tụi mình nhé.',
    desiredDepartmentId: !values.department && 'Bạn chọn một ban giúp tụi mình nhé.',
  }
  return Object.fromEntries(Object.entries(problems).flatMap(([name, message]) => (message ? [[name, [message]]] : [])))
}

export const departmentIdOf = (values: ApplyValues) => (values.department === UNDECIDED ? null : values.department)

/** Câu riêng của ban đã chọn đứng trước, câu chung theo sau. */
export function questionsFor(round: Pick<RecruitmentRound, 'questions'>, values: ApplyValues): Question[] {
  const shown = visibleQuestions(round.questions, departmentIdOf(values))
  return [...shown.filter((question) => question.departmentId), ...shown.filter((question) => !question.departmentId)]
}

/** Câu bắt buộc còn trống, theo đường dẫn `answers.<id câu>`. */
export const answerErrors = (questions: readonly Question[], answers: ApplyValues['answers']): Errors =>
  Object.fromEntries(questions.filter((question) => question.required && !isAnswered(answers[question.id])).map((question) => [`answers.${question.id}`, ['Bạn trả lời giúp tụi mình câu này nhé.']]))

export const toBody = (values: ApplyValues, questions: readonly Question[], consent: boolean) => ({
  applicantName: values.applicantName,
  applicantEmail: values.applicantEmail,
  studentId: values.studentId,
  cohort: values.cohort,
  major: majorOf(values),
  phoneNumber: values.phoneNumber,
  desiredDepartmentId: departmentIdOf(values),
  answers: Object.fromEntries(questions.flatMap(({ id }) => (isAnswered(values.answers[id]) ? [[id, values.answers[id]]] : []))),
  consent,
})

/** Đơn đang điền dở. `key` chống gửi lặp đi cùng đơn, nên tải lại trang giữa lúc gửi cũng không ra hai đơn. */
export type Draft = { key: string; part: 1 | 2; values: ApplyValues }

/** Mã mời nằm sau dấu # của link, nên không đi theo địa chỉ trang tới máy chủ. */
export const inviteTokenOf = (hash: string) => /^#([\w-]{22})$/.exec(hash)?.[1]

export type Invite = { fullName: string; phoneNumber: string; department: { id: string; name: string } | null }

/** Đơn điền sẵn phần người mời đã biết. Ban không còn trong đợt thì để bạn ấy tự chọn. */
export const valuesFromInvite = ({ fullName, phoneNumber, department }: Invite, round: Pick<RecruitmentRound, 'departments'>): ApplyValues => ({
  ...EMPTY,
  applicantName: fullName,
  phoneNumber,
  department: department && round.departments.some(({ id }) => id === department.id) ? department.id : '',
})

const draftKey = (slug: string) => `apc-don-${slug}`

/** Giữ trong sessionStorage: tải lại trang hay điện thoại tự tắt tab để mở Zalo vẫn còn chữ, đóng tab thì hết. */
export function loadDraft(round: Pick<RecruitmentRound, 'slug' | 'departments' | 'allowUndecided'>, start = EMPTY): Draft {
  const blank: Draft = { key: crypto.randomUUID(), part: 1, values: start }
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey(round.slug)) ?? 'null') as Draft | null
    if (!saved) return blank
    const values = { ...EMPTY, ...saved.values }
    // Ban vừa bị bỏ khỏi đợt thì chọn lại.
    const known = values.department === UNDECIDED ? round.allowUndecided : round.departments.some(({ id }) => id === values.department)
    return known ? { ...saved, values } : { ...saved, part: 1, values: { ...values, department: '' } }
  } catch {
    return blank
  }
}

export function saveDraft(slug: string, draft: Draft) {
  try {
    sessionStorage.setItem(draftKey(slug), JSON.stringify(draft))
  } catch {
    // Trình duyệt chặn lưu thì vẫn điền và nộp được như thường.
  }
}

export function clearDraft(slug: string) {
  try {
    sessionStorage.removeItem(draftKey(slug))
  } catch {
    // như trên
  }
}
