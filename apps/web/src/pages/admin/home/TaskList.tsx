import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { ZaloButton } from '../../../components/ZaloButton'
import type { TaskLine } from './today'

/** Điện thoại hiện ngần này dòng, còn lại nằm sau nút xem thêm. */
const PHONE_ROWS = 5

const rowClass = 'flex items-center gap-[11px] border-[#D5DDE8] py-2.5 max-lg:border-b lg:border-t'
const actionSize = 'shrink-0 max-lg:[&_.material-symbols-outlined]:hidden [&_.btn]:!px-[13px] lg:[&_.btn]:!min-h-10 lg:[&_.btn]:!px-3.5 lg:[&_.btn]:!text-[15px]'

function Action({ action }: { action: NonNullable<TaskLine['action']> }) {
  return (
    <Link to={action.to} className={buttonClass('blue')}>
      {action.icon && <Icon name={action.icon} className="text-[20px]" />}
      <span className={action.phoneLabel && 'max-lg:hidden'}>{action.label}</span>
      {action.phoneLabel && <span className="lg:hidden">{action.phoneLabel}</span>}
    </Link>
  )
}

function Note({ line }: { line: TaskLine }) {
  if (line.links) {
    return line.links.map((link, index) => (
      <span key={link.text}>
        {index > 0 && ', '}
        {link.to ? (
          <Link to={link.to} className="tap inline-block min-h-6 font-extrabold text-apc-blue hover:underline">
            {link.text}
          </Link>
        ) : (
          link.text
        )}
      </span>
    ))
  }
  return (
    <>
      <span className={line.phoneNote && 'max-lg:hidden'}>
        {line.progress && <progress aria-hidden max={line.progress.total} value={line.progress.done} className="seat-bar mr-[9px] !inline-block !w-[190px] align-middle" />}
        {line.note}
      </span>
      {line.phoneNote && <span className="lg:hidden">{line.phoneNote}</span>}
    </>
  )
}

function Row({ line, department, hiddenOnPhone }: { line: TaskLine; department: boolean; hiddenOnPhone: boolean }) {
  const urgent = department ? line.due?.text === 'Quá hạn' : line.due?.urgent
  const square = `h-[42px] w-[42px] shrink-0 place-items-center rounded-[11px] font-display text-[21px] font-bold leading-none ${urgent ? 'bg-apc-red text-paper' : 'bg-soft text-ink'}`
  return (
    <li className={`${rowClass} ${department ? 'lg:gap-[15px] lg:px-[18px] lg:py-[15px]' : 'lg:gap-3.5 lg:px-4'} ${hiddenOnPhone ? 'max-lg:hidden' : ''}`}>
      <span aria-hidden={department} className={`grid ${square} ${department ? 'lg:hidden' : 'lg:h-11 lg:w-11 lg:text-[22px]'}`}>
        {line.count}
      </span>
      {department && <IconSquare name={line.icon} urgent={urgent ?? false} />}
      <div className="min-w-0 flex-1 max-lg:leading-[1.3]">
        <h2 className={`text-[16px] font-extrabold [overflow-wrap:anywhere] ${department ? 'lg:text-[17.5px]' : 'lg:text-[16.5px]'}`}>{line.title}</h2>
        <p className="text-[14.5px] text-muted [overflow-wrap:anywhere] lg:text-[15px]">
          <Note line={line} />
        </p>
      </div>
      {!department && line.due && <span className={`w-24 shrink-0 text-right text-[14.5px] font-extrabold max-lg:hidden ${urgent ? 'text-apc-red-deep' : 'text-muted'}`}>{line.due.text}</span>}
      {(line.action || line.zalo) && (
        <div className={actionSize}>
          {line.zalo && <ZaloButton phone={line.zalo.phone} text={line.zalo.text} />}
          {line.action && <Action action={line.action} />}
        </div>
      )}
    </li>
  )
}

function IconSquare({ name, urgent, always = false }: { name: string; urgent: boolean; always?: boolean }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center lg:h-[52px] lg:w-[52px] lg:rounded-xl ${always ? 'h-[42px] w-[42px] rounded-[11px]' : 'max-lg:hidden'} ${urgent ? 'bg-apc-red text-paper' : 'bg-soft text-apc-blue'}`}>
      <Icon name={name} className="text-[24px] lg:text-[27px]" />
    </span>
  )
}

export type LiveRow = { id: string; title: string; note: string; phoneNote: string }

/** Danh sách việc. `live` là các sự kiện hôm nay của ban, chỉ màn trưởng ban đưa vào đây; Ban Chủ nhiệm có dải đỏ riêng. */
export function TaskList({ lines, live = [], department = false, className = '' }: { lines: TaskLine[]; live?: LiveRow[]; department?: boolean; className?: string }) {
  const [expanded, setExpanded] = useState(false)
  const more = lines.length - PHONE_ROWS
  return (
    <div className={className}>
      <ul>
        {live.map((event) => (
          <li key={event.id} className={`${rowClass} lg:gap-[15px] lg:bg-[#FDF1EE] lg:px-[18px] lg:py-[15px]`}>
            <IconSquare name="qr_code_2" urgent always />
            <div className="min-w-0 flex-1 max-lg:leading-[1.3]">
              <h2 className="text-[16px] font-extrabold lg:text-[17.5px]">{event.title}</h2>
              <p className="text-[14.5px] text-muted [overflow-wrap:anywhere] lg:text-[15px]">
                <span className="max-lg:hidden">{event.note}</span>
                <span className="lg:hidden">{event.phoneNote}</span>
              </p>
            </div>
            <div className={actionSize}>
              <Action action={{ label: 'Mở điểm danh', phoneLabel: 'Mở', to: `/admin/events/${event.id}/attendance` }} />
            </div>
          </li>
        ))}
        {lines.map((line, index) => (
          <Row key={line.kind} line={line} department={department} hiddenOnPhone={!expanded && index >= PHONE_ROWS} />
        ))}
      </ul>
      {more > 0 && !expanded && (
        <p className="mt-1.5 text-center lg:hidden">
          <Button type="button" variant="text" onClick={() => setExpanded(true)}>
            <Icon name="expand_more" className="text-[20px]" />
            Xem thêm {more} việc
          </Button>
        </p>
      )}
    </div>
  )
}
