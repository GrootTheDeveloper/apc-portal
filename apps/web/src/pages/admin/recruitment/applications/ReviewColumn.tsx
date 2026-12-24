import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import type { ApplicationListItem, RecruitmentInvite } from '../../../recruitment/types'
import { applicationSummary, capitalize, cardNote, cohortLabel, columnLinkClass, columnOf, departmentLabel } from '../board'

/** Mỗi cột hiện chừng này thẻ, còn lại bấm mới mở. Chỉ dư một thẻ thì hiện luôn. */
const FIRST_CARDS = 4

/** Một cột của bảng xét đơn; điện thoại thì bỏ nền và tên cột, vì ô chọn bước phía trên đã nói tên. */
export function Column({ label, footer, className, children }: { label: string; footer?: ReactNode; className: string; children: ReactNode[] }) {
  const [open, setOpen] = useState(false)
  const count = children.length
  const short = count > FIRST_CARDS + 1 && !open
  return (
    <section aria-label={`${label}, ${count} bạn`} className={`min-w-0 md:rounded-xl md:border-t-4 md:bg-soft md:p-2.5 ${className}`}>
      <h2 className="mb-2 flex items-center justify-between px-1 font-display text-[18px] font-bold leading-tight max-md:sr-only">
        {label} <span>{count}</span>
      </h2>
      {count === 0 ? <p className="px-1 pb-1 text-[15px] text-muted">Chưa có đơn nào ở bước này.</p> : <ul className="grid gap-2">{short ? children.slice(0, FIRST_CARDS) : children}</ul>}
      {short && (
        <button type="button" className={columnLinkClass} onClick={() => setOpen(true)}>
          Xem {count - FIRST_CARDS} bạn nữa
        </button>
      )}
      {footer}
    </section>
  )
}

const NOTE_TONES = { plain: 'text-muted', good: 'text-apc-blue-deep', todo: 'text-[#6b4700]' }

type ApplicationCardProps = {
  roundId: string
  item: ApplicationListItem
  /** các đơn cùng cột, để trong đơn có nút sang đơn trước, đơn sau */
  siblings: string[]
  viewerId: string | undefined
  selected: boolean
  onToggle: (() => void) | undefined
}

/** Thẻ của một đơn: bấm vào đâu cũng mở đơn, trừ ô đánh dấu. */
export function ApplicationCard({ roundId, item, siblings, viewerId, selected, onToggle }: ApplicationCardProps) {
  const accepted = columnOf(item) === 'accepted'
  const note = accepted ? null : cardNote(item, viewerId)
  return (
    <li className={`relative rounded-[10px] p-2.5 ${selected ? 'bg-paper shadow-[inset_0_0_0_2px_#1568C9]' : 'bg-paper shadow-[inset_0_0_0_1px_#d5dde8] hover:bg-apc-blue-pale'}`}>
      <div className="flex items-center gap-2.5">
        <PersonAvatar name={item.applicantName} size={34} className="lg:max-xl:hidden" />
        <div className="min-w-0 flex-1 leading-snug">
          <Link
            to={`/admin/recruitment/${roundId}/applications/${item.id}`}
            state={{ siblings }}
            className="block font-extrabold outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:shadow-[inset_0_0_0_3px_#1568C9]"
          >
            {item.applicantName}
          </Link>
          <p className="text-[14.5px] text-muted">{accepted ? cohortLabel(item.cohort) : applicationSummary(item)}</p>
        </div>
        {accepted ? (
          <Icon name="chevron_right" className="text-[20px]" />
        ) : (
          onToggle && (
            <label className="relative z-[1] -mr-1 grid h-11 w-11 shrink-0 cursor-pointer place-items-center self-start">
              <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Chọn ${item.applicantName}`} className="h-[21px] w-[21px] cursor-pointer accent-apc-blue" />
            </label>
          )
        )}
      </div>
      {note && (
        <CardFoot tone={note.tone} invited={item.source === 'INVITE'}>
          {note.text}
        </CardFoot>
      )}
    </li>
  )
}

function CardFoot({ tone, invited, children }: { tone: keyof typeof NOTE_TONES; invited: boolean; children: string }) {
  return (
    <p className={`mt-1 flex items-start justify-between gap-2 text-[14.5px] font-bold leading-snug ${NOTE_TONES[tone]}`}>
      {children}
      {invited && <span className="admin-badge admin-badge-blue">Được mời</span>}
    </p>
  )
}

/** Thẻ của một bạn được mời mà chưa điền đơn: bấm để đổi link hoặc bỏ lời mời. */
export function InviteCard({ invite, onOpen }: { invite: RecruitmentInvite; onOpen: () => void }) {
  return (
    <li className="relative rounded-[10px] bg-paper p-2.5 shadow-[inset_0_0_0_1px_#d5dde8] hover:bg-apc-blue-pale">
      <div className="flex items-center gap-2.5">
        <PersonAvatar name={invite.fullName} size={34} className="lg:max-xl:hidden" />
        <div className="min-w-0 flex-1 leading-snug">
          <button type="button" onClick={onOpen} className="block text-left font-extrabold outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:shadow-[inset_0_0_0_3px_#1568C9]">
            {invite.fullName}
          </button>
          <p className="text-[14.5px] text-muted">{capitalize(departmentLabel(invite.department))}</p>
        </div>
      </div>
      <CardFoot tone="todo" invited>
        Chưa điền đơn
      </CardFoot>
    </li>
  )
}
