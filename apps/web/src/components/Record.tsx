import { Fragment, type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

import { Icon } from './Icon'
import { revealActiveTab } from './revealActiveTab'

// Trang hồ sơ (thành viên, sự kiện, đợt tuyển): hàng trên cùng là nút về danh sách và tab của hồ sơ; dưới đó là đầu hồ sơ
// (tên, một dòng thông tin, nút hay dùng, Thao tác), rồi tới nội dung. Quy tắc: DESIGN.md.

export type RecordTab = { label: string; to: string; active: boolean; icon?: string; count?: number }
export type RecordAction = { group: string; label: string; icon: string; danger?: boolean } & ({ to: string } | { onClick: () => void })

/** Nút Thao tác: gom mọi việc làm được trên hồ sơ. Từ hai nhóm trở lên thì hiện tên nhóm. */
function ActionMenu({ actions }: { actions: readonly RecordAction[] }) {
  const menu = useRef<HTMLDetailsElement>(null)
  const close = () => {
    if (menu.current) menu.current.open = false
  }
  // Chọn một mục: con trỏ về nút Thao tác, để đóng modal vừa mở thì quay lại đúng chỗ này.
  const pick = () => {
    close()
    menu.current?.querySelector('summary')?.focus()
  }
  const groups = [...new Set(actions.map((action) => action.group))]
  return (
    <details
      ref={menu}
      className="record-menu"
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && close()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !menu.current?.open) return
        close()
        menu.current.querySelector('summary')?.focus()
      }}
    >
      <summary>
        <Icon name="more_horiz" className="text-[20px]" />
        <span className="max-sm:sr-only">Thao tác</span>
        <Icon name="expand_more" className="text-[20px] max-sm:!hidden" />
      </summary>
      <div tabIndex={-1}>
        {groups.map((group) => (
          <Fragment key={group}>
            {groups.length > 1 && <p>{group}</p>}
            <ul>
              {actions
                .filter((action) => action.group === group)
                .map((action) => {
                  const content = (
                    <>
                      <Icon name={action.icon} className={action.danger ? 'text-[21px]' : 'text-[21px] text-apc-blue'} />
                      {action.label}
                    </>
                  )
                  return (
                    <li key={action.label} className={action.danger ? 'text-apc-red-deep' : ''}>
                      {'to' in action ? (
                        <Link to={action.to} onClick={pick}>
                          {content}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            pick()
                            action.onClick()
                          }}
                        >
                          {content}
                        </button>
                      )}
                    </li>
                  )
                })}
            </ul>
          </Fragment>
        ))}
      </div>
    </details>
  )
}

const noSubscribe = () => () => {}

/** Đưa tab cùng trang (giữ trên URL bằng `?tab=`) lên hàng trên cùng của khung (AreaLayout chừa sẵn chỗ). */
export function RecordBar({ tabs }: { tabs: readonly RecordTab[] }) {
  // useSyncExternalStore: lần vẽ đầu khung có thể chưa gắn xong, React tự đọc lại sau khi gắn.
  const slot = useSyncExternalStore(noSubscribe, () => document.getElementById('record-tabs'))
  const active = tabs.find((tab) => tab.active)?.to
  useEffect(revealActiveTab, [slot, active])
  if (!slot) return null
  return createPortal(
    tabs.map((tab) => (
      <Link key={tab.label} to={tab.to} aria-current={tab.active ? 'page' : undefined}>
        {tab.icon && <Icon name={tab.icon} className="text-[19px]" />}
        <span>
          {tab.label}
          {!!tab.count && ` ${tab.count}`}
        </span>
      </Link>
    )),
    slot,
  )
}

type RecordHeadProps = {
  /** ảnh người hoặc ảnh buổi */
  media?: ReactNode
  title: string
  /** một dòng thông tin dưới tên */
  sub?: ReactNode
  /** nhãn tình trạng */
  badge?: ReactNode
  /** tối đa hai nút hay dùng, đứng trước Thao tác */
  children?: ReactNode
  actions?: readonly RecordAction[]
  /** có viền, dùng cho hồ sơ người */
  boxed?: boolean
}

/** Đầu trang hồ sơ, đứng yên ở mọi tab. */
export function RecordHead({ media, title, sub, badge, children, actions = [], boxed = false }: RecordHeadProps) {
  return (
    <header className={`record-head ${boxed ? 'record-head-boxed' : ''}`}>
      {media}
      <div className="min-w-0 flex-1 basis-[200px] max-sm:basis-[140px]">
        <h1>{title}</h1>
        {sub && <p className="text-muted">{sub}</p>}
        {badge && <p className="mt-1.5 flex flex-wrap items-center gap-2">{badge}</p>}
      </div>
      {(children || actions.length > 0) && (
        <div className="record-head-actions">
          {children}
          {actions.length > 0 && <ActionMenu actions={actions} />}
        </div>
      )}
    </header>
  )
}

/** Giá trị trống ghi rõ bằng chữ thay cho dấu gạch. */
const orEmpty = (value: ReactNode, empty = 'Chưa có thông tin') =>
  value === null || value === undefined || value === false || value === '' ? <i className="text-[14px] text-muted">{empty}</i> : value

/** Một dòng: nhãn, giá trị, thao tác của riêng dòng đó. */
export function RecordRow({ label, children, action, empty }: { label: string; children?: ReactNode; action?: ReactNode; empty?: string }) {
  return (
    <div className="record-row">
      <dt>{label}</dt>
      <dd>{orEmpty(children, empty)}</dd>
      {action && <dd className="record-action">{action}</dd>}
    </div>
  )
}

/** Một mục của cột phải: icon, tên mục viết hoa, thao tác của cả mục. */
export function RecordSection({ icon, title, action, children }: { icon: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="record-group">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2>
          <Icon name={icon} className="text-[19px]" />
          {title}
        </h2>
        {action && <div className="record-action">{action}</div>}
      </div>
      {children}
    </section>
  )
}

/**
 * Khung của trang hồ sơ. Tab Thông tin (mặc định) là hai cột: trái nhận diện và thông tin nền, phải các mục tóm tắt.
 * Các tab còn lại (`strip`): cột trái thu thành một dải nhận diện gọn phía trên, nội dung chiếm hết chiều ngang.
 */
export function RecordFrame({ side, strip, children }: { side: ReactNode; strip?: ReactNode; children: ReactNode }) {
  return (
    <div className={`record ${strip ? 'record-brief' : ''}`}>
      {strip ? <div className="record-strip">{strip}</div> : <aside className="record-side">{side}</aside>}
      <div className="record-main">{children}</div>
    </div>
  )
}

/** Dòng thời gian: mỗi mục có giờ, người làm, biểu tượng trên đường dọc và thẻ nội dung; nhóm theo ngày. */
export function RecordTimeline({ days }: { days: { day: string; items: { id: string; time: string; by: string; icon: string; node: ReactNode }[] }[] }) {
  return (
    <div className="grid gap-4 pt-2">
      {days.map(({ day, items }) => (
        <section key={day}>
          <h3 className="flex items-center gap-3 text-[16px] font-bold">
            {day}
            <span className="h-px flex-1 bg-[var(--line)]" />
            <span className="text-[14px] font-normal text-muted">{items.length} việc</span>
          </h3>
          <ol className="record-timeline">
            {items.map((item) => (
              <li key={item.id}>
                <div className="text-right text-[14px] text-muted">
                  <b className="block text-ink">{item.time}</b>
                  <span className="[overflow-wrap:anywhere]">{item.by}</span>
                </div>
                <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-apc-blue-pale text-apc-blue-deep">
                  <Icon name={item.icon} className="text-[20px]" />
                </span>
                <div className="min-w-0 rounded-md border border-[var(--line)] px-3 py-2">{item.node}</div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}
