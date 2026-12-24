import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { buttonClass } from '../../components/buttonClass'
import { Icon } from '../../components/Icon'
import { PersonAvatar } from '../../components/PersonAvatar'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import { api, type ApiError } from '../../lib/api'
import type { Me } from '../../lib/auth'
import { formatTime } from '../../lib/format'
import { authLinkClass } from '../auth/authClass'
import { shortName } from '../portal/feed/text'
import { isCodeError, keepCode, keepEvent, keptCode, lookupBody, type MemberLookup, type MemberResult, milestone, placeLine, toApiError } from './checkIn'
import { Blocked, BlueScreen, CodeEntry, Message, Offline, OtherCode, Stage, StepTitle } from './screens'
import { quietClass } from './styles'

const SEATS = { held: 'Đã giữ chỗ', none: 'Chưa giữ chỗ', free: 'Buổi này không cần giữ chỗ' }

const BackToEvents = ({ className = 'mb-2' }: { className?: string }) => (
  <Link to="/portal/events" className={`-mt-5 flex min-h-11 w-fit items-center gap-1.5 font-extrabold text-apc-blue hover:underline ${className}`}>
    <Icon name="arrow_back" className="text-[20px]" />
    Sự kiện
  </Link>
)

/** Thành viên: quét mã thì xem đúng buổi rồi bấm; mở tay thì gõ 6 số và ghi nhận luôn. */
export function MemberCheckIn({ user }: { user: Me }) {
  const { logout } = useAuth()
  const toast = useToast()
  const [code, setCode] = useState(keptCode)
  const [done, setDone] = useState<MemberResult | null>(null)
  const [failure, setFailure] = useState<{ error: ApiError; code: string } | null>(null)
  const [pending, setPending] = useState(false)
  const options = useMemo(() => ({ body: lookupBody(code) }), [code])
  const lookup = useApi<MemberLookup>(code ? '/portal/check-in/lookup' : null, options)
  // Bỏ mã rồi thì buổi vừa tra không còn liên quan tới mã sắp gõ.
  const found = code ? lookup.data : undefined
  const foundId = found?.event.id
  useEffect(() => {
    if (code && foundId) keepEvent(code, foundId)
  }, [code, foundId])

  // Tải sẵn hình của màn mất mạng: lúc cần tới nó thì không còn mạng để tải.
  useEffect(() => {
    new Image().src = '/assets/mascot/song_day.webp'
  }, [])

  async function send(value: string) {
    if (pending) return
    setPending(true)
    try {
      const result = await api<MemberResult>('/portal/check-in', { body: { code: value, ...(foundId ? { eventId: foundId } : {}) } })
      keepCode(value)
      setDone(result)
    } catch (caught) {
      setFailure({ error: toApiError(caught), code: value })
    } finally {
      setPending(false)
    }
  }

  function forgetCode() {
    setDone(null)
    setFailure(null)
    keepCode(null)
    setCode(null)
  }

  /** Dùng chung máy: đăng xuất, giữ mã lại cho bạn tiếp theo. */
  async function leave() {
    try {
      await logout()
    } catch {
      toast('Tụi mình chưa đăng xuất được, bạn thử lại nhé.')
    }
  }

  if (done?.first) return <Present count={done.presentCount} />
  const presentSince = done?.checkedInAt ?? (found?.present ? found.checkedInAt : null)
  if (done || found?.present)
    return <AlreadyPresent name={shortName(user.fullName)} since={presentSince} title={(done ?? found)?.event.title} onLeave={() => void leave()} onOther={forgetCode} />

  const error = failure?.error ?? (code ? lookup.error : undefined)
  if (!code || isCodeError(error))
    return (
      <Stage>
        <BackToEvents className="mb-4" />
        <CodeEntry
          initial={code ?? ''}
          error={error?.message}
          pending={pending}
          submitLabel="Mình có mặt"
          note={!error && 'Vì bạn đã đăng nhập sẵn, bấm nút là tụi mình ghi nhận ngay.'}
          onEdit={forgetCode}
          onSubmit={(value) => void send(value)}
        />
      </Stage>
    )
  if (error)
    return (
      <Stage>
        {error.status === 409 ? (
          <Blocked error={error} member onOther={forgetCode} />
        ) : (
          <>
            <BackToEvents />
            <Offline pending={pending} onRetry={failure ? () => void send(failure.code) : lookup.reload} />
          </>
        )}
      </Stage>
    )
  if (!found)
    return (
      <Stage>
        <BackToEvents />
        <AsyncState loading empty={false}>
          {null}
        </AsyncState>
      </Stage>
    )

  const { event, seat } = found
  return (
    <Stage>
      <BackToEvents />
      <div className="text-center">
        {/* Màn này không có biểu tượng nào: vẽ ẩn một cái để phông về sẵn, phòng lúc bấm thì mất mạng. */}
        <Icon name="refresh" className="invisible absolute" />
        <span aria-hidden className="mark-stack mx-auto mb-4 block w-10">
          {['red', 'gold', 'blue'].map((color) => (
            <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
          ))}
        </span>
        <p className="font-extrabold text-apc-blue">Bạn đang ở</p>
        <StepTitle className="mb-1.5 mt-0.5 text-[34px]">{event.title}</StepTitle>
        <p>{placeLine(event)}</p>
        <img src="/assets/mascot/nang_comat.webp" alt="" className="mx-auto my-3.5 h-[250px] w-auto" />
        <div className="flex items-center justify-center gap-2.5 text-left">
          <PersonAvatar name={user.fullName} src={user.avatarUrl ?? null} size={42} />
          <p className="leading-normal">
            <b className="block">{user.fullName}</b>
            <span className="text-[14.5px] text-muted">{SEATS[seat]}</span>
          </p>
        </div>
        <button type="button" onClick={() => void leave()} className={`my-2.5 min-h-11 px-2 text-[15.5px] ${authLinkClass}`}>
          Không phải bạn?
        </button>
        <Button type="button" className="!min-h-[58px] w-full !text-[20px]" disabled={pending} onClick={() => void send(code)}>
          {pending ? 'Đang ghi nhận…' : 'Mình có mặt!'}
        </Button>
        {seat !== 'free' && <p className="mt-3 text-[14.5px] text-muted">Nếu chưa giữ chỗ trước, bạn vẫn bấm điểm danh được nhé.</p>}
      </div>
    </Stage>
  )
}

function Present({ count }: { count: number }) {
  const goal = milestone(count)
  return (
    <BlueScreen>
      <StepTitle className="text-[42px]">Đã ghi nhận bạn có mặt!</StepTitle>
      <p className="text-[17px]">Đây là buổi thứ {count} bạn đồng hành cùng APC.</p>
      <img src="/assets/mascot/nhom_chung.webp" alt="" className="mx-auto mb-2.5 mt-3.5 h-[230px] w-auto" />
      {goal && (
        <div className="rounded-[18px] bg-paper p-4 text-left font-extrabold text-ink">
          <p className="flex justify-between gap-3">
            <span>{goal.text}</span>
            <span>
              {count}/{goal.need}
            </span>
          </p>
          <div aria-hidden className="mt-2.5 h-[9px] overflow-hidden rounded-full bg-soft">
            <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${(count / goal.need) * 100}%` }}>
              <span className="flex-1 bg-apc-red" />
              <span className="flex-1 bg-apc-gold" />
              <span className="flex-1 bg-apc-blue" />
            </div>
          </div>
        </div>
      )}
      <Link to="/portal/feed" className={buttonClass('gold', 'mt-[18px] w-full')}>
        Về Bảng tin
      </Link>
    </BlueScreen>
  )
}

function AlreadyPresent({ name, since, title, onLeave, onOther }: { name: string; since: string | null; title: string | undefined; onLeave: () => void; onOther: () => void }) {
  return (
    <Stage>
      <Message mascot="nang_ve" title={`${name} đã có mặt${since ? ` từ ${formatTime(since)}` : ''}`} text={`Tụi mình đã ghi nhận bạn ở buổi ${title}. Bạn cứ vào chỗ ngồi, không cần quét mã thêm lần nữa đâu.`}>
        <Link to="/portal/feed" className={buttonClass('primary', 'w-full')}>
          Về Bảng tin
        </Link>
        <OtherCode onClick={onOther} />
        <button type="button" onClick={onLeave} className={quietClass}>
          Mình không phải {name}
        </button>
        <p className="text-[14.5px] text-muted">Nếu đang dùng chung máy, bạn bấm nút này để điểm danh cho bạn tiếp theo.</p>
      </Message>
    </Stage>
  )
}
