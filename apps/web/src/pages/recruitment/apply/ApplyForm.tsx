import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { ConsentBox } from '../../../components/ConsentBox'
import { FanpageLink } from '../../../components/FanpageLink'
import { FieldError } from '../../../components/FieldError'
import { Icon } from '../../../components/Icon'
import { QuestionField } from '../../../components/QuestionField'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { shortDate, useSiteContext } from '../../../layouts/siteData'
import { api, ApiError } from '../../../lib/api'
import { departmentLabel } from '../../../lib/documents'
import { fieldErrors } from '../../../lib/formErrors'
import { authLinkClass } from '../../auth/authClass'
import { FormAlert } from '../../auth/AuthScreen'
import { boxClass, FormField, Problem, SelectBox } from '../FormField'
import type { RecruitmentRound } from '../types'
import type { ApplyReceipt } from './ApplyDone'
import { answerErrors, type ApplyValues, clearDraft, cohortFromStudentId, cohortOptions, EMPTY, infoErrors, type Invite, loadDraft, MAJORS, OTHER_MAJOR, questionsFor, saveDraft, schoolEmailProblem, toBody, UNDECIDED, valuesFromInvite } from './applyData'
import { ApplyFrame } from './ApplyFrame'

const isDuplicate = (error: unknown) => error instanceof ApiError && error.status === 409 && error.data?.reason === 'duplicate'

type ApplyFormProps = {
  round: RecruitmentRound
  /** mở từ link mời còn dùng được */
  invite?: Invite & { token: string }
  /** vì sao link mời không dùng được nữa */
  deadInvite?: string
}

/** Đơn vào CLB, hai phần trên cùng một trang: thông tin của bạn, rồi câu hỏi. */
export function ApplyForm({ round, invite, deadInvite }: ApplyFormProps) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const fanpage = useSiteContext().about.data?.fanpage
  const [start] = useState(() => (invite ? valuesFromInvite(invite, round) : EMPTY))
  const [draft, setDraft] = useState(() => loadDraft(round, start))
  const [consent, setConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const [duplicate, setDuplicate] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const notice = useRef<HTMLDivElement>(null)
  const { part, values } = draft
  const questions = questionsFor(round, values)

  const email = values.applicantEmail.trim() ? schoolEmailProblem(values.applicantEmail) : null
  const errors = useFormErrors({ applicantEmail: email?.message })

  const dirty = JSON.stringify(values) !== JSON.stringify(start)
  useUnsaved(dirty && !sending)
  useEffect(() => {
    if (dirty) saveDraft(round.slug, draft)
  }, [round.slug, dirty, draft])
  // Rời trang (đã được hỏi) hoặc nộp xong thì bỏ bản đang dở; tải lại trang không chạy tới đây nên chữ vẫn còn.
  useEffect(() => () => clearDraft(round.slug), [round.slug])
  useEffect(() => {
    if (duplicate) notice.current?.focus()
  }, [duplicate])

  const set = (changes: Partial<ApplyValues>) => setDraft((current) => ({ ...current, values: { ...current.values, ...changes } }))
  const text = (name: 'applicantName' | 'applicantEmail' | 'phoneNumber' | 'otherMajor') => ({
    value: values[name],
    onChange: (event: { target: { value: string } }) => set({ [name]: event.target.value }),
  })

  const showPart = (next: 1 | 2) => setDraft((current) => ({ ...current, part: next }))
  /** Bấm Tiếp tục, Quay lại: lên đầu trang và đọc tiêu đề mới. */
  function goTo(next: 1 | 2) {
    errors.reset()
    setDuplicate(false)
    showPart(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
    title.current?.focus({ preventScroll: true })
  }

  /** Ô sai nằm ở phần 1 thì phải mở phần 1 trước, để con trỏ nhảy tới được. */
  function rejectInfo() {
    const wrong = infoErrors(values)
    if (Object.keys(wrong).length === 0) return false
    showPart(1)
    errors.reject(wrong)
    return true
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending || rejectInfo()) return
    if (part === 1) return goTo(2)
    const missing = answerErrors(questions, values.answers)
    if (Object.keys(missing).length > 0) return errors.reject(missing)

    setSending(true)
    setDuplicate(false)
    errors.reset()
    try {
      const receipt = await api<ApplyReceipt>(`/public/recruitment-rounds/${round.slug}/applications`, {
        body: { ...toBody(values, questions, consent), ...(invite ? { inviteToken: invite.token } : {}) },
        headers: { 'Idempotency-Key': draft.key },
      })
      // Giữ trong lịch sử của tab: tải lại trang vẫn thấy mã, bấm Lùi không quay về đơn đã gửi.
      navigate(pathname, { replace: true, state: { receipt } })
    } catch (caught) {
      setSending(false)
      if (isDuplicate(caught)) return setDuplicate(true)
      if (Object.keys(fieldErrors(caught)).some((name) => name !== 'answers' && name !== 'consent')) showPart(1)
      errors.fail(caught)
    }
  }

  const alert = errors.message && <FormAlert message={errors.message} />
  const { fields, paths } = errors

  return (
    <ApplyFrame
      top={part === 1 && <img src="/assets/home/photos/hero.jpg" alt="" width={1672} height={941} className="h-[150px] w-full object-cover object-[78%_78%] sm:h-[220px] lg:hidden" />}
    >
      <h1 ref={title} tabIndex={-1} className={`text-balance font-display font-extrabold leading-[1.05] outline-none lg:text-[34px] ${part === 1 ? 'max-w-[250px] text-[34px] sm:max-w-none' : '-mt-3 text-[30px] lg:mt-0'}`}>
        {part === 1 ? 'Gia nhập APC cùng tụi mình' : 'Kể tụi mình nghe đôi chút về bạn'}
      </h1>
      {part === 1 && (
        <p className="mt-1 font-bold">
          {round.title}, nhận đơn tới {shortDate(round.closesAt)}
        </p>
      )}
      <div aria-hidden className="mb-2 mt-3.5 h-[9px] overflow-hidden rounded-full bg-soft">
        <div className={`flex h-full overflow-hidden rounded-full transition-[width] duration-300 ${part === 1 ? 'w-1/2' : 'w-full'}`}>
          <span className="flex-1 bg-apc-red" />
          <span className="flex-1 bg-apc-gold" />
          <span className="flex-1 bg-apc-blue" />
        </div>
      </div>
      <p className="mb-[18px] text-muted">{part === 1 ? 'Phần 1/2: Giới thiệu về bạn. Điền đơn mất khoảng 3 phút.' : 'Phần 2/2: Bạn cứ chia sẻ thoải mái nhé, không có câu trả lời nào đúng hay sai đâu.'}</p>

      <form {...errors.form} noValidate aria-busy={sending} onSubmit={submit}>
        {/* Cả hai phần luôn nằm trong trang, chỉ ẩn đi, để lỗi máy chủ trả về nhảy đúng ô. */}
        <div hidden={part !== 1}>
          <div className="grid gap-[17px]">
            {part === 1 && alert}
            {invite && (
              <p className="flex gap-2.5 rounded-xl bg-apc-blue-pale px-3.5 py-3">
                <Icon name="waving_hand" className="mt-0.5 text-[22px] text-apc-blue" />
                <span>
                  <b className="block">Tụi mình mời bạn phỏng vấn vào {invite.department ? departmentLabel(invite.department.name) : 'CLB'}</b>
                  Tụi mình đã điền sẵn vài ô, bạn xem lại và điền nốt giúp nhé. Bạn gửi đơn xong, tụi mình sẽ hẹn giờ phỏng vấn với bạn.
                </span>
              </p>
            )}
            {deadInvite && <p className="rounded-xl bg-apc-gold-pale px-3.5 py-3 font-bold text-[#6b4700]">{deadInvite} Nếu chưa gửi, bạn vẫn có thể nộp đơn ở dưới đây.</p>}
            <FormField label="Họ và tên" errors={fields.applicantName}>
              {(field) => <input {...field} {...text('applicantName')} name="applicantName" autoComplete="name" maxLength={100} className={boxClass} />}
            </FormField>
            <FormField
              label="Email sinh viên UMT"
              hint="Để tụi mình liên lạc và để bạn đăng nhập sau này"
              errors={fields.applicantEmail}
              problem={
                email?.fix && (
                  <button
                    type="button"
                    className="relative min-h-6 text-left after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] hover:underline"
                    onClick={() => {
                      set({ applicantEmail: email.fix! })
                      errors.edited('applicantEmail')
                    }}
                  >
                    {email.message} Bấm để sửa
                  </button>
                )
              }
            >
              {(field) => <input {...field} {...text('applicantEmail')} name="applicantEmail" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} className={boxClass} />}
            </FormField>
            <div className="grid grid-cols-[1.15fr_1fr] items-start gap-2.5">
              <FormField label="Mã số sinh viên" errors={fields.studentId}>
                {(field) => (
                  <input
                    {...field}
                    name="studentId"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={20}
                    className={boxClass}
                    value={values.studentId}
                    onChange={(event) => {
                      const studentId = event.target.value
                      const guess = cohortFromStudentId(studentId)
                      // Chỉ thay khóa đang trống hoặc do tự điền; bạn ấy đã tự chọn thì để yên.
                      const auto = !values.cohort || values.cohort === cohortFromStudentId(values.studentId)
                      set({ studentId, ...(auto ? { cohort: guess } : {}) })
                      if (auto && guess) errors.edited('cohort')
                    }}
                  />
                )}
              </FormField>
              <FormField label="Khóa" errors={fields.cohort} note={!!values.cohort && values.cohort === cohortFromStudentId(values.studentId) && 'tự điền theo MSSV'}>
                {(field) => <SelectBox {...field} name="cohort" options={cohortOptions()} value={values.cohort} onChange={(event) => set({ cohort: event.target.value })} />}
              </FormField>
            </div>
            <FormField label="Ngành" errors={values.major === OTHER_MAJOR ? undefined : fields.major}>
              {(field) => <SelectBox {...field} name="major" options={[...MAJORS, OTHER_MAJOR]} value={values.major} onChange={(event) => set({ major: event.target.value })} />}
            </FormField>
            {values.major === OTHER_MAJOR && (
              <FormField label="Tên ngành của bạn" errors={fields.major}>
                {(field) => <input {...field} {...text('otherMajor')} name="major" maxLength={100} className={boxClass} />}
              </FormField>
            )}
            <FormField label="Số Zalo" hint="Để hẹn phỏng vấn và báo kết quả cho bạn nhanh hơn" errors={fields.phoneNumber}>
              {(field) => <input {...field} {...text('phoneNumber')} name="phoneNumber" type="tel" autoComplete="tel" maxLength={30} className={boxClass} />}
            </FormField>
            <DepartmentChoice round={round} value={values.department} errors={fields.desiredDepartmentId} onChange={(department) => set({ department })} />
          </div>
        </div>

        <div hidden={part !== 2}>
          <div className="grid gap-5">
            {part === 2 && alert}
            {duplicate && (
              <div ref={notice} role="alert" tabIndex={-1} className="flex gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3 outline-none">
                <Icon name="error" className="mt-0.5 text-[22px] text-apc-red-deep" />
                <p>
                  <b className="block text-apc-red-deep">Không tạo thêm đơn mới</b>
                  Nếu đã nộp, bạn có thể chọn{' '}
                  <Link to="/lookup" target="_blank" className={authLinkClass}>
                    Xem lại đơn, vé
                  </Link>{' '}
                  hoặc <FanpageLink url={fanpage} className={authLinkClass}>nhắn fanpage</FanpageLink>.
                </p>
              </div>
            )}
            {questions.map((question) => (
              <QuestionField
                key={question.id}
                question={question}
                value={values.answers[question.id]}
                errors={paths[`answers.${question.id}`]}
                note={question.departmentId && `Câu hỏi riêng của ${departmentLabel(round.departments.find(({ id }) => id === question.departmentId)?.name ?? '')}`}
                onChange={(answer) => {
                  set({ answers: { ...values.answers, [question.id]: answer } })
                  errors.edited(`answers.${question.id}`)
                }}
              />
            ))}
          </div>
          <p className="mx-0.5 mb-2.5 mt-3 text-[14.5px] text-muted [overflow-wrap:anywhere]">
            Tụi mình sẽ gửi thông báo qua Zalo {values.phoneNumber.trim()} và email {values.applicantEmail.trim()}.{' '}
            <button type="button" className={`${authLinkClass} relative min-h-6 after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']`} onClick={() => goTo(1)}>
              Sửa<span className="sr-only"> số Zalo và email</span>
            </button>
          </p>
          <ConsentBox
            keep="tên, MSSV, khóa, ngành, email, Zalo và câu trả lời"
            purpose="xét đơn và liên hệ với bạn"
            remove="sau 12 tháng, hoặc khi bạn yêu cầu xóa"
            checked={consent}
            invalid={!!fields.consent}
            onChange={setConsent}
          />
        </div>

        {part === 1 ? (
          <Button type="submit" className="mb-1 mt-6 w-full">
            Tiếp tục
          </Button>
        ) : (
          <>
            <div className="mb-1 mt-[22px] flex gap-2.5">
              <Button type="button" variant="outline" className="!px-5" disabled={sending} onClick={() => goTo(1)}>
                Quay lại
              </Button>
              <Button type="submit" className="flex-1 disabled:!bg-[#DDE4EE] disabled:!text-muted disabled:!opacity-100 disabled:!shadow-none" disabled={!consent || sending} aria-describedby={consent ? undefined : 'can-dong-y'}>
                {sending ? 'Đang gửi…' : 'Gửi đơn'}
              </Button>
            </div>
            {!consent && (
              <p id="can-dong-y" className="mt-2 text-center text-[14.5px] text-muted">
                Bạn đánh dấu ô đồng ý để bấm được nút Gửi nhé.
              </p>
            )}
          </>
        )}
      </form>
    </ApplyFrame>
  )
}

type DepartmentChoiceProps = { round: RecruitmentRound; value: string; errors: readonly string[] | undefined; onChange: (id: string) => void }

function DepartmentChoice({ round, value, errors, onChange }: DepartmentChoiceProps) {
  const options: { id: string; name: string; text: ReactNode }[] = round.departments.map(({ id, name, description }) => ({ id, name: name.replace(/^Ban /, ''), text: description }))
  if (round.allowUndecided) options.push({ id: UNDECIDED, name: 'Mình chưa rõ', text: 'Bạn cứ nộp đơn, tụi mình sẽ giúp bạn chọn ban sau' })
  return (
    <fieldset className="min-w-0">
      <legend className="mb-[7px] font-extrabold">Bạn muốn vào ban nào?</legend>
      <div className="grid gap-[7px]">
        {options.map((option) => {
          const checked = option.id === value
          return (
            <label
              key={option.id}
              className={`flex min-h-[58px] cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue ${checked ? 'bg-apc-blue text-paper' : 'bg-soft hover:bg-apc-blue-pale'}`}
            >
              <input type="radio" name="desiredDepartmentId" checked={checked} aria-invalid={!!errors} aria-describedby={errors && 'loi-ban'} onChange={() => onChange(option.id)} className="h-5 w-5 shrink-0 accent-[#F0A202] outline-none" />
              <span className="min-w-0">
                <b className="block font-extrabold leading-tight">{option.name}</b>
                {option.text && <span className={`block text-[14.5px] ${checked ? '' : 'text-muted'}`}>{option.text}</span>}
              </span>
            </label>
          )
        })}
      </div>
      {errors && (
        <Problem id="loi-ban" icon={false}>
          <FieldError messages={errors} />
        </Problem>
      )}
    </fieldset>
  )
}
