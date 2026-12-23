import { ActionMenu } from '../../../../components/ActionMenu'
import { Button } from '../../../../components/Button'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { formatTime } from '../../../../lib/format'
import { ATTENDANCE_LABELS, BUSY_LABELS, placeOf } from '../attendanceState'
import type { AttendanceRow, AttendanceStatus } from '../types'

const CHOICES = ['PRESENT', 'EXCUSED', 'ABSENT'] as const
const TONES: Record<AttendanceStatus, string> = {
  NOT_MARKED: 'bg-soft text-ink hover:bg-apc-blue-pale',
  PRESENT: 'bg-apc-blue text-paper',
  EXCUSED: 'bg-apc-gold text-ink',
  ABSENT: 'bg-apc-red-pale text-apc-red-deep',
}
const KEY = 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-extrabold transition-colors disabled:pointer-events-none'

type ItemProps = {
  row: AttendanceRow
  disabled: boolean
  /** lượt bấm của dòng này chưa tới máy chủ, và vì sao */
  waiting: 'network' | 'server' | null
  /** người khác vừa ghi khác */
  note: string | undefined
  selected: boolean
  onSelect: () => void
  onChange: (change: { to?: AttendanceStatus; noPhoto?: boolean }) => void
  onRetry: () => void
}

/** Một bạn trong danh sách điểm danh. Máy tính có ba nút; điện thoại một nút lớn, việc ít dùng nằm trong ba chấm. */
export function AttendanceItem({ row, disabled, waiting, note, selected, onSelect, onChange, onRetry }: ItemProps) {
  const { fullName, attendanceStatus: status, checkedInAt } = row
  /** Bấm lại nút đang chọn để gỡ. Lỡ chạm đúp thì chỉ tính lần đầu, không thì vừa ghi xong đã gỡ. */
  const press = (choice: AttendanceStatus, clicks = 1) => clicks < 2 && onChange({ to: status === choice ? 'NOT_MARKED' : choice })
  const time = checkedInAt && formatTime(checkedInAt)

  return (
    <li className={waiting ? 'attendance-row bg-apc-red-pale' : selected ? 'attendance-row bg-apc-blue-pale' : 'attendance-row'}>
      <label className="grid h-11 w-9 shrink-0 cursor-pointer place-items-center max-md:hidden">
        <input type="checkbox" className="h-[22px] w-[22px] accent-apc-blue" aria-label={`Chọn ${fullName}`} disabled={disabled} checked={selected} onChange={onSelect} />
      </label>
      <PersonAvatar name={fullName} src={row.avatarUrl} size={40} />
      <div className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
        <p className="font-extrabold">{fullName}</p>
        {waiting ? (
          <p role="status" className="text-[14.5px] font-bold text-apc-red-deep">
            {waiting === 'network' ? 'Chưa lưu được vì mạng đang yếu' : 'Chưa lưu được vì máy chủ đang bận'}
          </p>
        ) : (
          <p className="text-[14.5px] text-muted">
            <span className={row.kind === 'MEMBER' && row.studentId ? 'max-md:hidden' : ''}>{placeOf(row)}</span>
            {row.studentId && (
              <>
                <span className={row.kind === 'MEMBER' ? 'max-md:hidden' : ''}>, </span>
                {row.studentId}
              </>
            )}
          </p>
        )}
        {row.noPhoto && (
          <p className="flex items-center gap-1 text-[14px] font-extrabold text-[#6B4700]">
            <Icon name="no_photography" className="text-[17px]" />
            Không đăng ảnh
          </p>
        )}
        {row.busy && status !== 'PRESENT' && (
          <p className="text-[14px] font-bold text-[#6B4700]">
            Đã báo bận, {BUSY_LABELS[row.busy.reason]}
            {row.busy.note && <span className="font-normal">: “{row.busy.note}”</span>}
          </p>
        )}
        {note && (
          <p role="status" className="text-[14px] font-bold text-apc-red-deep">
            {note}
          </p>
        )}
      </div>

      {waiting && (
        <Button type="button" variant="blue" className="!min-h-12" onClick={onRetry}>
          <Icon name="refresh" className="text-[20px]" />
          Thử lại
        </Button>
      )}
      {/* đang chờ gửi thì nhường chỗ cột giờ cho nút Thử lại, tên không bị bóp */}
      {!waiting && <p className="w-[66px] shrink-0 lg:max-xl:w-[52px] text-[15px] text-muted max-md:hidden">{status === 'PRESENT' ? time : status === 'EXCUSED' ? 'Có phép' : ''}</p>}
      <div role="group" aria-label={`Điểm danh ${fullName}`} className="flex shrink-0 gap-1.5 max-md:hidden">
        {CHOICES.map((choice) => {
          const active = status === choice
          return (
            <button key={choice} type="button" disabled={disabled} aria-pressed={active} onClick={(event) => press(choice, event.detail)} className={`${KEY} min-h-11 rounded-[9px] px-3.5 text-[15px] lg:max-xl:px-2.5 ${TONES[active ? choice : 'NOT_MARKED']}`}>
              {active && choice === 'PRESENT' && <Icon name="check" className="text-[20px]" />}
              {ATTENDANCE_LABELS[choice]}
            </button>
          )
        })}
      </div>

      <div className="flex shrink-0 items-center md:hidden [&_.btn-square]:!w-11 [&_.btn-square>span]:rotate-90">
        {!waiting && (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={status !== 'NOT_MARKED'}
            aria-label={`${status === 'NOT_MARKED' ? 'Có mặt' : ATTENDANCE_LABELS[status]}${status === 'PRESENT' && time ? ` lúc ${time}` : ''}: ${fullName}`}
            onClick={(event) => press(status === 'NOT_MARKED' ? 'PRESENT' : status, event.detail)}
            className={`${KEY} min-h-12 min-w-[104px] rounded-[11px] px-2 text-[15.5px] ${TONES[status]}`}
          >
            {status === 'PRESENT' && <Icon name="check" className="text-[20px]" />}
            {status === 'PRESENT' ? (time ?? 'Có mặt') : status === 'EXCUSED' ? 'Có phép' : status === 'ABSENT' ? 'Vắng' : 'Có mặt'}
          </button>
        )}
        {!disabled && !waiting && (
          <ActionMenu
            compact
            label={`Việc khác với ${fullName}`}
            items={[
              ...CHOICES.filter((choice) => choice !== status && choice !== 'PRESENT').map((choice) => ({ label: ATTENDANCE_LABELS[choice], icon: choice === 'EXCUSED' ? 'event_busy' : 'person_off', onClick: () => press(choice) })),
              ...(status === 'NOT_MARKED' ? [] : [{ label: 'Bỏ đánh dấu', icon: 'undo', onClick: () => press(status) }]),
              { label: row.noPhoto ? 'Cho đăng ảnh' : 'Không đăng ảnh', icon: row.noPhoto ? 'photo_camera' : 'no_photography', onClick: () => onChange({ noPhoto: !row.noPhoto }) },
            ]}
          />
        )}
      </div>
    </li>
  )
}
