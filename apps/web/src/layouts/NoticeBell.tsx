import { type CSSProperties, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Icon } from '../components/Icon'
import { isUnder } from '../lib/menu'
import { MarkAllRead, NoticeList } from './NoticeList'
import { useNotices } from './notices'

/** Số dòng trong khung xổ xuống; còn nữa thì sang trang Thông báo. */
const SHOWN = 8
/** Khung thò sang phải chuông bấy nhiêu px. */
const OVERHANG = 126

/** Chuông kèm số chưa đọc. Máy tính mở khung ngay dưới chuông, điện thoại sang trang Thông báo. */
export function NoticeBell() {
  const { items, unread, error, reload } = useNotices()
  const { pathname } = useLocation()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<CSSProperties>({})
  const [open, setOpen] = useState(false)
  const close = () => panel.current?.hidePopover()
  /** Mũi nhọn chỉ đúng chuông, dù tên bên phải dài hay ngắn. */
  function placePanel() {
    const box = button.current!.getBoundingClientRect()
    const room = document.documentElement.clientWidth - (box.left + box.right) / 2
    const right = Math.max(16, room - OVERHANG)
    setPlace({ right, '--bell': `${room - right}px` } as CSSProperties)
  }
  const label = unread > 0 ? `Thông báo, ${unread} mới` : 'Thông báo'
  const bell = (active: boolean) => `relative h-11 w-11 place-items-center rounded-full ${active ? 'bg-ink text-paper hover:text-paper' : 'bg-soft text-ink hover:bg-apc-blue-pale'}`
  const content = (
    <>
      <Icon name="notifications" className="text-[24px]" />
      {unread > 0 && (
        <span aria-hidden className="absolute -right-px -top-0.5 min-w-[19px] rounded-full bg-apc-red px-1 text-center text-[14px] font-extrabold leading-[19px] text-paper">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </>
  )
  return (
    <>
      <Link to="/portal/notifications" aria-label={label} className={`${bell(isUnder(pathname, '/portal/notifications'))} grid lg:hidden`}>
        {content}
      </Link>
      <button ref={button} type="button" popoverTarget="notice-panel" aria-expanded={open} aria-label={label} title="Thông báo" className={`${bell(open)} grid max-lg:hidden`}>
        {content}
      </button>
      <div
        ref={panel}
        id="notice-panel"
        popover="auto"
        role="dialog"
        aria-label="Thông báo"
        className="notice-panel"
        style={place}
        onBeforeToggle={(event) => event.newState === 'open' && placePanel()}
        onToggle={(event) => setOpen(event.newState === 'open')}
      >
        <div>
          <div className="flex min-h-12 items-center justify-between pl-3.5 pr-3">
            <p className="font-display text-[27px] font-extrabold leading-none">Thông báo</p>
            <MarkAllRead />
          </div>
          {open && items && items.length > 0 && <NoticeList items={items.slice(0, SHOWN)} onOpen={close} />}
          {!items && (
            <p className="px-3.5 py-4 text-muted">
              {error ? error.message : 'Đang tải…'}{' '}
              {error && (
                <button type="button" className="min-h-11 font-extrabold text-apc-blue underline" onClick={reload}>
                  Thử lại
                </button>
              )}
            </p>
          )}
          {items?.length === 0 && <p className="px-3.5 py-4 text-muted">Chưa có thông báo nào. Có người trả lời bạn hay buổi đổi giờ, tụi mình sẽ báo ở đây.</p>}
          {items && items.length > SHOWN && (
            <Link to="/portal/notifications" onClick={close} className="flex min-h-11 items-center justify-center font-extrabold text-apc-blue">
              Xem tất cả thông báo
            </Link>
          )}
        </div>
      </div>
    </>
  )
}
