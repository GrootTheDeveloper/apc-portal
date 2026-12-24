import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { Button } from '../../components/Button'
import { FieldError } from '../../components/FieldError'
import { inputClass } from '../../components/formClass'
import { FormScreen } from '../../components/FormScreen'
import { Icon } from '../../components/Icon'
import { Seo } from '../../components/Seo'
import { useFormErrors } from '../../hooks/useFormErrors'
import { useSiteContext } from '../../layouts/siteData'
import { api, ApiError } from '../../lib/api'
import { ApplicationStatusView } from './ApplicationStatusView'
import { TicketView } from './TicketView'
import { flatButtons, handedOver } from './states'
import type { Credentials, LookupResult } from './types'

type Problem = { title: string; text: string }
const columnClass = 'mx-auto min-h-[72vh] w-full max-w-[492px] px-4 pb-16 pt-2 sm:pb-20 sm:pt-6'

function problemOf(error: unknown): Problem {
  if (!(error instanceof ApiError)) return { title: 'Tụi mình chưa mở được lúc này', text: 'Bạn thử lại giúp tụi mình nhé.' }
  if (error.status === 404) return { title: 'Tụi mình chưa tìm thấy đơn hay vé nào khớp', text: 'Bạn kiểm tra lại từng ký tự của mã và email rồi thử lại nhé.' }
  return { title: error.status === 429 ? 'Bạn chờ một chút rồi thử lại nhé' : 'Tụi mình chưa mở được lúc này', text: error.message }
}

/**
 * Xem lại đơn, vé: một ô mã, một ô email cho đơn vào CLB, giữ chỗ sự kiện và đăng ký thi.
 * Mở thẳng kết quả: `<Link to="/lookup" state={{ email, code }}>`.
 */
export function LookupPage() {
  const { key, state } = useLocation()
  return (
    <>
      <Seo title="Xem lại đơn, vé" path="/lookup" robots="noindex, nofollow" />
      {/* Bấm lại link trên menu khi đang xem kết quả thì về màn gõ mã. */}
      <Entry key={key} state={state} />
    </>
  )
}

function Entry({ state }: { state: unknown }) {
  // Đọc một lần lúc mở, để đang xem thì không bị đóng giữa chừng.
  const [handed] = useState(() => handedOver(state))
  if (handed === 'expired') return <Navigate to="/lookup" replace />
  if (handed?.fresh) return <Navigate to="/lookup" replace state={{ email: handed.email, code: handed.code, at: handed.at }} />
  return <Lookup initial={handed} />
}

function Lookup({ initial }: { initial: Credentials | null }) {
  const fanpage = useSiteContext().about.data?.fanpage
  const [credentials, setCredentials] = useState<Credentials>({ email: initial?.email ?? '', code: initial?.code ?? '' })
  const [result, setResult] = useState<LookupResult | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [loading, setLoading] = useState(initial !== null)
  const errors = useFormErrors()
  const navigate = useNavigate()
  const screen = useRef<HTMLDivElement>(null)
  const started = useRef(false)

  async function find(input: Credentials) {
    setLoading(true)
    setProblem(null)
    errors.reset()
    try {
      const found = await api<LookupResult>('/public/lookup', { body: input })
      // Vừa gõ tay: cất vào lịch sử của tab rồi mở lại từ đó, để đi xem sự kiện xong bấm Lùi hay tải lại trang vẫn còn đơn.
      if (input.email === initial?.email && input.code === initial.code) setResult(found)
      else void navigate('/lookup', { replace: true, state: input })
    } catch (caught) {
      setResult(null)
      // Ô trống, email sai dạng thì báo ngay dưới ô; còn lại là một hộp trên hai ô.
      if (caught instanceof ApiError && caught.status === 422) errors.fail(caught)
      else setProblem(problemOf(caught))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!initial || started.current) return
    started.current = true
    void find(credentials)
  })

  // Đổi màn thì đưa tiêu điểm vào nội dung mới, để bàn phím và trình đọc màn hình không ở lại nút vừa biến mất.
  useEffect(() => {
    if (!result) return
    screen.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [result])

  if (result) {
    const shared = { credentials, fanpage, onReload: () => void find(credentials) }
    return (
      <main className={`no-banner ${columnClass}`}>
        <div ref={screen} tabIndex={-1} className={`outline-none ${flatButtons}`}>
          {result.kind === 'APPLICATION' ? (
            <ApplicationStatusView app={result} onChange={(app) => setResult({ kind: 'APPLICATION', ...app })} {...shared} />
          ) : (
            <TicketView ticket={result} onChange={(ticket) => setResult({ kind: 'TICKET', ...ticket })} {...shared} />
          )}
          <p className="mt-6 text-center">
            <Link to="/lookup" className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-2">
              Nhập mã khác
            </Link>
          </p>
        </div>
      </main>
    )
  }

  const mascot = problem ? 'song_quen' : 'song_tim'
  return (
    <FormScreen
      className="no-banner"
      contentClassName={`${columnClass} lg:min-h-0`}
      guide={{
        tone: 'gold',
        mascot,
        title: 'Bạn dùng mã nào?',
        tips: [
          'Bạn dùng mã đơn đã lưu sau khi nộp đơn vào CLB hoặc mã đăng ký trên vé.',
          'Khi dán mã, bạn có thể giữ nguyên dấu gạch ngang và khoảng trắng.',
          'Bạn nhập đúng email đã dùng cho đơn hoặc vé đó nhé.',
        ],
      }}
    >
      <img src={`/assets/mascot/${mascot}.webp`} alt="" width={288} height={320} className={`mx-auto mb-3.5 w-auto ${problem ? 'h-[130px]' : 'h-[150px]'}`} />
      <h1 className="font-display text-[32px] font-extrabold leading-[1.05]">Xem lại đơn, vé</h1>
      <p className="mb-4 mt-1.5">Bạn nhập mã và email đã dùng khi nộp đơn, giữ chỗ hoặc đăng ký thi.</p>
      {problem && (
        <div role="alert" className="mb-3.5 flex gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3">
          <Icon name="error" className="mt-0.5 text-[22px] text-apc-red-deep" />
          <p>
            <b className="block text-apc-red-deep">{problem.title}</b>
            {problem.text}
          </p>
        </div>
      )}
      <form
        {...errors.form}
        noValidate
        aria-busy={loading}
        className="grid gap-3.5"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (!loading) void find(credentials)
        }}
      >
        <label className="grid gap-1.5 font-extrabold">
          Mã
          <input
            className={`${inputClass} font-semibold uppercase`}
            name="code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            aria-invalid={!!errors.fields.code}
            value={credentials.code}
            onChange={(event) => setCredentials({ ...credentials, code: event.target.value })}
          />
          <FieldError messages={errors.fields.code} />
        </label>
        <label className="grid gap-1.5 font-extrabold">
          Email
          <input
            className={`${inputClass} font-semibold`}
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            aria-invalid={!!errors.fields.email}
            value={credentials.email}
            onChange={(event) => setCredentials({ ...credentials, email: event.target.value })}
          />
          <FieldError messages={errors.fields.email} />
        </label>
        <Button type="submit" className="mt-1 w-full" disabled={loading}>
          {loading ? 'Đang tìm…' : 'Xem'}
        </Button>
      </form>
      {fanpage && (
        <p className="mt-4 text-center lg:mt-1">
          Bạn mất mã?{' '}
          <a href={fanpage} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-2">
            Nhắn fanpage
          </a>
        </p>
      )}
    </FormScreen>
  )
}
