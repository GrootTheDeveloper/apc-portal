import { type FormEvent, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { MyProfileContext } from '../../../layouts/myProfile'
import { api } from '../../../lib/api'

type Help = 'TALK' | 'MENTOR' | 'JUDGE'
type Alumni = {
  answeredAt: string | null
  keep: boolean
  helpWith: Help[]
  contactEmail: string | null
  currentJob: string | null
  currentCity: string | null
  showOnWeb: boolean
}

const HELPS: { value: Help; icon: string; label: string; short: string }[] = [
  { value: 'TALK', icon: 'mic', label: 'Nói chuyện với đàn em', short: 'Nói chuyện' },
  { value: 'MENTOR', icon: 'handshake', label: 'Kèm dự án', short: 'Kèm dự án' },
  { value: 'JUDGE', icon: 'gavel', label: 'Làm giám khảo', short: 'Làm giám khảo' },
]

const CERTIFICATES = '/portal/journey?tab=certificates'
const H1 = 'font-display font-extrabold leading-[1.05] outline-none [text-wrap:balance]'
const KEY = 'w-full !min-h-[50px] !rounded-xl !text-[17px] !shadow-[0_4px_0_#9A2A16]'

/** Trang của cựu thành viên (MEM-13): hỏi vài câu khi ra trường, sau đó là lối vào các buổi cũ và giấy của mình. */
export function AlumniPage() {
  const { data, loading, error, reload } = useApi<Alumni>('/portal/me/alumni')
  return (
    <main className="mx-auto max-w-[440px]">
      <AsyncState loading={loading} skeleton="record" error={error} empty={!data} onRetry={reload}>
        {data && <Answers initial={data} />}
      </AsyncState>
    </main>
  )
}

function Answers({ initial }: { initial: Alumni }) {
  const { user } = useAuth()
  const [saved, setSaved] = useState(initial)
  const [step, setStep] = useState<'ask' | 'contact' | 'done'>(initial.answeredAt ? 'done' : 'ask')
  const [form, setForm] = useState(() => toForm(initial))
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()
  const title = useRef<HTMLHeadingElement>(null)
  const firstStep = useRef(step)
  useUnsaved(step !== 'done' && !pending && JSON.stringify(form) !== JSON.stringify(toForm(saved)))

  // Sang bước khác thì lên đầu trang, con trỏ về tiêu đề để trình đọc màn hình đọc bước mới.
  useEffect(() => {
    if (firstStep.current === step) return
    firstStep.current = step
    window.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [step])

  const set = (changes: Partial<Form>) => setForm((current) => ({ ...current, ...changes }))
  const name = user?.fullName.trim().split(/\s+/).at(-1)

  async function send() {
    if (pending) return
    setPending(true)
    errors.reset()
    try {
      const { keep, ...answers } = form
      const next = await api<Alumni>('/portal/me/alumni', { body: keep ? form : { keep } })
      setSaved(next)
      // Không giữ liên lạc thì những gì đã kể cũng được bỏ, sửa lại sẽ bắt đầu từ ô trống.
      setForm(keep ? { keep, ...answers } : toForm(next))
      setStep('done')
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa lưu được câu trả lời, bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }
  const alert = errors.message && (
    <p role="alert" className="mt-3 rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
      {errors.message}
    </p>
  )

  if (step === 'ask')
    return (
      <>
        <section className="overflow-hidden rounded-3xl bg-ink px-[18px] pt-3.5 text-center text-paper">
          <h1 ref={title} tabIndex={-1} className={`${H1} mx-auto max-w-[250px] text-[32px]`}>
            Bạn ra trường rồi à, {name}?
          </h1>
          <p>Chúc mừng bạn thật nhiều. Tụi mình muốn hỏi bạn vài câu thôi.</p>
          <img src="/assets/mascot/nhom_chung.webp" alt="" width={727} height={640} className="mx-auto -mb-1.5 mt-1.5 h-[122px] w-auto" />
        </section>
        <div className="mt-3 grid gap-2.5">
          <Question title="Giữ liên lạc nhé?">
            <div className="grid grid-cols-2 gap-2">
              {[true, false].map((keep) => (
                <button
                  key={String(keep)}
                  type="button"
                  aria-pressed={form.keep === keep}
                  disabled={pending}
                  onClick={() => set({ keep })}
                  className={`min-h-[52px] rounded-[13px] px-2 text-[16px] font-extrabold ${form.keep === keep ? 'bg-apc-blue text-paper' : 'bg-paper hover:bg-apc-blue-pale'}`}
                >
                  {keep ? 'Giữ liên lạc' : 'Không, cảm ơn'}
                </button>
              ))}
            </div>
          </Question>
          {form.keep && (
            <Question title="Khi rảnh bạn muốn giúp gì?">
              <div className="grid gap-[7px]">
                {HELPS.map(({ value, icon, label }) => {
                  const checked = form.helpWith.includes(value)
                  return (
                    <label
                      key={value}
                      className={`flex min-h-[46px] cursor-pointer items-center gap-[11px] rounded-[13px] px-[13px] font-extrabold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue ${checked ? 'bg-apc-blue text-paper' : 'bg-paper'}`}
                    >
                      <Icon name={icon} />
                      <span className="flex-1">{label}</span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => set({ helpWith: checked ? form.helpWith.filter((item) => item !== value) : [...form.helpWith, value] })}
                        className="size-[22px] accent-apc-gold"
                      />
                    </label>
                  )
                })}
              </div>
            </Question>
          )}
        </div>
        {alert}
        <Button type="button" disabled={pending} className={`${KEY} mt-3.5`} onClick={() => (form.keep ? setStep('contact') : void send())}>
          {pending ? 'Đang lưu…' : 'Tiếp tục'}
        </Button>
      </>
    )

  if (step === 'contact')
    return (
      <>
        <button type="button" disabled={pending} onClick={() => setStep('ask')} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue">
          <Icon name="arrow_back" className="text-[20px]" />
          Quay lại
        </button>
        <div className="mb-4 mt-1.5 flex items-center gap-3.5">
          <Portrait />
          <div className="min-w-0">
            <h1 ref={title} tabIndex={-1} className={`${H1} text-[30px]`}>
              Tụi mình tìm bạn ở đâu?
            </h1>
            <p className="text-muted">Email trường sau này sẽ không còn dùng được nữa.</p>
          </div>
        </div>
        <form
          {...errors.form}
          noValidate
          aria-busy={pending}
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void send()
          }}
        >
          <div className="grid gap-4">
            <div>
              <Field name="contactEmail" label="Email cá nhân" errors={errors.fields.contactEmail}>
                {(field) => <input {...field} type="email" autoComplete="email" maxLength={254} value={form.contactEmail} onChange={(event) => set({ contactEmail: event.target.value })} />}
              </Field>
              <p className="mt-2.5 flex items-start gap-[9px] font-bold">
                <Icon name="login" className="mt-0.5 text-[21px] text-apc-blue" />
                <span className="min-w-0 [overflow-wrap:anywhere]">Bạn vẫn đăng nhập bằng {user?.email} như cũ nhé</span>
              </p>
            </div>
            <Field name="currentJob" label="Hiện tại bạn đang làm gì?" errors={errors.fields.currentJob}>
              {(field) => <input {...field} autoComplete="organization-title" maxLength={120} value={form.currentJob} onChange={(event) => set({ currentJob: event.target.value })} />}
            </Field>
            <Field name="currentCity" label="Bạn ở đâu?" optional errors={errors.fields.currentCity}>
              {(field) => <input {...field} autoComplete="address-level2" maxLength={80} value={form.currentCity} onChange={(event) => set({ currentCity: event.target.value })} />}
            </Field>
          </div>
          <label className="mt-[18px] flex cursor-pointer items-center gap-3 rounded-[14px] bg-soft px-3.5 py-3">
            <input type="checkbox" checked={form.showOnWeb} onChange={(event) => set({ showOnWeb: event.target.checked })} className="size-6 shrink-0 accent-apc-blue" />
            <span className="leading-snug">
              <b className="block font-extrabold">Hiện tên và ảnh của tôi trên web</b>
              <span className="text-[15px] text-muted">Gương mặt, APC qua các năm, Dự án</span>
            </span>
          </label>
          <p className="mb-[22px] mt-2.5 flex items-start gap-3 rounded-[14px] bg-apc-gold-pale px-[15px] py-3">
            <Icon name="lock" className="text-[24px]" />
            Email của bạn chỉ Ban Chủ nhiệm thấy, để rủ bạn về chơi. Khi bạn muốn xóa, tụi mình sẽ xóa.
          </p>
          {alert}
          <Button type="submit" disabled={pending} className={`${KEY} mt-1`}>
            {pending ? 'Đang lưu…' : 'Đã xong'}
          </Button>
        </form>
      </>
    )

  const promises = HELPS.filter(({ value }) => saved.helpWith.includes(value))
  return (
    <>
      <section className="rounded-3xl bg-apc-gold-pale px-[18px] pb-4 pt-5 text-center">
        <img src="/assets/mascot/song_vay.webp" alt="" width={316} height={420} className="mx-auto mb-2.5 h-[216px] w-auto" />
        <h1 ref={title} tabIndex={-1} className={`${H1} text-[34px]`}>
          Hẹn gặp lại, {name}!
        </h1>
        <p>Nhà APC lúc nào cũng mở cửa cho bạn.</p>
      </section>
      {promises.length > 0 && (
        <p className="mt-3.5 flex flex-wrap items-center gap-[7px] font-extrabold">
          Bạn hẹn về:
          {promises.map(({ value, short }) => (
            <span key={value} className="rounded-[7px] bg-apc-blue-pale px-[9px] py-0.5 text-[14.5px] text-[#0B4A94]">
              {short}
            </span>
          ))}
        </p>
      )}
      <h2 className="mt-3 font-display text-[21px] font-bold">Bạn vẫn có thể đăng nhập</h2>
      <p className="text-muted [overflow-wrap:anywhere]">Bạn cứ dùng email {user?.email} và mật khẩu đang có nhé.</p>
      <ul className="mt-2.5 grid gap-2">
        <li>
          <Link to="/portal/journey" className={rowClass}>
            <Row icon="history" title="Các buổi cũ" note="Những buổi bạn từng tham gia" />
          </Link>
        </li>
        <li>
          <Link to={CERTIFICATES} className={rowClass}>
            <Row icon="workspace_premium" title="Giấy của bạn" note="Luôn tải lại được" />
          </Link>
        </li>
        <li>
          <button type="button" onClick={() => setStep('ask')} className={rowClass}>
            <Row icon="edit" title="Đổi ý" note="Bạn có thể sửa câu trả lời bất cứ lúc nào" />
          </button>
        </li>
      </ul>
      <Link to={CERTIFICATES} className={buttonClass('primary', `${KEY} mt-5`)}>
        Xem giấy của mình
      </Link>
    </>
  )
}

type Form = { keep: boolean; helpWith: Help[]; contactEmail: string; currentJob: string; currentCity: string; showOnWeb: boolean }
const toForm = (data: Alumni): Form => ({
  keep: data.keep || data.answeredAt === null,
  helpWith: data.helpWith,
  contactEmail: data.contactEmail ?? '',
  currentJob: data.currentJob ?? '',
  currentCity: data.currentCity ?? '',
  showOnWeb: data.showOnWeb,
})

function Portrait() {
  const { user } = useAuth()
  const src = useContext(MyProfileContext)?.avatarUrl
  return <PersonAvatar key={src} name={user?.fullName ?? '?'} src={src ?? null} size={84} />
}

const Question = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="min-w-0 rounded-[18px] bg-soft px-3.5 pb-3.5 pt-[13px]">
    <legend className="float-left mb-[9px] w-full text-[17px] font-extrabold">{title}</legend>
    <div className="clear-both">{children}</div>
  </fieldset>
)

type FieldProps = { id: string; name: string; className: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }

function Field({ name, label, optional = false, errors, children }: { name: string; label: string; optional?: boolean; errors: string[] | undefined; children: (field: FieldProps) => ReactNode }) {
  const errorId = `${name}-error`
  return (
    <div>
      <label htmlFor={name} className="mb-[5px] block font-extrabold">
        {label} {optional && <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>}
      </label>
      {children({ id: name, name, className: `${inputClass} !min-h-[52px] font-semibold`, 'aria-invalid': !!errors, 'aria-describedby': errors ? errorId : undefined })}
      <FieldError id={errorId} messages={errors} />
    </div>
  )
}

const rowClass = 'flex w-full items-center gap-3 rounded-2xl bg-soft px-3 py-2.5 text-left text-ink hover:bg-apc-blue-pale hover:text-ink'

const Row = ({ icon, title, note }: { icon: string; title: string; note: string }) => (
  <>
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-paper text-apc-blue">
      <Icon name={icon} className="text-[24px]" />
    </span>
    <span className="min-w-0 flex-1 leading-snug">
      <b className="block font-extrabold">{title}</b>
      <span className="text-[15px] text-muted">{note}</span>
    </span>
    <Icon name="chevron_right" className="text-[24px]" />
  </>
)
