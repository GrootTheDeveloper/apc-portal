import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { api } from '../../../lib/api'
import { type PageState, WEBSITE } from './types'

export type Published = { text: string; path: string }

type PublishDialogProps = {
  open: boolean
  /** những trang có chỗ mới */
  pages: PageState[]
  /** lưu nốt phần đang gõ trước khi đưa lên, trả về các trang với `updatedAt` mới nhất */
  prepare?: () => Promise<PageState[]>
  onClose: () => void
  onDone: (published: Published) => void
  onReload: () => void
}

/** Hộp "Đưa lên web": kể từng chỗ sẽ đổi, gom theo trang. */
export function PublishDialog({ open, pages, prepare, onClose, onDone, onReload }: PublishDialogProps) {
  const total = pages.reduce((sum, page) => sum + page.changes.length, 0)
  return (
    <ConfirmDialog
      open={open}
      title="Đưa lên web"
      description={
        <>
          <p>Khách truy cập sẽ thấy {total} thay đổi mới:</p>
          {pages.map((page) => (
            <section key={page.key} className="mt-3">
              <h3 className="font-display text-[18px] font-bold leading-tight">{page.title}</h3>
              <ul className="mt-2 grid gap-2.5">
                {page.changes.map((change) => (
                  <li key={change.title} className="flex gap-2.5">
                    <Icon name="check_circle" className="text-[22px] text-apc-blue" />
                    <span>
                      <b>{change.title}</b>
                      <span className="block text-[15px] text-muted">{change.note}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      }
      confirmLabel="Đưa lên web"
      confirmIcon="publish"
      reason="none"
      onConfirm={async () => {
        const sending = prepare ? await prepare() : pages
        const done = await api<{ pages: number; changes: number }>(`${WEBSITE}/publish`, { body: { pages: sending.map(({ key, updatedAt }) => ({ key, updatedAt })) } })
        onDone({ text: `${done.changes} thay đổi ở ${done.pages} trang đã được đưa lên web.`, path: sending[0]?.key === 'about' ? '/about' : sending[0]?.key === 'join' ? '/recruitment' : '/' })
      }}
      onClose={onClose}
      onReload={onReload}
    />
  )
}

/** Hộp báo đã đưa lên, kèm nút mở web. */
export function PublishedDialog({ title = 'Đã đưa lên web', published, onClose }: { title?: string; published: Published; onClose: () => void }) {
  return (
    <AdminModal small title={title} onClose={onClose}>
      <div className="flex items-center gap-4 pb-5">
        <Icon name="check_circle" className="text-[52px] text-apc-blue" />
        <p>
          {published.text}
          <br />
          Khách sẽ thấy ngay.
        </p>
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
        <a href={published.path} target="_blank" rel="noreferrer" className={buttonClass('primary')}>
          <Icon name="open_in_new" className="text-[20px]" />
          Mở web
          <span className="sr-only"> (mở tab mới)</span>
        </a>
      </div>
    </AdminModal>
  )
}
