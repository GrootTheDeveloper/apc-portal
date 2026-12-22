import { useId, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AsyncState } from '../../../components/AsyncState'
import { Breadcrumb } from '../../../components/Breadcrumb'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { Eyebrow } from '../../../components/Eyebrow'
import { PageHero } from '../../../components/PageHero'
import { FieldError } from '../../../components/FieldError'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api } from '../../../lib/api'
import { pathErrors } from '../../../lib/formErrors'
import { roundPhase } from '../roundPhase'
import { Seo } from '../../../components/Seo'
import type { RecruitmentQuestion, RecruitmentRound } from '../types'

export function RecruitmentApplyPage() {
  const { slug } = useParams<{ slug: string }>()
  const { data: round, loading, error, reload } = useApi<RecruitmentRound>(
    slug ? `/public/recruitment-rounds/${slug}` : null,
  )

   return (
    <>
      <Seo
        title={round ? `Nộp đơn: ${round.title}` : 'Nộp đơn ứng tuyển'}
        path={slug ? `/recruitment/${slug}/apply` : '/recruitment'}
        robots="noindex, nofollow"
      />
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {round && <RecruitmentApplyWizard round={round} />}
      </AsyncState>
    </>
  )
}

function RecruitmentApplyWizard({ round }: { round: RecruitmentRound }) {
  const phase = roundPhase(round)
  const isClosed = phase !== 'open'

  // Chống gửi trùng lặp (FLOW-04, STATE-01)
  const [idempotencyKey] = useState(() => crypto.randomUUID())

  // Trạng thái wizard: 1, 2, 3, 4 hoặc 'success'
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [submitting, setSubmitting] = useState(false)
  const errors = useFormErrors()
  const [createdProfileCode, setCreatedProfileCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  // Dữ liệu form
  const [applicantName, setApplicantName] = useState('')
  const [applicantEmail, setApplicantEmail] = useState('')
  const [studentId, setStudentId] = useState('')
  const [faculty, setFaculty] = useState('')
  const [major, setMajor] = useState('')
  const [cohort, setCohort] = useState('')

  const [desiredDepartmentId, setDesiredDepartmentId] = useState(round.departments[0]?.id ?? '')
  const [skills, setSkills] = useState('')
  const [experience, setExperience] = useState('')

  // Câu hỏi bổ sung (chỉ lấy các câu không bị ẩn)
  const visibleQuestions = round.questions?.filter((q) => !q.hidden) ?? []
  const [answers, setAnswers] = useState<Record<string, unknown>>({})

  // Đồng ý điều khoản
  const [consent, setConsent] = useState(false)

  // Đã điền gì đó mà chưa nộp xong: bấm Lùi, F5 hay bấm logo đều được hỏi lại.
  const typed = [applicantName, applicantEmail, studentId, faculty, major, cohort, skills, experience].some((value) => value.trim())
  useUnsaved((typed || Object.keys(answers).length > 0) && !createdProfileCode)

  // Kiểm tra hợp lệ bước 1 trước khi sang bước 2
  function handleNextStep1(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string[]> = {}
    if (!applicantName.trim()) errs.applicantName = ['Vui lòng nhập họ và tên']
    if (!applicantEmail.trim() || !applicantEmail.includes('@')) errs.applicantEmail = ['Email không hợp lệ']
    if (!studentId.trim()) errs.studentId = ['Vui lòng nhập MSSV']
    if (Object.keys(errs).length > 0) {
      errors.reject(errs)
      return
    }
    errors.reset()
    setStep(2)
  }

  // Kiểm tra hợp lệ bước 2 trước khi sang bước 3
  function handleNextStep2(e: FormEvent) {
    e.preventDefault()
    if (!desiredDepartmentId) {
      errors.reject({ desiredDepartmentId: ['Vui lòng chọn một ban bạn muốn gia nhập'] })
      return
    }
    errors.reset()
    if (visibleQuestions.length > 0) {
      setStep(3)
    } else {
      setStep(4)
    }
  }

  // Kiểm tra hợp lệ bước 3 trước khi sang bước 4
  function handleNextStep3(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string[]> = {}
    for (const q of visibleQuestions) {
      if (q.required) {
        const val = answers[q.id]
        if (!val || (Array.isArray(val) && val.length === 0) || (typeof val === 'string' && !val.trim())) {
          errs[`answers.${q.id}`] = ['Câu hỏi này là bắt buộc']
        }
      }
    }
    if (Object.keys(errs).length > 0) {
      errors.reject(errs)
      return
    }
    errors.reset()
    setStep(4)
  }

  // Gửi hồ sơ ứng tuyển
  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    errors.reset()

    if (!consent) {
      errors.reject({ consent: ['Bạn cần đồng ý với chính sách xử lý dữ liệu trước khi nộp'] })
      return
    }

    setSubmitting(true)
    try {
      const result = await api<{ profileCode: string }>(
        `/public/recruitment-rounds/${round.slug}/applications`,
        {
          method: 'POST',
          headers: {
            'idempotency-key': idempotencyKey,
          },
          body: {
            applicantName,
            applicantEmail,
            studentId,
            faculty: faculty || undefined,
            major: major || undefined,
            cohort: cohort || undefined,
            desiredDepartmentId: desiredDepartmentId || undefined,
            skills: skills || undefined,
            experience: experience || undefined,
            answers,
            consent,
          },
        },
      )
      setCreatedProfileCode(result.profileCode)
      
    } catch (err) {
      errors.fail(err, 'Đã có lỗi xảy ra khi nộp đơn. Vui lòng thử lại.')
      // Về bước đầu tiên có lỗi để người dùng sửa ô đó
      const keys = Object.keys(pathErrors(err))
      if (keys.some((key) => ['applicantName', 'applicantEmail', 'studentId', 'faculty', 'major', 'cohort'].includes(key))) setStep(1)
      else if (keys.some((key) => ['desiredDepartmentId', 'skills', 'experience'].includes(key))) setStep(2)
      else if (keys.some((key) => key.startsWith('answers'))) setStep(3)
    } finally {
      setSubmitting(false)
    }
  }

  function handleCopyCode() {
    if (createdProfileCode) {
      navigator.clipboard.writeText(createdProfileCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  // Màn hình thành công (hiển thị mã hồ sơ một lần)
  if (createdProfileCode) {
    return (
      <main className="min-h-[70vh]">
        <section className="px-4 py-16 md:px-8">
          <div data-rv className="mx-auto max-w-2xl rounded-[20px] bg-soft p-8 text-center md:p-12">
            <Eyebrow className="text-apc-blue">nộp đơn thành công</Eyebrow>
            <h1 className="mt-3 font-display text-3xl font-extrabold text-ink md:text-4xl">
              Đơn Ứng Tuyển Đã Được Ghi Nhận!
            </h1>
            <p className="mt-4 text-muted">
              Cảm ơn bạn <b>{applicantName}</b> đã quan tâm và ứng tuyển vào CLB APC. Email xác nhận đã được gửi tới <b>{applicantEmail}</b>.
            </p>

            {/* Khối mã hồ sơ: dùng mảng màu paper phẳng chuẩn DESIGN.md */}
            <div className="my-8 rounded-[20px] bg-paper p-6 text-center">
              <span className="font-code text-xs font-bold uppercase tracking-wider text-apc-red">
                Mã hồ sơ tra cứu của bạn
              </span>
              <div className="mt-2 font-code text-3xl font-black tracking-widest text-ink md:text-4xl">
                {createdProfileCode}
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 font-code text-xs font-bold text-paper transition hover:bg-apc-red"
              >
                {copied ? 'Đã sao chép vào bộ nhớ tạm' : 'Sao chép mã hồ sơ'}
              </button>
            </div>

            <div className="rounded-[20px] bg-paper p-5 text-left text-sm text-ink">
              <p className="font-display font-bold text-apc-red">Lưu ý quan trọng:</p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-muted">
                <li>Mã hồ sơ này chỉ hiển thị một lần duy nhất trên màn hình này.</li>
                <li>Bạn dùng mã này cùng email để theo dõi tiến độ hoặc rút đơn tại trang tra cứu.</li>
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link to="/recruitment/application-lookup" className={buttonClass('primary')}>
                Đến trang tra cứu hồ sơ →
              </Link>
              <Link to={`/recruitment/${round.slug}`} className={buttonClass('outline')}>
                Về trang đợt tuyển
              </Link>
            </div>
          </div>
        </section>
      </main>
    )
  }

  // Đợt đã đóng hoặc chưa mở
  if (isClosed) {
    return (
      <main className="min-h-[60vh]">
        <section className="px-4 py-16 md:px-8">
          <div data-rv className="mx-auto max-w-xl text-center">
            <Eyebrow className="text-apc-red">tuyển thành viên</Eyebrow>
            <h1 className="mt-4 font-display text-3xl font-extrabold text-ink">Đợt tuyển hiện không mở nhận đơn</h1>
            <p className="mt-3 text-muted">
              Đợt tuyển <b>{round.title}</b> hiện chưa đến hạn nhận đơn hoặc đã kết thúc thời gian nộp hồ sơ.
            </p>
            <div className="mt-8">
              <Link to={`/recruitment/${round.slug}`} className={buttonClass('outline')}>
                ← Quay lại chi tiết đợt tuyển
              </Link>
            </div>
          </div>
        </section>
      </main>
    )
  }

  return (
    <main>
      <PageHero
        tone="red"
        compact
        top={
          <Breadcrumb
            items={[
              { label: 'trang chủ', to: '/' },
              { label: 'tuyển thành viên', to: '/recruitment' },
              { label: round.title, to: `/recruitment/${round.slug}` },
              { label: 'nộp đơn' },
            ]}
          />
        }
        comment="hồ sơ gia nhập apc"
        title="Đơn Ứng Tuyển"
        lede={`Bạn đang ứng tuyển vào đợt "${round.title}". Vui lòng điền đầy đủ và chính xác các thông tin bên dưới.`}
      />

      <section className="px-4 py-12 md:px-8">
        <div className="mx-auto max-w-3xl">
          {/* Thanh chỉ báo bước */}
          <div data-rv className="mb-10 flex items-center justify-between border-b-2 border-ink pb-4">
            {[
              { num: 1, label: 'Thông tin cá nhân' },
              { num: 2, label: 'Nguyện vọng' },
              ...(visibleQuestions.length > 0 ? [{ num: 3, label: 'Câu hỏi bổ sung' }] : []),
              { num: 4, label: 'Xác nhận & Nộp' },
            ].map((s) => (
              <div
                key={s.num}
                className={`flex items-center gap-2 font-display text-sm font-bold md:text-base ${
                  step === s.num ? 'text-apc-red' : step > s.num ? 'text-ink' : 'text-muted opacity-50'
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
                    step === s.num
                      ? 'bg-apc-red text-paper'
                      : step > s.num
                      ? 'bg-ink text-paper'
                      : 'bg-soft text-muted'
                  }`}
                >
                  {s.num}
                </span>
                <span className="hidden sm:inline">{s.label}</span>
              </div>
            ))}
          </div>

          {/* Banner thông báo lỗi nếu có */}
          {errors.message && (
            <div role="alert" className="mb-6 rounded-xl border-2 border-apc-red bg-apc-red-pale/40 p-4 font-bold text-apc-red">
              {errors.message}
            </div>
          )}

          {/* ── BƯỚC 1: THÔNG TIN CÁ NHÂN & HỌC TẬP ── */}
          {step === 1 && (
            <form data-rv {...errors.form} noValidate onSubmit={handleNextStep1} className="space-y-6">
              <h2 className="font-display text-2xl font-extrabold text-ink">1. Thông tin cá nhân & học tập</h2>

              <div>
                <label htmlFor="apply-applicantName" className="block text-sm font-bold text-ink">Họ và tên *</label>
                <input
                  id="apply-applicantName"
                  name="applicantName"
                  aria-invalid={!!errors.fields.applicantName}
                  aria-describedby="apply-applicantName-error"
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className={`mt-1.5 w-full rounded-xl border-2 bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue ${
                    errors.fields.applicantName ? 'border-apc-red' : 'border-ink'
                  }`}
                />
                <div className="mt-2 empty:hidden">
                  <FieldError id="apply-applicantName-error" messages={errors.fields.applicantName} />
                </div>
              </div>

              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="apply-applicantEmail" className="block text-sm font-bold text-ink">Email liên hệ *</label>
                  <input
                    id="apply-applicantEmail"
                    name="applicantEmail"
                    aria-invalid={!!errors.fields.applicantEmail}
                    aria-describedby="apply-applicantEmail-error"
                    type="email"
                    required
                    value={applicantEmail}
                    onChange={(e) => setApplicantEmail(e.target.value)}
                    placeholder="nguyenvana@example.com"
                    className={`mt-1.5 w-full rounded-xl border-2 bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue ${
                      errors.fields.applicantEmail ? 'border-apc-red' : 'border-ink'
                    }`}
                  />
                  <div className="mt-2 empty:hidden">
                    <FieldError id="apply-applicantEmail-error" messages={errors.fields.applicantEmail} />
                  </div>
                </div>

                <div>
                  <label htmlFor="apply-studentId" className="block text-sm font-bold text-ink">Mã số sinh viên (MSSV) *</label>
                  <input
                    id="apply-studentId"
                    name="studentId"
                    aria-invalid={!!errors.fields.studentId}
                    aria-describedby="apply-studentId-error"
                    type="text"
                    required
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder="VD: 24010001"
                    className={`mt-1.5 w-full rounded-xl border-2 bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue ${
                      errors.fields.studentId ? 'border-apc-red' : 'border-ink'
                    }`}
                  />
                  <div className="mt-2 empty:hidden">
                    <FieldError id="apply-studentId-error" messages={errors.fields.studentId} />
                  </div>
                </div>
              </div>

              <div className="grid gap-6 sm:grid-cols-3">
                <div>
                  <label htmlFor="apply-faculty" className="block text-sm font-bold text-ink">Khoa</label>
                  <input
                    id="apply-faculty"
                    name="faculty"
                    aria-invalid={!!errors.fields.faculty}
                    aria-describedby="apply-faculty-error"
                    type="text"
                    value={faculty}
                    onChange={(e) => setFaculty(e.target.value)}
                    placeholder="Công nghệ thông tin"
                    className="mt-1.5 w-full rounded-xl border-2 border-ink bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue"
                  />
                  <div className="mt-2 empty:hidden">
                    <FieldError id="apply-faculty-error" messages={errors.fields.faculty} />
                  </div>
                </div>
                <div>
                  <label htmlFor="apply-major" className="block text-sm font-bold text-ink">Ngành học</label>
                  <input
                    id="apply-major"
                    name="major"
                    aria-invalid={!!errors.fields.major}
                    aria-describedby="apply-major-error"
                    type="text"
                    value={major}
                    onChange={(e) => setMajor(e.target.value)}
                    placeholder="Kỹ thuật phần mềm"
                    className="mt-1.5 w-full rounded-xl border-2 border-ink bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue"
                  />
                  <div className="mt-2 empty:hidden">
                    <FieldError id="apply-major-error" messages={errors.fields.major} />
                  </div>
                </div>
                <div>
                  <label htmlFor="apply-cohort" className="block text-sm font-bold text-ink">Niên khóa</label>
                  <input
                    id="apply-cohort"
                    name="cohort"
                    aria-invalid={!!errors.fields.cohort}
                    aria-describedby="apply-cohort-error"
                    type="text"
                    value={cohort}
                    onChange={(e) => setCohort(e.target.value)}
                    placeholder="K24"
                    className="mt-1.5 w-full rounded-xl border-2 border-ink bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue"
                  />
                  <div className="mt-2 empty:hidden">
                    <FieldError id="apply-cohort-error" messages={errors.fields.cohort} />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-4">
                <Button variant="primary">
                  Tiếp tục: Chọn ban ứng tuyển →
                </Button>
              </div>
            </form>
          )}

          {/* ── BƯỚC 2: NGUYỆN VỌNG & NĂNG LỰC ── */}
          {step === 2 && (
            <form data-rv {...errors.form} noValidate onSubmit={handleNextStep2} className="space-y-6">
              <h2 className="font-display text-2xl font-extrabold text-ink">2. Nguyện vọng & Năng lực</h2>

              <div>
                <label className="block text-sm font-bold text-ink">Ban bạn muốn gia nhập *</label>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {round.departments.map((dept) => (
                    <label
                      key={dept.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition ${
                        desiredDepartmentId === dept.id
                          ? 'border-apc-red bg-apc-red-pale/40'
                          : 'border-ink bg-paper hover:bg-soft'
                      }`}
                    >
                      <input
                        type="radio"
                        name="desiredDepartmentId"
                        aria-invalid={!!errors.fields.desiredDepartmentId}
                        value={dept.id}
                        checked={desiredDepartmentId === dept.id}
                        onChange={() => setDesiredDepartmentId(dept.id)}
                        className="mt-1 accent-red"
                      />
                      <div>
                        <span className="font-display font-bold text-ink">{dept.name}</span>
                        {dept.description && (
                          <p className="mt-1 text-xs text-muted leading-relaxed">{dept.description}</p>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
                <div className="mt-2 empty:hidden">
                  <FieldError messages={errors.fields.desiredDepartmentId} />
                </div>
              </div>

              <div>
                <label htmlFor="apply-skills" className="block text-sm font-bold text-ink">Kỹ năng hiện có</label>
                <textarea
                  id="apply-skills"
                  name="skills"
                  aria-invalid={!!errors.fields.skills}
                  aria-describedby="apply-skills-error"
                  rows={3}
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="VD: HTML/CSS, JavaScript, React, Git, Figma, giải quyết vấn đề..."
                  className="mt-1.5 w-full rounded-xl border-2 border-ink bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue"
                />
                <div className="mt-2 empty:hidden">
                  <FieldError id="apply-skills-error" messages={errors.fields.skills} />
                </div>
              </div>

              <div>
                <label htmlFor="apply-experience" className="block text-sm font-bold text-ink">Kinh nghiệm & Dự án đã làm (nếu có)</label>
                <textarea
                  id="apply-experience"
                  name="experience"
                  aria-invalid={!!errors.fields.experience}
                  aria-describedby="apply-experience-error"
                  rows={3}
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  placeholder="VD: Đã làm web đồ án cá nhân, tham gia CLB thời THPT..."
                  className="mt-1.5 w-full rounded-xl border-2 border-ink bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue"
                />
                <div className="mt-2 empty:hidden">
                  <FieldError id="apply-experience-error" messages={errors.fields.experience} />
                </div>
              </div>

              <div className="flex justify-between pt-4">
                <Button type="button"  variant="outline" onClick={() => setStep(1)}>
                  ← Quay lại
                </Button>
                <Button variant="primary">
                  {visibleQuestions.length > 0 ? 'Tiếp tục: Câu hỏi bổ sung →' : 'Tiếp tục: Xem lại & Nộp →'}
                </Button>
              </div>
            </form>
          )}

          {/* ── BƯỚC 3: CÂU HỎI BỔ SUNG CỦA ĐỢT ── */}
          {step === 3 && (
            <form data-rv {...errors.form} noValidate onSubmit={handleNextStep3} className="space-y-6">
              <h2 className="font-display text-2xl font-extrabold text-ink">3. Câu hỏi từ Ban Tuyển sinh</h2>

              <div className="space-y-6">
                {visibleQuestions.map((q) => (
                  <QuestionField
                    key={q.id}
                    question={q}
                    value={answers[q.id]}
                    onChange={(val) => {
                      setAnswers((prev) => ({ ...prev, [q.id]: val }))
                      errors.edited(`answers.${q.id}`)
                    }}
                    errors={errors.paths[`answers.${q.id}`]}
                  />
                ))}
              </div>

              <div className="flex justify-between pt-4">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  ← Quay lại
                </Button>
                <Button type="submit" variant="primary">
                  Tiếp tục: Xem lại & Nộp →
                </Button>
              </div>
            </form>
          )}

          {/* ── BƯỚC 4: XEM LẠI & ĐỒNG Ý CHÍNH SÁCH ── */}
          {step === 4 && (
            <form data-rv {...errors.form} noValidate onSubmit={handleSubmit} className="space-y-6">
              <h2 className="font-display text-2xl font-extrabold text-ink">4. Xem lại thông tin & Xác nhận nộp</h2>

              <div className="rounded-[20px] bg-soft p-6 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 text-sm">
                  <div>
                    <span className="font-bold text-muted">Họ và tên:</span>
                    <p className="font-bold text-ink">{applicantName}</p>
                  </div>
                  <div>
                    <span className="font-bold text-muted">Email liên hệ:</span>
                    <p className="font-bold text-ink">{applicantEmail}</p>
                  </div>
                  <div>
                    <span className="font-bold text-muted">MSSV:</span>
                    <p className="font-bold text-ink">{studentId}</p>
                  </div>
                  <div>
                    <span className="font-bold text-muted">Khoa / Ngành / Khóa:</span>
                    <p className="font-bold text-ink">
                      {[faculty, major, cohort].filter(Boolean).join(' - ') || 'Chưa điền'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-bold text-muted">Ban mong muốn gia nhập:</span>
                    <p className="font-bold text-apc-red">
                      {round.departments.find((d) => d.id === desiredDepartmentId)?.name}
                    </p>
                  </div>

                  {/* Kỹ năng hiện có */}
                  <div className="sm:col-span-2">
                    <span className="font-bold text-muted">Kỹ năng hiện có:</span>
                    <p className="font-body text-ink whitespace-pre-line">{skills.trim() || 'Chưa điền'}</p>
                  </div>

                  {/* Kinh nghiệm & Dự án */}
                  <div className="sm:col-span-2">
                    <span className="font-bold text-muted">Kinh nghiệm & Dự án:</span>
                    <p className="font-body text-ink whitespace-pre-line">{experience.trim() || 'Chưa điền'}</p>
                  </div>

                  {/* Câu hỏi bổ sung từ đợt tuyển */}
                  {visibleQuestions.length > 0 && (
                    <div className="border-t border-ink/10 pt-4 sm:col-span-2 space-y-3">
                      <p className="font-display font-bold text-ink">Câu hỏi bổ sung:</p>
                      {visibleQuestions.map((q) => {
                        const val = answers[q.id]
                        let displayVal = 'Chưa điền'
                        if (q.type === 'single_choice') {
                          displayVal =
                            q.options?.find((o) => o.id === val)?.label ??
                            (typeof val === 'string' && val.trim() ? val : 'Chưa điền')
                        } else if (q.type === 'multiple_choice') {
                          const arr = Array.isArray(val) ? (val as string[]) : []
                          const labels = arr.map((optId) => q.options?.find((o) => o.id === optId)?.label ?? optId)
                          displayVal = labels.length > 0 ? labels.join(', ') : 'Chưa điền'
                        } else if (typeof val === 'string' && val.trim()) {
                          displayVal = val.trim()
                        }

                        return (
                          <div key={q.id} className="text-sm">
                            <span className="font-bold text-muted">{q.label}:</span>
                            <p className="font-body text-ink whitespace-pre-line">{displayVal}</p>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-[20px] bg-soft p-5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    name="consent"
                    aria-invalid={!!errors.fields.consent}
                    aria-describedby="apply-consent-error"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-1 h-5 w-5 rounded accent-red"
                  />
                  <span className="text-sm leading-relaxed text-ink">
                    Tôi xác nhận các thông tin trên là chính xác và <b>đồng ý</b> cho phép CLB APC thu thập, lưu trữ và
                    xử lý dữ liệu cá nhân theo{' '}
                    <Link to="/privacy" target="_blank" className="font-bold text-apc-blue underline">
                      Chính sách bảo vệ dữ liệu cá nhân
                    </Link>{' '}
                    nhằm phục vụ công tác tuyển thành viên.
                  </span>
                </label>
                <div className="mt-2 empty:hidden">
                  <FieldError id="apply-consent-error" messages={errors.fields.consent} />
                </div>
              </div>

              <div className="flex justify-between pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setStep(visibleQuestions.length > 0 ? 3 : 2)}
                >
                  ← Sửa lại
                </Button>
                <Button type="submit" variant="primary" disabled={submitting}>
                  {submitting ? 'Đang gửi hồ sơ...' : 'Nộp Đơn Ứng Tuyển'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </section>
    </main>
  )
}

function QuestionField({
  question,
  value,
  onChange,
  errors,
}: {
  question: RecruitmentQuestion
  value: unknown
  onChange: (val: unknown) => void
  errors?: string[] | undefined
}) {
  const autoId = useId()
  const invalid = { 'aria-invalid': !!errors, 'aria-describedby': `${autoId}-error` }

  return (
    <div>
      <label htmlFor={autoId} className="block text-sm font-bold text-ink">
        {question.label} {question.required && <span className="text-apc-red">*</span>}
      </label>

      {question.type === 'short_text' && (
        <input
          id={autoId}
          {...invalid}
          type="text"
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-1.5 w-full rounded-xl border-2 bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue ${
            errors ? 'border-apc-red' : 'border-ink'
          }`}
        />
      )}

      {question.type === 'long_text' && (
        <textarea
          id={autoId}
          {...invalid}
          rows={3}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-1.5 w-full rounded-xl border-2 bg-paper px-4 py-3 font-body text-ink outline-none transition focus:border-apc-blue ${
            errors ? 'border-apc-red' : 'border-ink'
          }`}
        />
      )}

      {question.type === 'single_choice' && (
        <div className="mt-2 space-y-2">
          {question.options?.map((opt) => (
            <label key={opt.id} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
              <input
                type="radio"
                name={`q_${question.id}`}
                {...invalid}
                value={opt.id}
                checked={value === opt.id}
                onChange={() => onChange(opt.id)}
                className="accent-red"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      )}

      {question.type === 'multiple_choice' && (
        <div className="mt-2 space-y-2">
          {question.options?.map((opt) => {
            const arr = Array.isArray(value) ? (value as string[]) : []
            const isChecked = arr.includes(opt.id)
            return (
              <label key={opt.id} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  {...invalid}
                  checked={isChecked}
                  onChange={(e) => {
                    if (e.target.checked) onChange([...arr, opt.id])
                    else onChange(arr.filter((id) => id !== opt.id))
                  }}
                  className="accent-red"
                />
                <span>{opt.label}</span>
              </label>
            )
          })}
        </div>
      )}

      <div className="mt-2 empty:hidden">
        <FieldError id={`${autoId}-error`} messages={errors} />
      </div>
    </div>
  )
}