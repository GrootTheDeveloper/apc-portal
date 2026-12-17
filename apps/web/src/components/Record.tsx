import { Fragment, type ReactNode, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

import { recordTabClass } from './buttonClass'
import { Icon } from './Icon'

// Trang hồ sơ (thành viên, sự kiện, đợt tuyển): hàng trên cùng là tab của hồ sơ và nút Thao tác; nội dung là một khung
// hai cột, trái là nhận diện và thông tin nền, phải là các mục tóm tắt. Quy tắc: DESIGN.md.

export type RecordTab = { label: string; to: string; active: boolean; count?: number }
export type RecordAction = { group: string; label: string; icon: string; danger?: boolean } & ({ to: string } | { onClick: () => void })

export function TabCount({ value }: { value: number }) {
  return <span className="grid h-6 min-w-6 place-items-center rounded-full bg-apc-blue-pale px-1.5 text-[13px] text-apc-blue-deep">{value}</span>
}

/** Nút Thao tác: gom mọi việc làm được trên hồ sơ, chia nhóm. */
function ActionMenu({ actions }: { actions: readonly RecordAction[] }) {
  const menu = useRef<HTMLDetailsElement>(null)
  const close = () => {
    if (menu.current) menu.current.open = false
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
        <Icon name="bolt" className="text-[20px]" />
        Thao tác
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-paper/25 px-1.5 text-[13px]">{actions.length}</span>
        <Icon name="arrow_drop_down" className="text-[20px]" />
      </summary>
      <div tabIndex={-1}>
        {groups.map((group) => (
          <Fragment key={group}>
            <p>{group}</p>
            <ul>
              {actions
                .filter((action) => action.group === group)
                .map((action) => {
                  const content = (
                    <>
                      <Icon name={action.icon} className="text-[20px]" />
                      {action.label}
                    </>
                  )
                  return (
                    <li key={action.label} className={action.danger ? 'text-apc-red' : ''}>
                      {'to' in action ? (
                        <Link to={action.to} onClick={close}>
                          {content}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            close()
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

/** Đưa tab và nút Thao tác của hồ sơ lên hàng trên cùng của khung (AreaLayout chừa sẵn hai chỗ). */
export function RecordBar({ tabs = [], actions }: { tabs?: readonly RecordTab[]; actions: readonly RecordAction[] }) {
  // useSyncExternalStore: lần vẽ đầu khung có thể chưa gắn xong, React tự đọc lại sau khi gắn.
  const tabSlot = useSyncExternalStore(noSubscribe, () => document.getElementById('record-tabs'))
  const actionSlot = useSyncExternalStore(noSubscribe, () => document.getElementById('record-actions'))
  if (!tabSlot || !actionSlot) return null
  return (
    <>
      {createPortal(
        tabs.map((tab) => (
          <Link key={tab.label} to={tab.to} aria-current={tab.active ? 'page' : undefined} className={recordTabClass(tab.active)}>
            {tab.label}
            {!!tab.count && <TabCount value={tab.count} />}
          </Link>
        )),
        tabSlot,
      )}
      {actions.length > 0 && createPortal(<ActionMenu actions={actions} />, actionSlot)}
    </>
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
