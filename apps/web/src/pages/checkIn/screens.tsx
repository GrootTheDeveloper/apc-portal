import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Button } from '../../components/Button'
import { buttonClass } from '../../components/buttonClass'
import { Icon } from '../../components/Icon'
import { SixDigits } from '../../components/SixDigits'
import type { ApiError } from '../../lib/api'
import { CardScreen } from '../auth/AuthScreen'
import { quietClass } from './styles'

/** Cột giữa của các màn không có menu. */
export function Stage({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh md:bg-soft">
      <CardScreen>{children}</CardScreen>
    </div>
  )
}

/** Tên của mỗi bước; sang bước mới thì trình đọc màn hình đọc tên bước. */
export function StepTitle({ className = 'text-[33px]', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <h1 ref={ref} tabIndex={-1} className={`text-balance font-display font-extrabold leading-[1.05] !outline-none ${className}`}>
      {children}
    </h1>
  )
}

/** Linh vật, một câu, một lời giải thích và nút đi tiếp. */
export function Message({ mascot, title, text, children }: { mascot: string; title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="pt-1.5 text-center">
      <img src={`/assets/mascot/${mascot}.webp`} alt="" className="mx-auto mb-4 h-[200px] w-auto" />
      <StepTitle>{title}</StepTitle>
      <p className="mb-5 mt-[7px]">{text}</p>
      <div className="grid gap-3.5">{children}</div>
    </div>
  )
}

/** Màn báo xong: cả màn xanh. */
export function BlueScreen({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-svh bg-apc-blue px-[18px] pb-7 pt-[30px] text-center text-paper md:pt-16">
      <div className="mx-auto max-w-[420px]">{children}</div>
    </main>
  )
}

type CodeEntryProps = {
  initial: string
  /** lời báo lỗi của lần gửi vừa rồi */
  error: string | undefined
  pending: boolean
  submitLabel: string
  note: ReactNode
  onEdit: () => void
  onSubmit: (code: string) => void
}

export function CodeEntry({ initial, error, pending, submitLabel, note, onEdit, onSubmit }: CodeEntryProps) {
  const [code, setCode] = useState(initial)
  const [short, setShort] = useState(false)
  const message = short ? 'Mã gồm đúng 6 số, bạn nhập đủ giúp tụi mình nhé.' : error
  // Chỉ biết tên buổi khi bạn ấy đi sang từ trang của buổi đó.
  const eventTitle = (useLocation().state as { eventTitle?: string } | null)?.eventTitle

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (code.length < 6) return setShort(true)
    onSubmit(code)
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-busy={pending} className="text-center">
      {eventTitle && <p className="mt-1 font-extrabold text-apc-blue [overflow-wrap:anywhere]">{eventTitle}</p>}
      <h1 className="mx-auto mb-1.5 mt-1 max-w-[260px] text-balance font-display text-[31px] font-extrabold leading-[1.05]">Nhập 6 số trên màn chiếu</h1>
      <p className="mb-5">Bạn có thể dùng mã này trong suốt buổi.</p>
      <SixDigits
        value={code}
        onChange={(value) => {
          setCode(value)
          setShort(false)
          onEdit()
        }}
        errors={message ? [message] : []}
        onScreen
      />
      <Button type="submit" disabled={pending} className={`w-full ${message ? 'mt-3.5' : 'mt-5'}`}>
        {pending ? 'Đang gửi…' : submitLabel}
      </Button>
      <div className="mt-3 text-[14.5px] text-muted">{note}</div>
    </form>
  )
}

/** Mất mạng hoặc máy chủ chưa trả lời: giữ nguyên mã để gửi lại. */
export function Offline({ pending = false, onRetry }: { pending?: boolean; onRetry: () => void }) {
  return (
    <Message mascot="song_day" title="Kết nối mạng đang yếu" text="Khi có mạng trở lại, bạn bấm nút này để thử lại, không cần quét từ đầu.">
      <Button type="button" variant="blue" className="w-full" disabled={pending} onClick={onRetry}>
        <Icon name="refresh" className="text-[20px]" />
        {pending ? 'Đang gửi lại…' : 'Thử gửi lại'}
      </Button>
      <p className="text-muted">Nếu cần gấp, bạn có thể ra bàn đón khách đọc tên để tụi mình ghi nhận.</p>
    </Message>
  )
}

/** Mã đang nhớ là của buổi trước: bỏ đi để nhập mã của buổi này. */
export const OtherCode = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} className={quietClass}>
    Nhập mã khác
  </button>
)

/** Buổi không điểm danh bằng mã được. Đã chốt thì thành viên có lối báo lại; lý do khác thì đọc lời của máy chủ. */
export function Blocked({ error, member, onOther }: { error: ApiError; member: boolean; onOther: () => void }) {
  const eventId = typeof error.data?.eventId === 'string' ? error.data.eventId : null
  const finalized = error.data?.reason === 'finalized'
  const more = (
    <>
      <OtherCode onClick={onOther} />
      <Link to={member ? '/portal/feed' : '/events'} className={quietClass}>
        {member ? 'Về Bảng tin' : 'Xem buổi khác của APC'}
      </Link>
    </>
  )
  if (!finalized)
    return (
      <Message mascot="song_dongho" title="Chưa điểm danh được" text={error.message}>
        {more}
      </Message>
    )
  return (
    <Message
      mascot="song_dongho"
      title="Buổi này đã chốt điểm danh"
      text={
        member
          ? 'Nếu bạn có đến mà chưa được ghi tên, bạn báo ban tổ chức nhé, tụi mình vẫn sửa lại được.'
          : 'Nếu bạn có đến mà chưa được ghi tên, bạn gặp ban tổ chức ngay tại buổi hoặc nhắn fanpage APC nhé.'
      }
    >
      {member && eventId && (
        <Link to={`/portal/events/${eventId}/appeal`} className={buttonClass('primary', 'w-full')}>
          <Icon name="chat" className="text-[21px]" />
          Báo ban tổ chức
        </Link>
      )}
      {more}
    </Message>
  )
}
