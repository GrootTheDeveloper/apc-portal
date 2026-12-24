import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from './buttonClass'
import { Icon } from './Icon'

export type ActionItem = { label: string; icon: string; danger?: boolean } & ({ to: string } | { onClick: () => void })

type ActionMenuProps = {
  /** chữ trên nút; khi `compact` thì chỉ trình đọc màn hình đọc, vd "Việc khác với Slide buổi 3" */
  label: string
  items: readonly ActionItem[]
  /** nút vuông ba chấm */
  compact?: boolean
}

/**
 * Nút mở danh sách việc. Danh sách là popover của trình duyệt nên không bị bảng cuộn cắt mất, bấm ra ngoài thì tự đóng.
 * Chọn một việc hoặc bấm Esc thì con trỏ về lại nút, để đóng hộp thoại vừa mở cũng quay về đúng chỗ này.
 */
export function ActionMenu({ label, items, compact = false }: ActionMenuProps) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<CSSProperties>({})

  function close() {
    menu.current?.hidePopover()
    button.current?.focus()
  }

  /** Mở xuống dưới, gần đáy cửa sổ thì mở lên; canh theo mép nút gần cạnh màn hình hơn. */
  const placeMenu = useCallback(() => {
    if (!button.current) return
    const box = button.current.getBoundingClientRect()
    const { clientWidth, clientHeight } = document.documentElement
    setPlace({
      ...(box.bottom > clientHeight * 0.6 ? { bottom: clientHeight - box.top + 6 } : { top: box.bottom + 6 }),
      ...(box.left > clientWidth / 2 ? { right: clientWidth - box.right } : { left: box.left }),
    })
  }, [])

  // Danh sách đứng yên theo cửa sổ, nên trang cuộn thì đặt lại cho dính vào nút. Không đóng: bàn phím vừa tới nút là trang còn cuộn mượt.
  useEffect(() => {
    if (!open) return
    // iOS 17 tới 18.2 không tự đóng khi chạm ra ngoài. Cú chạm đó chỉ đóng danh sách, không bấm luôn vào thứ nằm dưới.
    function onPointerDown({ target, pointerType }: PointerEvent) {
      if (menu.current?.contains(target as Node) || button.current?.contains(target as Node)) return
      menu.current?.hidePopover()
      if (pointerType === 'mouse') return
      const swallow = (event: Event) => {
        event.preventDefault()
        event.stopPropagation()
      }
      document.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 500)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('scroll', placeMenu, { capture: true, passive: true })
    window.addEventListener('resize', placeMenu)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', placeMenu, { capture: true })
      window.removeEventListener('resize', placeMenu)
    }
  }, [open, placeMenu])

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-expanded={open}
        aria-label={compact ? label : undefined}
        title={compact ? label : undefined}
        className={buttonClass('outline', compact ? 'btn-square' : '')}
      >
        <Icon name="more_horiz" className="text-[20px]" />
        {!compact && (
          <>
            {label}
            <Icon name="expand_more" className="text-[20px]" />
          </>
        )}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        style={place}
        className="action-menu"
        onBeforeToggle={(event) => event.newState === 'open' && placeMenu()}
        onToggle={(event) => setOpen(event.newState === 'open')}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          // Chặn lại để hộp thoại bên dưới không đóng theo.
          event.preventDefault()
          close()
        }}
      >
        <ul aria-label={label}>
          {items.map((item) => {
            const content = (
              <>
                <Icon name={item.icon} className={`text-[21px] ${item.danger ? '' : 'text-apc-blue'}`} />
                {item.label}
              </>
            )
            return (
              <li key={item.label} className={item.danger ? 'text-apc-red-deep' : ''}>
                {'to' in item ? (
                  <Link to={item.to} onClick={close}>
                    {content}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      close()
                      item.onClick()
                    }}
                  >
                    {content}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
