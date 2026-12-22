import { type ReactNode, useState } from 'react'

import { Button } from '../../../../components/Button'
import { FieldError } from '../../../../components/FieldError'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { formatDateTime } from '../../../../lib/format'
import { shortName } from '../../../portal/feed/text'
import { type Edit, type Handover, type Line, taskIcon } from './handover'

export type StepProps = {
  lines: readonly Line[]
  people: Handover['people']
  labels: ReadonlyMap<string, string>
  /** đã lên lịch: chỉ còn đổi được người chưa bấm Đã nhận */
  scheduled: boolean
  /** năm đã khóa, chỉ để xem */
  readOnly: boolean
  /** lỗi của từng dòng theo khóa */
  errors: Record<string, string[] | undefined>
  onEdit: (key: string, change: Edit) => void
}

const Accepted = ({ at }: { at: string }) => (
  <span className="flex items-center gap-1 text-[14.5px] font-bold text-[#0b4a94]">
    <Icon name="check_circle" className="text-[18px]" />
    Đã nhận {formatDateTime(at)}
  </span>
)

/** Ô chọn người nhận: chưa có thì viền đỏ, có rồi thì nền xanh nhạt kèm ảnh. */
function Receiver({ line, people, labels, scheduled, readOnly, errors, onEdit }: StepProps & { line: Line }) {
  const { to } = line
  // Người vừa ra trường vẫn hiện đúng tên cho tới khi chọn người khác.
  const missing = to && !people.some(({ id }) => id === to.id) ? to : null
  const messages = errors[line.key]
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1">
      <label className={`select-pale w-full ${to ? '' : 'receiver-empty'}`}>
        {to ? <PersonAvatar name={to.fullName} src={to.avatarUrl} size={28} /> : <Icon name="person_add" className="text-[20px]" />}
        <span className="sr-only">Người nhận {line.title}</span>
        <select className="w-0 flex-1" value={to?.id ?? ''} disabled={readOnly || !!line.acceptedAt} aria-invalid={!!messages} onChange={(event) => onEdit(line.key, { toUserId: event.target.value || null })}>
          {(!to || !scheduled) && <option value="">Chọn người nhận</option>}
          {missing && <option value={missing.id}>{missing.fullName}</option>}
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {labels.get(person.id)}
            </option>
          ))}
        </select>
        <Icon name="arrow_drop_down" className="text-[22px]" />
      </label>
      <FieldError messages={messages} />
      {line.acceptedAt ? <Accepted at={line.acceptedAt} /> : scheduled && to && <span className="text-[14.5px] text-muted">Chưa bấm Đã nhận</span>}
    </div>
  )
}

function Note({ line, placeholder, readOnly, onEdit }: Pick<StepProps, 'readOnly' | 'onEdit'> & { line: Line; placeholder: string }) {
  return (
    <input
      aria-label={`Lời dặn cho ${line.title}`}
      className={`${inputClass} min-w-0`}
      placeholder={placeholder}
      maxLength={1000}
      value={line.note ?? ''}
      disabled={readOnly || !!line.acceptedAt}
      onChange={(event) => onEdit(line.key, { note: event.target.value })}
    />
  )
}

function Panel({ title, note, action, children, footer }: { title: string; note?: string; action?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-[#d5dde8]">
      <div className={note ? 'flex flex-wrap items-center justify-between gap-2 px-4 py-3' : 'sr-only'}>
        <div>
          <h2 className="font-display text-[21px] font-bold leading-tight">{title}</h2>
          <p className="text-[15px] text-muted">{note}</p>
        </div>
        {action}
      </div>
      <ul className={note ? '' : '[&>li:first-child]:border-t-0'}>{children}</ul>
      {footer && <div className="border-t border-[#d5dde8] px-4 py-2.5 text-muted">{footer}</div>}
    </section>
  )
}

const rowClass = (red: boolean) => `border-t border-[#d5dde8] px-4 py-2.5 ${red ? 'bg-[#fdece7]' : ''}`

export function PeopleStep({ unseated, ...props }: StepProps & { unseated: readonly string[] }) {
  return (
    <Panel title="Người mới" note="Bạn chọn người cho từng vai và ghi lại lời dặn. Bạn nào làm tiếp nhiệm kỳ mới thì chọn lại chính bạn ấy nhé." footer="Nếu bạn nào đã ra trường mà vẫn còn giữ vai thì dòng đó sẽ được tô đỏ.">
      {props.lines.map((line) => (
        <li key={line.key} className={rowClass(line.fromLeft)}>
          <div className="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[1fr_230px]">
            <div className="min-w-0 leading-snug">
              <b>{line.title}</b>
              <p className={`text-[14.5px] ${line.fromLeft ? 'font-bold text-apc-red-deep' : 'text-muted'}`}>
                {line.from ? `Đang giữ: ${shortName(line.from.fullName)}${line.fromLeft ? ', đã ra trường' : ''}` : 'Hiện chưa có ai giữ'}
              </p>
            </div>
            <Receiver line={line} {...props} />
            <div className="sm:col-span-2">
              <Note line={line} placeholder="Lời dặn" {...props} />
            </div>
          </div>
        </li>
      ))}
      {unseated.length > 0 && (
        <li className="border-t border-[#d5dde8] bg-apc-gold-pale px-4 py-2.5 font-bold">
          {unseated.map(shortName).join(', ')} đang ở Ban Chủ nhiệm nhưng chưa ghi chức danh nên chưa có trong danh sách này. Bạn ghi chức danh ở mục Phân quyền giúp nhé.
        </li>
      )}
    </Panel>
  )
}

export function TasksStep({ chair, ...props }: StepProps & { chair: Line['to'] }) {
  const { lines, scheduled, readOnly, onEdit } = props
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const waiting = lines.filter((line) => !line.to)

  function add() {
    if (!title.trim()) return
    onEdit(`OTHER:${crypto.randomUUID()}`, { title: title.trim() })
    setTitle('')
    setAdding(false)
  }

  return (
    <Panel
      title="Việc đang dở"
      note={scheduled ? 'Danh sách đã chốt lúc lên lịch.' : 'Danh sách này tự động gom và cập nhật đến lúc bạn lên lịch.'}
      action={
        !scheduled && !readOnly && waiting.length > 0 && (
          <div className="grid justify-items-end">
            <Button variant="outline" disabled={!chair} onClick={() => waiting.forEach((line) => onEdit(line.key, { toUserId: chair!.id }))}>
              <Icon name="done_all" className="text-[20px]" />
              Giao tất cả cho Chủ nhiệm mới
            </Button>
            {!chair && <span className="text-[14.5px] text-muted">Bạn chọn Chủ nhiệm mới ở bước 1 trước nhé.</span>}
          </div>
        )
      }
      footer={
        !scheduled && !readOnly &&
        (adding ? (
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Tên việc khác"
              className={`${inputClass} !w-auto min-w-0 flex-1 basis-[220px]`}
              placeholder="Ví dụ: Trả lại loa mượn của Khoa"
              maxLength={160}
              value={title}
              autoFocus
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) add()
                if (event.key === 'Escape') setAdding(false)
              }}
            />
            <Button variant="outline" onClick={() => setAdding(false)}>
              Thôi
            </Button>
            <Button variant="blue" disabled={!title.trim()} onClick={add}>
              Thêm
            </Button>
          </div>
        ) : (
          <button type="button" className="inline-flex min-h-11 items-center gap-2 font-extrabold text-apc-blue hover:underline" onClick={() => setAdding(true)}>
            <Icon name="add" className="text-[20px]" />
            Thêm việc khác
          </button>
        ))
      }
    >
      {lines.map((line) => (
        <li key={line.key} className={`${rowClass(!line.to)} grid items-center gap-x-3 gap-y-2 sm:grid-cols-[1fr_minmax(120px,190px)_210px]`}>
          <div className="flex min-w-0 items-center gap-3 leading-snug">
            <Icon name={taskIcon(line.key)} className={`text-[24px] ${line.to ? 'text-apc-blue' : 'text-apc-red'}`} />
            <div className="min-w-0 flex-1">
              <b className="[overflow-wrap:anywhere]">{line.title}</b>
              <p className={`text-[14.5px] ${line.to ? 'text-muted' : 'text-apc-red-deep'}`}>{[line.state, !line.to && (line.state ? 'chưa có người nhận' : 'Chưa có người nhận')].filter(Boolean).join(', ')}</p>
            </div>
            {line.key.startsWith('OTHER:') && !scheduled && !readOnly && (
              <button type="button" aria-label={`Bỏ việc ${line.title}`} className="grid h-11 w-11 place-items-center rounded-[9px] text-muted hover:bg-soft hover:text-apc-red-deep" onClick={() => onEdit(line.key, { removed: true })}>
                <Icon name="close" className="text-[20px]" />
              </button>
            )}
          </div>
          <Note line={line} placeholder="Dặn người nhận" {...props} />
          <Receiver line={line} {...props} />
        </li>
      ))}
    </Panel>
  )
}

export function AssetsStep(props: StepProps) {
  const { lines, readOnly, onEdit } = props
  return (
    <Panel title="Đồ dùng chung" footer="Tụi mình gợi ý sẵn người nhận vai của bạn đang giữ, bạn đổi người khác cũng được. Với tiền quỹ, bạn thêm một việc ở bước 2 rồi ghi số dư, đường dẫn bảng tính và ghi rõ nếu còn nợ ai nhé.">
      {lines.length === 0 && <li className="border-t border-[#d5dde8] px-4 py-3 text-muted">CLB chưa ghi món đồ chung nào. Bạn thêm ở Tài khoản, mục Đồ dùng chung nhé.</li>}
      {lines.map((line) => (
        <li key={line.key} className={`${rowClass(!line.to)} grid items-center gap-x-3 gap-y-2 md:grid-cols-[1fr_minmax(230px,1.3fr)_1.2fr]`}>
          <b className="[overflow-wrap:anywhere]">{line.title}</b>
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0">{line.from ? shortName(line.from.fullName) : 'Chưa có ai'}</span>
            <Icon name="arrow_forward" className="text-[20px] text-apc-blue" />
            <div className="min-w-0 flex-1">
              <Receiver line={line} {...props} />
            </div>
          </div>
          {line.from && line.from.id === line.to?.id ? (
            <span className="text-muted">Vẫn bạn này giữ</span>
          ) : (
            <label className="flex min-h-11 items-center gap-2.5 font-bold">
              <input type="checkbox" checked={!!line.oldRemovedAt} disabled={readOnly} onChange={(event) => onEdit(line.key, { oldRemoved: event.target.checked })} className="h-[21px] w-[21px] shrink-0 accent-apc-blue" />
              Đã gỡ người cũ và đổi mật khẩu
              <span className="sr-only">: {line.title}</span>
            </label>
          )}
        </li>
      ))}
    </Panel>
  )
}
