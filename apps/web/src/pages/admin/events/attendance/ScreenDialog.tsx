import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { Button } from '../../../../components/Button'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import type { ApiError } from '../../../../lib/api'

type Counts = { open: boolean; present: number; latest: { name: string; avatarUrl: string | null } | null }
type Opened = Counts & { title: string; code: string; address: string; qrSvg: string }

const OPEN = { method: 'POST' } as const
const POLL_MS = 5_000

/** Đọc lại số liệu vài giây một lần, chỉ khi mã đã mở. */
function usePolling(reload: () => void, on: boolean) {
  const latest = useRef(reload)
  useEffect(() => {
    latest.current = reload
  })
  useEffect(() => {
    if (!on) return
    const timer = setInterval(() => latest.current(), POLL_MS)
    return () => clearInterval(timer)
  }, [on])
}

/** Giữ máy chiếu không tự tắt màn hình. Sang thẻ khác thì trình duyệt nhả ra, quay lại thì xin lại. */
function useKeepAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let closed = false
    const keep = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock?.request('screen').then(
        (granted) => (closed ? void granted.release() : (lock = granted)),
        () => undefined,
      )
    }
    keep()
    document.addEventListener('visibilitychange', keep)
    return () => {
      closed = true
      document.removeEventListener('visibilitychange', keep)
      void lock?.release()
    }
  }, [])
}

const SCREENS = [
  { screen: 'check-in', label: 'Điểm danh' },
  { screen: 'survey', label: 'Khảo sát cuối buổi' },
] as const
type ScreenName = (typeof SCREENS)[number]['screen']

/** Chiếu mã phủ kín màn hình: mã điểm danh, và mã khảo sát cuối buổi khi buổi có khảo sát. */
export function ScreenDialog({ eventId, survey, onClose }: { eventId: string; survey: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [screen, setScreen] = useState<ScreenName>('check-in')
  useKeepAwake()

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const tabs = survey && (
    <div role="group" aria-label="Màn đang chiếu" className="mx-auto mt-5 flex w-fit rounded-[14px] bg-ink/30 p-[5px]">
      {SCREENS.map(({ screen: name, label }) => (
        <button
          key={name}
          type="button"
          aria-pressed={screen === name}
          onClick={() => setScreen(name)}
          className={`min-h-12 rounded-[10px] px-[22px] text-[17px] font-extrabold max-sm:px-3.5 max-sm:text-[15.5px] ${screen === name ? 'bg-paper text-ink' : 'hover:bg-ink/30'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )

  return (
    <dialog
      ref={dialog}
      aria-label={screen === 'survey' ? 'Chiếu mã khảo sát' : 'Chiếu mã điểm danh'}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-apc-blue p-0 text-paper"
    >
      <button type="button" onClick={onClose} className="absolute right-[22px] top-5 z-[2] inline-flex min-h-[46px] items-center gap-2 rounded-full bg-ink/40 px-[18px] text-[17px] font-extrabold hover:bg-ink/60 max-md:right-3 max-md:top-3">
        <Icon name="close" className="text-[22px]" />
        Đóng
      </button>
      {screen === 'survey' ? <SurveyScreen eventId={eventId} tabs={tabs} /> : <CheckInScreen eventId={eventId} tabs={tabs} />}
    </dialog>
  )
}

/** Trong lúc chờ mã, hoặc khi chưa mở được mã; vẫn đổi được sang màn kia. */
function Waiting({ error, onRetry, tabs }: { error: ApiError | undefined; onRetry: () => void; tabs: ReactNode }) {
  if (!error)
    return (
      <p role="status" className="grid min-h-full place-items-center text-[24px] font-bold">
        Đang mở mã…
      </p>
    )
  return (
    <div role="alert" className="grid min-h-full place-content-center justify-items-center gap-5 px-6 text-center">
      <p className="max-w-[34ch] font-display text-[30px] font-bold leading-tight">{error.message}</p>
      <Button type="button" variant="outline" onClick={onRetry}>
        Thử lại
      </Button>
      {tabs}
    </div>
  )
}

const layout = 'mx-auto grid min-h-full max-w-[1500px] content-center items-start gap-[clamp(24px,5vw,66px)] px-[clamp(20px,4.7vw,60px)] py-16 md:grid-cols-[minmax(0,min(480px,64vh))_minmax(0,1fr)]'
const bigNumber = 'mr-2 font-display text-[clamp(72px,8.4vw,108px)] font-extrabold leading-none'

const QrCode = ({ svg, alt }: { svg: string; alt: string }) => (
  <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} alt={alt} className="aspect-square w-full rounded-[clamp(20px,2.6vw,34px)] bg-paper p-[7%] max-md:mx-auto max-md:max-w-[340px]" />
)

/** Mã QR, 6 số để gõ tay, số bạn đã tới và bạn vừa vào. */
function CheckInScreen({ eventId, tabs }: { eventId: string; tabs: ReactNode }) {
  const opened = useApi<Opened>(`/admin/events/${eventId}/check-in/open`, OPEN)
  const counts = useApi<Counts>(opened.data ? `/admin/events/${eventId}/screen` : null)
  const live = counts.data ?? opened.data
  usePolling(counts.reload, opened.data !== undefined)
  if (!opened.data || !live) return <Waiting error={opened.error} onRetry={opened.reload} tabs={tabs} />
  return (
    <div className={layout}>
      <div>
        {live.open ? (
          <QrCode svg={opened.data.qrSvg} alt="Mã QR để điểm danh" />
        ) : (
          <p role="status" className="grid aspect-square w-full place-items-center rounded-[34px] bg-paper p-8 text-center font-display text-[28px] font-bold leading-tight text-ink max-md:mx-auto max-md:max-w-[340px]">
            Mã này không còn dùng được nữa. Cảm ơn mọi người đã tới nhé!
          </p>
        )}
        {tabs}
      </div>
      <div className="relative z-[1] min-w-0">
        <p className="text-[clamp(18px,1.9vw,24px)] font-extrabold text-apc-gold-soft">Quét mã để điểm danh</p>
        <h1 className="mt-1 max-w-[18ch] font-display text-[clamp(34px,4.7vw,62px)] font-extrabold leading-[1.05] [overflow-wrap:anywhere] [text-wrap:balance]">{opened.data.title}</h1>
        {live.open && (
          <p className="mt-3 text-[clamp(18px,1.8vw,24px)] leading-relaxed text-apc-blue-pale [&_b]:text-paper">
            Không quét được? Bạn vào <b>{opened.data.address}</b>
            <br />
            rồi nhập <b className="text-[1.45em] tracking-[0.04em]">{`${opened.data.code.slice(0, 3)} ${opened.data.code.slice(3)}`}</b>
          </p>
        )}
        <p className="mt-[clamp(18px,4vh,36px)] text-[clamp(20px,2.1vw,27px)] font-extrabold">
          <b className={bigNumber}>{live.present}</b> bạn đã tới
        </p>
        <p aria-live="polite" className="mt-3 flex min-h-12 items-center gap-3 text-[clamp(17px,1.7vw,22px)]">
          {live.latest && (
            <>
              <PersonAvatar name={live.latest.name} src={live.latest.avatarUrl} size={48} />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <b>{live.latest.name}</b> vừa điểm danh
              </span>
            </>
          )}
        </p>
      </div>
      <img src="/assets/mascot/nhom_chi.webp" alt="" width={425} height={640} className="pointer-events-none fixed bottom-0 right-6 h-[min(276px,38vh)] w-auto max-lg:hidden" />
    </div>
  )
}

type OpenedSurvey = { qrSvg: string; answered: number }

/** Mã khảo sát cuối buổi và số bạn đã trả lời; không hiện ai trả lời hay chấm mấy điểm. */
function SurveyScreen({ eventId, tabs }: { eventId: string; tabs: ReactNode }) {
  const opened = useApi<OpenedSurvey>(`/admin/events/${eventId}/survey/open`, OPEN)
  const counts = useApi<Pick<OpenedSurvey, 'answered'>>(opened.data ? `/admin/events/${eventId}/survey/screen` : null)
  usePolling(counts.reload, opened.data !== undefined)
  if (!opened.data) return <Waiting error={opened.error} onRetry={opened.reload} tabs={tabs} />
  return (
    <div className={layout}>
      <div>
        <QrCode svg={opened.data.qrSvg} alt="Mã QR để mở khảo sát" />
        {tabs}
      </div>
      <div className="relative z-[1] min-w-0">
        <p className="text-[clamp(18px,1.9vw,24px)] font-extrabold text-apc-gold-soft">Trước khi về</p>
        <h1 className="font-display text-[clamp(38px,5.8vw,75px)] font-extrabold leading-[1.1]">Buổi này thế nào?</h1>
        <p className="mt-3 text-[clamp(18px,2.1vw,27px)] leading-[1.45] text-apc-blue-pale">
          Bạn quét mã để chấm điểm giúp tụi mình nhé, mất khoảng 10 giây thôi.
          <br />
          Bạn không cần đăng nhập.
        </p>
        <p aria-live="polite" className="mt-[clamp(18px,5vh,44px)] text-[clamp(20px,2.1vw,27px)] font-extrabold">
          <b className={bigNumber}>{counts.data?.answered ?? opened.data.answered}</b> bạn đã trả lời
        </p>
      </div>
      <img src="/assets/mascot/nang_hoi.webp" alt="" width={404} height={420} className="pointer-events-none fixed bottom-0 right-8 h-[min(290px,38vh)] w-auto max-lg:hidden" />
    </div>
  )
}
