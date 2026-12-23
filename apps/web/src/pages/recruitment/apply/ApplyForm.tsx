import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { ConsentBox } from '../../../components/ConsentBox'
import { FanpageLink } from '../../../components/FanpageLink'
import { FieldError } from '../../../components/FieldError'
import { choiceClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { QuestionField } from '../../../components/QuestionField'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { type LeaveText, useUnsaved } from '../../../hooks/useUnsaved'
import { shortDate, timeLeft, useSiteContext } from '../../../layouts/siteData'
import { api, ApiError } from '../../../lib/api'
import { departmentLabel } from '../../../lib/documents'
import { fieldErrors } from '../../../lib/formErrors'
import { showResult } from '../../../lib/showResult'
import { authLinkClass } from '../../auth/authClass'
import { FormAlert } from '../../auth/AuthScreen'
import { WithLookupLink } from '../../events/register/WithLookupLink'
import { boxClass, FormField, Problem, SelectBox } from '../FormField'
import { roundSteps } from '../roundSteps'
import type { RecruitmentRound } from '../types'
import type { ApplyReceipt } from './ApplyDone'
import { answerErrors, type ApplyValues, clearDraft, cohortFromStudentId, cohortOptions, EMPTY, infoErrors, type Invite, loadDraft, MAJORS, OTHER_MAJOR, questionsFor, saveDraft, schoolEmailProblem, toBody, UNDECIDED, valuesFromInvite } from './applyData'
import { ApplyFrame } from './ApplyFrame'

const isDuplicate = (error: unknown) => error instanceof ApiError && error.status === 409 && error.data?.reason === 'duplicate'

const LEAVE: LeaveText = { title: 'Đơn của bạn chưa gửi', text: 'Nếu bạn rời trang bây giờ, những gì vừa điền sẽ mất.', leave: 'Rời trang', stay: 'Điền tiếp' }
const LEAVE_SENDING: LeaveText = { ...LEAVE, title: 'Đơn của bạn đang gửi', text: 'Nếu rời trang bây giờ, bạn có thể chưa kịp thấy mã đơn.', stay: 'Chờ gửi xong' }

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
  // Đang gửi vẫn hỏi: rời trang lúc này mà lần gửi hỏng thì mất cả đơn. Gửi xong ở nguyên đường dẫn nên không bị hỏi.
  useUnsaved(dirty, undefined, sending ? LEAVE_SENDING : LEAVE)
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
      showResult(navigate, pathname, { receipt }, { text: 'Tụi mình đã nhận đơn của bạn rồi nhé.', label: 'Xem đơn' })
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
    <ApplyFrame aside={<RoundAside round={round} fanpage={fanpage} />} back={{ to: `/recruitment/${round.slug}`, label: 'Gia nhập APC' }}>
      <p className="mb-1.5 text-[15px] font-bold text-muted">Bước {part}/2</p>
      <h1 ref={title} tabIndex={-1} className="font-display text-[32px] font-extrabold leading-[1.1] outline-none lg:text-[36px]">
        {part === 1 ? 'Đơn gia nhập APC' : 'Vài câu hỏi cho bạn'}
      </h1>
      <p className="mt-1.5 text-muted">
        {part === 1 ? (
          <>
            Bạn điền mất khoảng 3 phút thôi.<span className="lg:hidden"> Nhận đơn tới {shortDate(round.closesAt)}.</span>
          </>
        ) : (
          'Bạn trả lời ngắn thôi cũng được, cứ viết thoải mái.'
        )}
      </p>
      <div aria-hidden className="mb-8 mt-5 grid grid-cols-2 gap-1.5">
        <span className="h-1 rounded-full bg-apc-red" />
        <span className={`h-1 rounded-full transition-colors duration-300 ${part === 2 ? 'bg-apc-red' : 'bg-outline-variant'}`} />
      </div>

      <form {...errors.form} noValidate aria-busy={sending} onSubmit={submit}>
        {/* Cả hai phần luôn nằm trong trang, chỉ ẩn đi, để lỗi máy chủ trả về nhảy đúng ô. */}
        <div hidden={part !== 1}>
          <div className="grid gap-5">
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
            {deadInvite && <p className="rounded-xl bg-apc-gold-pale px-3.5 py-3 font-bold text-[#6b4700]"><WithLookupLink message={deadInvite} /> Nếu chưa gửi, bạn vẫn có thể nộp đơn ở dưới đây.</p>}
            <GroupTitle>Về bạn</GroupTitle>
            <FormField label="Họ và tên" errors={fields.applicantName}>
              {(field) => <input {...field} {...text('applicantName')} name="applicantName" autoComplete="name" maxLength={100} className={boxClass} />}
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
            <GroupTitle>Liên hệ</GroupTitle>
            <FormField
              label="Email sinh viên UMT"
              hint="Vào CLB rồi bạn đăng nhập bằng email này."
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
            <FormField label="Số Zalo" hint="Để tụi mình hẹn phỏng vấn và báo kết quả cho bạn." errors={fields.phoneNumber}>
              {(field) => <input {...field} {...text('phoneNumber')} name="phoneNumber" type="tel" autoComplete="tel" maxLength={30} className={boxClass} />}
            </FormField>
            <GroupTitle>Ban muốn vào</GroupTitle>
            <DepartmentChoice round={round} value={values.department} errors={fields.desiredDepartmentId} onChange={(department) => set({ department })} />
          </div>
        </div>

        <div hidden={part !== 2}>
          <div className="grid gap-7">
            {part === 2 && alert}
            {duplicate && (
              <div ref={notice} role="alert" tabIndex={-1} className="flex gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3 outline-none">
                <Icon name="error" className="mt-0.5 text-[22px] text-apc-red-deep" />
                <p>
                  <b className="block text-apc-red-deep">Không tạo thêm đơn mới</b>
                  Có thể bạn đã nộp đơn trong đợt này rồi. Bạn dùng mã đơn và email để mở lại ở{' '}
                  <Link to="/lookup" target="_blank" className={authLinkClass}>
                    Xem lại đơn, vé
                  </Link>
                  . Nếu bạn mất mã hoặc chưa nộp lần nào, bạn <FanpageLink url={fanpage} className={authLinkClass}>nhắn fanpage</FanpageLink> giúp tụi mình nhé.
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
          <p className="mb-3 mt-7 text-[14.5px] text-muted [overflow-wrap:anywhere]">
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
          <Button type="submit" className="mt-9 w-full sm:w-auto sm:min-w-[180px]">
            Tiếp tục
          </Button>
        ) : (
          <>
            <div className="mt-7 flex gap-2.5">
              <Button type="button" variant="outline" className="!px-5" disabled={sending} onClick={() => goTo(1)}>
                Quay lại
              </Button>
              <Button type="submit" className="flex-1 sm:min-w-[180px] sm:flex-none disabled:!bg-[#DDE4EE] disabled:!text-muted disabled:!opacity-100 disabled:!shadow-none" disabled={!consent || sending} aria-describedby={consent ? undefined : 'can-dong-y'}>
                {sending ? 'Đang gửi…' : 'Gửi đơn'}
              </Button>
            </div>
            {!consent && (
              <p id="can-dong-y" className="mt-2.5 text-[14.5px] text-muted">
                Bạn đánh dấu ô đồng ý ở trên để bấm được nút Gửi.
              </p>
            )}
          </>
        )}
      </form>
    </ApplyFrame>
  )
}

/** Đầu một nhóm ô: chữ đậm trên một vạch mảnh. */
const GroupTitle = ({ children }: { children: ReactNode }) => <h2 className="mt-4 border-b border-outline-variant pb-2 font-display text-[21px] font-bold leading-tight first:mt-0">{children}</h2>

/** Cột trái ở máy tính: đợt tuyển nào, hạn nộp, các bước sau khi nộp. */
function RoundAside({ round, fanpage }: { round: RecruitmentRound; fanpage: string | undefined }) {
  return (
    <div className="sticky top-10">
      <p className="font-display text-[21px] font-bold leading-tight">{round.title}</p>
      <p className="mt-1 text-muted">
        Hạn nộp {shortDate(round.closesAt)}, {timeLeft(round.closesAt)}
      </p>
      <ol className="mt-6 border-t border-outline-variant pt-6">
        {roundSteps(round).map((step, index, all) => (
          <li key={step.title} className="relative flex gap-3.5 pb-6 last:pb-0">
            {index < all.length - 1 && <span aria-hidden className="absolute bottom-0 left-[13px] top-7 w-0.5 bg-outline-variant" />}
            <span aria-hidden className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[14px] font-extrabold ${index === 0 ? 'bg-apc-red text-paper' : 'bg-soft text-muted'}`}>
              {index + 1}
            </span>
            <span className="min-w-0">
              <b className="block font-extrabold">{step.title}</b>
              <span className="block text-[15px] leading-snug text-muted">{index === 0 ? 'Bạn đang ở bước này' : step.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-7 border-t border-outline-variant pt-5 text-[15px]">
        Có gì chưa rõ thì bạn hỏi tụi mình: <FanpageLink url={fanpage} className={authLinkClass} />
      </p>
    </div>
  )
}

type DepartmentChoiceProps = { round: RecruitmentRound; value: string; errors: readonly string[] | undefined; onChange: (id: string) => void }

function DepartmentChoice({ round, value, errors, onChange }: DepartmentChoiceProps) {
  const options: { id: string; name: string; text: ReactNode }[] = round.departments.map(({ id, name, description }) => ({ id, name: name.replace(/^Ban /, ''), text: description }))
  if (round.allowUndecided) options.push({ id: UNDECIDED, name: 'Mình chưa rõ', text: 'Không sao, tụi mình sẽ giúp bạn chọn sau.' })
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Bạn muốn vào ban nào?</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {options.map((option) => (
          <label key={option.id} className={`${choiceClass(option.id === value)} items-start !py-3 sm:last:odd:col-span-2`}>
            <input type="radio" name="desiredDepartmentId" checked={option.id === value} aria-invalid={!!errors} aria-describedby={errors && 'loi-ban'} onChange={() => onChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-apc-blue outline-none" />
            <span className="min-w-0">
              <b className="block font-extrabold leading-snug">{option.name}</b>
              {option.text && <span className="block text-[14.5px] leading-snug text-muted">{option.text}</span>}
            </span>
          </label>
        ))}
      </div>
      {errors && (
        <Problem id="loi-ban" icon={false}>
          <FieldError messages={errors} />
        </Problem>
      )}
    </fieldset>
  )
}
