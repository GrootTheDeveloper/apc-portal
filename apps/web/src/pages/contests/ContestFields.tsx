import { boxClass, FormField, SelectBox } from '../recruitment/FormField'
import { cohortFromStudentId, cohortOptions, schoolEmailProblem } from '../recruitment/apply/applyData'
import { type ContestValues, FACULTIES, OTHER_FACULTY, withStudentId } from './contestForm'

type Props = {
  values: ContestValues
  onChange: (values: ContestValues) => void
  fields: Record<string, string[]>
  /** ô vừa được điền hộ, để lỗi cũ của ô đó biến mất */
  onEdited: (...names: string[]) => void
  /** form sửa không đổi được email */
  withEmail?: boolean
}

/** Các ô của thí sinh, dùng chung cho đăng ký mới và sửa. */
export function ContestFields({ values, onChange, fields, onEdited, withEmail = false }: Props) {
  const text = (name: keyof ContestValues) => ({ name, value: values[name], className: boxClass, onChange: (event: { target: { value: string } }) => onChange({ ...values, [name]: event.target.value }) })
  const email = fields.email ? schoolEmailProblem(values.email) : null
  return (
    <>
      <FormField label="Họ và tên" errors={fields.fullName}>
        {(field) => <input {...field} {...text('fullName')} autoComplete="name" maxLength={100} />}
      </FormField>
      <div className="grid grid-cols-[1.15fr_1fr] items-start gap-2.5">
        <FormField label="MSSV" errors={fields.studentId}>
          {(field) => (
            <input
              {...field}
              {...text('studentId')}
              autoComplete="off"
              spellCheck={false}
              maxLength={20}
              onChange={(event) => {
                const next = withStudentId(values, event.target.value)
                onChange(next)
                if (next.cohort) onEdited('cohort')
              }}
            />
          )}
        </FormField>
        <FormField label="Khóa" errors={fields.cohort} note={withEmail && !!values.cohort && values.cohort === cohortFromStudentId(values.studentId) && 'tự điền theo MSSV'}>
          {(field) => <SelectBox {...field} name="cohort" options={cohortOptions()} value={values.cohort} onChange={(event) => onChange({ ...values, cohort: event.target.value })} />}
        </FormField>
      </div>
      <FormField label="Khoa" errors={values.faculty === OTHER_FACULTY ? undefined : fields.faculty}>
        {(field) => <SelectBox {...field} name="faculty" options={[...FACULTIES, OTHER_FACULTY]} value={values.faculty} onChange={(event) => onChange({ ...values, faculty: event.target.value })} />}
      </FormField>
      {values.faculty === OTHER_FACULTY && (
        <FormField label="Tên khoa của bạn" errors={fields.faculty}>
          {(field) => <input {...field} {...text('otherFaculty')} name="faculty" maxLength={100} />}
        </FormField>
      )}
      {withEmail && (
        <FormField
          label="Email sinh viên UMT"
          hint="Bạn sẽ dùng email này để xem lại hoặc hủy đăng ký."
          errors={fields.email}
          problem={
            email?.fix && (
              <button
                type="button"
                className="min-h-6 text-left hover:underline"
                onClick={() => {
                  onChange({ ...values, email: email.fix! })
                  onEdited('email')
                }}
              >
                {email.message} Bấm để sửa
              </button>
            )
          }
        >
          {(field) => <input {...field} {...text('email')} type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={120} />}
        </FormField>
      )}
      <FormField label="Số Zalo" errors={fields.phoneNumber}>
        {(field) => <input {...field} {...text('phoneNumber')} type="tel" autoComplete="tel" maxLength={30} />}
      </FormField>
      <FormField label="Tài khoản UMTOJ" optional errors={fields.judgeAccount}>
        {(field) => <input {...field} {...text('judgeAccount')} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} placeholder="Nếu chưa có, bạn để trống" />}
      </FormField>
    </>
  )
}
