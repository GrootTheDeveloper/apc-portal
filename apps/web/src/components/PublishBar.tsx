import { type ReactNode, useState } from 'react'

import type { AutoSave } from '../hooks/useAutoSave'
import { isOffline } from '../lib/api'
import { formatDate, formatTime } from '../lib/format'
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
  /** câu đứng trước danh sách, khi "với N chỗ mới" không hợp nghĩa (đăng lần đầu, gửi duyệt) */
  intro?: string
  /** icon của nút đỏ, mặc định `publish`, bản `direct` là mũi tên quay lại */
  icon?: string
  /** phần hỏi thêm trong hộp, dưới danh sách */
  extra?: ReactNode
  onPublish: () => Promise<void>
  /** bản chưa công khai: bấm là lưu nốt rồi đi tiếp, không hỏi lại */
  direct?: boolean
  /** vì sao chưa đưa ra được; có thì nút đỏ xám đi và câu này hiện bên dưới */
  blocked?: string | undefined
  /** nút phụ đứng trước nút đỏ, vd "Trả lại" của người duyệt */
  children?: ReactNode
}

/** Thanh của trang soạn để đưa ra ngoài: "Đã lưu 14:02", Xem như khách, một nút đỏ mở hộp kể những chỗ sẽ đổi. */
export function PublishBar({ save, previewTo, label, changes, intro, extra, onPublish, direct = false, icon = direct ? 'arrow_back' : 'publish', blocked, children }: PublishBarProps) {
  const [asking, setAsking] = useState(false)
  async function publish() {
    // Luôn chờ lưu: phần vừa gõ, và cả lần tự lưu đang gửi dở, phải xong trước khi đưa ra. Không còn gì thì không gửi.
    await save.flush()
    await onPublish()
  }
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
      <Button type="button" disabled={!!blocked} aria-describedby={blocked ? 'publish-blocked' : undefined} onClick={() => (direct ? void publish().catch(() => {}) : setAsking(true))}>
        <Icon name={icon} className="text-[20px]" />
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
              {intro ?? `Bạn sắp ${label.charAt(0).toLowerCase() + label.slice(1)} với ${changes.length} chỗ mới:`}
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
            {extra}
          </>
        }
        confirmLabel={label}
        reason="none"
        onConfirm={publish}
        onClose={() => setAsking(false)}
        onReload={() => window.location.reload()}
      />
    </div>
  )
}

/** Tình trạng tự lưu của trang soạn. `since`: lần lưu trước khi mở trang, để mở ra đã biết bản đang xem lưu lúc nào. */
export function SaveNote({ save, since }: { save: AutoSave; since?: string | null | undefined }) {
  const savedAt = save.savedAt ?? since
  if (save.error) {
    const stale = save.error.status === 409
    return (
      <p role="alert" className="save-note !text-apc-red-deep">
        <Icon name="cloud_off" className="text-[20px]" />
        <span className="min-w-0">
          {stale ? 'Có người vừa sửa bản này, bạn tải lại để xem bản mới nhé.' : isOffline(save.error) ? 'Bạn đang mất mạng nên tụi mình chưa lưu được. Khi có mạng lại, tụi mình sẽ lưu tiếp.' : `Chưa lưu được. ${save.error.message}`}
        </span>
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
        savedAt && (
          <>
            <Icon name="cloud_done" className="text-[20px] text-apc-blue" />
            Đã lưu {formatDate(savedAt) === formatDate(new Date()) ? formatTime(savedAt) : formatDate(savedAt)}
          </>
        )
      )}
    </p>
  )
}
