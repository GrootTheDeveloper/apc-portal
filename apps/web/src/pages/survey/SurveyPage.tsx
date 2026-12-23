import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { buttonClass } from '../../components/buttonClass'
import { FACES } from '../../components/faces'
import { inputClass } from '../../components/formClass'
import { Icon } from '../../components/Icon'
import { MascotState } from '../../components/MascotState'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { api, ApiError } from '../../lib/api'
import { needsActivation } from '../../lib/auth'
import { CardScreen } from '../auth/AuthScreen'

type Answer = { responseId: string; title: string; rating: number }

/** Vừa chấm trong portal rồi bấm "Góp ý thêm": đi thẳng tới ô góp ý. */
function handedOver(state: unknown): Answer | null {
  const { responseId, title, rating } = (state ?? {}) as Partial<Record<keyof Answer, unknown>>
  return typeof responseId === 'string' && typeof title === 'string' && typeof rating === 'number' ? { responseId, title, rating } : null
}

// Khách không có tài khoản nên máy của họ tự nhớ đã trả lời buổi nào. Trình duyệt chặn lưu thì thôi.
const seenKey = (token: string) => `apc-khao-sat:${token}`
function answeredHere(token: string) {
  try {
    return localStorage.getItem(seenKey(token)) !== null
  } catch {
    return false
  }
}
function rememberAnswer(token: string) {
  try {
    localStorage.setItem(seenKey(token), '1')
  } catch {
    // không lưu được thì API vẫn giới hạn số lượt
  }
}

const errorText = (caught: unknown) => (caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')

/** PAGE-PUB: khảo sát sau buổi, mở từ mã QR cuối buổi. Mã đứng sau dấu # nên không vào log máy chủ. */
export function SurveyPage() {
  const { hash, state, key } = useLocation()
  const token = hash.slice(1)
  const answer = handedOver(state)
  return (
    <div className="min-h-svh md:bg-soft">
      <Seo title="Buổi này thế nào?" path="/survey" robots="noindex, nofollow" />
      <CardScreen>
        {answer ? (
          <Survey key={key} title={answer.title} initial={answer} />
        ) : token ? (
          <Scanned key={token} token={token} />
        ) : (
          <MascotState heading="h1" kind="search" title="Bạn quét mã khảo sát giúp tụi mình nhé" text="Mã nằm trên màn chiếu lúc cuối buổi." action={<Leave />} />
        )}
      </CardScreen>
    </div>
  )
}

function useMember() {
  const { user } = useAuth()
  return user !== null && !user.alumni && !needsActivation(user)
}

function Leave() {
  const member = useMember()
  return (
    <Link to={member ? '/portal/events' : '/events'} className={buttonClass('primary', 'w-full')}>
      <Icon name="event" />
      Xem buổi sắp tới
    </Link>
  )
}

function Scanned({ token }: { token: string }) {
  const options = useMemo(() => ({ method: 'POST' as const, body: { token } }), [token])
  const { data, loading, error, reload } = useApi<{ title: string; answered: boolean }>('/public/surveys/lookup', options)
  const [seen] = useState(() => answeredHere(token))
  if (error && (error.status === 404 || error.status === 409 || error.status === 422)) {
    return <MascotState heading="h1" kind="search" title="Khảo sát này chưa mở được" text={error.status === 422 ? 'Bạn quét lại mã trên màn chiếu giúp tụi mình nhé.' : error.message} action={<Leave />} />
  }
  return (
    <AsyncState loading={loading} skeleton="record" error={error} empty={!data} onRetry={reload}>
      {data && (data.answered || seen ? <Thanks text="Tụi mình đã ghi câu trả lời của bạn cho buổi này rồi." /> : <Survey title={data.title} token={token} />)}
    </AsyncState>
  )
}

function Thanks({ text }: { text: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus({ preventScroll: true }), [])
  return (
    <div className="pt-1.5 text-center">
      <img src="/assets/mascot/nhom_chung.webp" alt="" className="mx-auto h-[230px] w-auto max-w-full object-contain" />
      <h1 ref={title} tabIndex={-1} className="mt-3 font-display text-[31px] font-extrabold leading-[1.1] !outline-none">
        Cảm ơn bạn nha!
      </h1>
      <p className="mb-5 mt-2">{text}</p>
      <Leave />
    </div>
  )
}

/** Chạm một mặt là ghi, góp ý thêm hay không tùy bạn. */
function Survey({ title, token, initial }: { title: string; token?: string; initial?: Answer }) {
  const member = useMember()
  const [answer, setAnswer] = useState<Pick<Answer, 'responseId' | 'rating'> | null>(initial ?? null)
  const [picked, setPicked] = useState(initial?.rating)
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState(false)

  async function run(work: () => Promise<void>) {
    if (pending) return
    setPending(true)
    setProblem('')
    try {
      await work()
    } catch (caught) {
      setProblem(errorText(caught))
      if (!answer) setPicked(undefined)
    } finally {
      setPending(false)
    }
  }

  const rate = (rating: number) =>
    run(async () => {
      setPicked(rating)
      const { responseId } = await api<{ responseId: string }>('/public/surveys', { body: { token, rating } })
      if (token) rememberAnswer(token)
      setAnswer({ responseId, rating })
    })

  function send(event: FormEvent) {
    event.preventDefault()
    // Không viết gì mà vẫn bấm thì coi như xong, không bắt bẻ.
    if (!comment.trim()) return setDone(true)
    void run(async () => {
      await api('/public/surveys/comment', { body: { responseId: answer?.responseId, comment } })
      setDone(true)
    })
  }

  if (done) return <Thanks text="Tụi mình đọc hết từng góp ý để buổi sau vui hơn." />
  return (
    <>
      <Link to={member ? '/portal/feed' : '/'} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue">
        <Icon name="arrow_back" className="text-[20px]" />
        {member ? 'Bảng tin' : 'Trang chủ'}
      </Link>
      <div className="grid grid-cols-[minmax(0,1fr)_124px] gap-2">
        <div>
          <p className="font-extrabold text-apc-blue [overflow-wrap:anywhere]">{title}</p>
          <h1 className="mt-4 font-display text-[32px] font-extrabold leading-[1.1]">
            Buổi này
            <br />
            thế nào?
          </h1>
        </div>
        <img src="/assets/mascot/nang_hoi.webp" alt="" className="w-full self-end" />
      </div>
      <div role="group" aria-label="Mức cảm nhận" className="mt-3 grid grid-cols-5 gap-[7px]">
        {FACES.map((face) => (
          <button
            key={face.rating}
            type="button"
            aria-pressed={picked === face.rating}
            disabled={pending || answer !== null}
            onClick={() => void rate(face.rating)}
            className={`grid min-h-[84px] content-center justify-items-center gap-1 rounded-[18px] px-0.5 text-[14.5px] font-extrabold leading-[1.3] ${
              picked === face.rating ? 'bg-apc-gold' : `bg-soft ${answer ? '' : 'hover:bg-apc-blue-pale'}`
            }`}
          >
            <Icon name={face.icon} className="text-[32px]" />
            {face.label}
          </button>
        ))}
      </div>
      {problem && (
        <p role="alert" className="mt-3 font-bold text-apc-red-deep">
          {problem}
        </p>
      )}
      {!answer && <p className="mt-3 text-[15px] text-muted">Bạn chạm một biểu tượng là tụi mình ghi nhận ngay, không cần bấm thêm nút nào nữa.</p>}
      {answer && (
        <form onSubmit={send} className="mt-3.5 grid gap-3">
          <p role="status" className="flex items-center gap-2 font-extrabold text-apc-blue">
            <Icon name="check_circle" />
            Đã ghi nhận, cảm ơn bạn.
          </p>
          <label className="grid gap-1.5">
            <span>
              <b className="font-extrabold">Bạn muốn buổi sau có gì?</b> <span className="text-[15px] text-muted">(nếu có)</span>
            </span>
            <input className={inputClass} value={comment} onChange={(event) => setComment(event.target.value)} maxLength={500} placeholder="Một câu thôi cũng quý" autoComplete="off" />
          </label>
          <Button type="submit" disabled={pending} className="w-full">
            Gửi góp ý
          </Button>
          <p className="text-center text-[15px] text-muted">Bạn không viết cũng không sao. Ban tổ chức sẽ không biết ai là người gửi góp ý này.</p>
        </form>
      )}
    </>
  )
}
