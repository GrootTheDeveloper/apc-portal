import { Link } from 'react-router-dom'

import { Icon } from '../components/Icon'
import { PersonAvatar } from '../components/PersonAvatar'
import { timeAgo } from '../pages/portal/feed/time'
import { type Notice, noticeView, useNotices } from './notices'

const TONES = { gold: 'bg-apc-gold text-ink', blue: 'bg-apc-blue text-paper', red: 'bg-apc-red text-paper', ink: 'bg-ink text-paper' }

function NoticeRow({ notice, onOpen }: { notice: Notice; onOpen: () => void }) {
  const { markRead } = useNotices()
  const view = noticeView(notice)
  return (
    <li>
      <Link
        to={view.to}
        onClick={() => {
          if (!notice.read) markRead(notice.id)
          onOpen()
        }}
        className={`flex items-start gap-3 rounded-[14px] py-3 pl-3.5 pr-3 text-ink no-underline hover:text-ink ${notice.read ? 'hover:bg-soft' : 'bg-[#EAF2FD] hover:bg-apc-blue-pale'}`}
      >
        {notice.type === 'COMMENT_REPLY' && notice.actor ? (
          <PersonAvatar name={notice.actor.name} src={notice.actor.avatarUrl} size={44} />
        ) : (
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${TONES[view.tone]}`}>
            <Icon name={view.icon} className="text-[24px]" />
          </span>
        )}
        <span className="min-w-0 flex-1 leading-[1.4] [overflow-wrap:anywhere]">
          <b className="block font-extrabold">{view.title}</b>
          {view.text && <span className="line-clamp-3 text-[15px]">{view.text}</span>}
          <span className="mt-0.5 flex items-center gap-3">
            <span className="text-[14.5px] text-muted">{timeAgo(notice.createdAt)}</span>
            <span className="text-[15px] font-extrabold text-apc-blue">{view.action}</span>
          </span>
        </span>
        {!notice.read && (
          <span className="mt-[7px] h-[11px] w-[11px] shrink-0 rounded-full bg-apc-red">
            <span className="sr-only">Chưa đọc</span>
          </span>
        )}
      </Link>
    </li>
  )
}

/** Hai nhóm Mới và Trước đó; nhóm nào trống thì bỏ. */
export function NoticeList({ items, onOpen = () => {} }: { items: readonly Notice[]; onOpen?: () => void }) {
  const groups = [
    { title: 'Mới', items: items.filter((item) => !item.read) },
    { title: 'Trước đó', items: items.filter((item) => item.read) },
  ].filter((group) => group.items.length > 0)
  return groups.map((group) => (
    <section key={group.title}>
      <h2 className="px-3.5 pb-1 pt-2 text-[14px] font-extrabold text-muted">{group.title}</h2>
      <ul className="grid gap-1">
        {group.items.map((notice) => (
          <NoticeRow key={notice.id} notice={notice} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  ))
}

export function MarkAllRead() {
  const { unread, markRead } = useNotices()
  if (unread === 0) return null
  return (
    <button type="button" onClick={() => markRead()} className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap px-1 text-[15px] font-extrabold text-apc-blue hover:underline">
      <Icon name="done_all" className="text-[20px]" />
      Đánh dấu đã đọc hết
    </button>
  )
}
