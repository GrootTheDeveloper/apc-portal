import { type ReactNode, useState } from 'react'

import type { AutoSave } from '../hooks/useAutoSave'
import { formatTime } from '../lib/format'
import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { ConfirmDialog } from './ConfirmDialog'
import { Icon } from './Icon'

type PublishBarProps = {
  /** kết quả của `useAutoSave` */
  save: AutoSave
  /** trang "Xem như khách", mở ở tab mới */
  previewTo?: string
  /** chữ trên nút đỏ: "Đưa lên web", "Đăng bài", "Gửi duyệt" */
  label: string
  /** những chỗ sẽ đổi khi đưa ra ngoài, liệt kê trong hộp hỏi lại */
  changes: readonly { title: string; note?: string }[]
  onPublish: () => Promise<void>
  /** vì sao chưa đưa ra được; có thì nút đỏ xám đi và câu này hiện bên dưới */
  blocked?: string | undefined
  /** nút phụ đứng trước nút đỏ, vd "Trả lại" của người duyệt */
  children?: ReactNode
}

/** Thanh của trang soạn để đưa ra ngoài: "Đã lưu 14:02", Xem như khách, một nút đỏ mở hộp kể những chỗ sẽ đổi. */
export function PublishBar({ save, previewTo, label, changes, onPublish, blocked, children }: PublishBarProps) {
  const [asking, setAsking] = useState(false)
  return (
    <div className="publish-bar">
      <SaveNote save={save} />
      {previewTo && (
        <a href={previewTo} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
          <Icon name="visibility" className="text-[20px]" />
          Xem như khách
          <span className="sr-only"> (mở tab mới)</span>
        </a>
      )}
      {children}
      <Button type="button" disabled={!!blocked} aria-describedby={blocked ? 'publish-blocked' : undefined} onClick={() => setAsking(true)}>
        <Icon name="publish" className="text-[20px]" />
        {label}
      </Button>
      {blocked && (
        <p id="publish-blocked" className="w-full text-right text-[15px] text-muted">
          {blocked}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        title={label}
        description={
          <>
            <p>
              Bạn sắp {label.charAt(0).toLowerCase() + label.slice(1)} với {changes.length} chỗ mới:
            </p>
            <ul className="mt-3 grid gap-3">
              {changes.map((change) => (
                <li key={change.title} className="flex gap-2.5">
                  <Icon name="check_circle" className="text-[22px] text-apc-blue" />
                  <span>
                    <b>{change.title}</b>
                    {change.note && <span className="block text-[15px] text-muted">{change.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </>
        }
        confirmLabel={label}
        reason="none"
        onConfirm={async () => {
          // Phần vừa gõ chưa kịp tự lưu cũng phải có trong bản đưa ra.
          if (save.dirty) await save.flush()
          await onPublish()
        }}
        onClose={() => setAsking(false)}
      />
    </div>
  )
}

function SaveNote({ save }: { save: AutoSave }) {
  if (save.error) {
    const stale = save.error.status === 409
    return (
      <p role="alert" className="save-note text-apc-red-deep">
        <Icon name="cloud_off" className="text-[20px]" />
        {stale ? 'Có người vừa sửa bản này.' : 'Chưa lưu được.'}
        <button type="button" className="font-bold underline" onClick={() => (stale ? window.location.reload() : void save.flush().catch(() => {}))}>
          {stale ? 'Tải lại' : 'Thử lại'}
        </button>
      </p>
    )
  }
  return (
    <p className="save-note">
      {save.saving ? (
        'Đang lưu…'
      ) : save.dirty ? (
        'Chưa lưu'
      ) : (
        save.savedAt && (
          <>
            <Icon name="cloud_done" className="text-[20px] text-apc-blue" />
            Đã lưu {formatTime(save.savedAt)}
          </>
        )
      )}
    </p>
  )
}
