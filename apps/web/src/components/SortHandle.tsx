import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from 'react'

import { Icon } from './Icon'

const middle = (element: Element) => {
  const { top, height } = element.getBoundingClientRect()
  return top + height / 2
}

/**
 * Tay nắm để sắp thứ tự, đặt trong `<li>` của danh sách: kéo bằng chuột, bằng ngón tay, hoặc bấm phím mũi tên lên xuống.
 *   <SortHandle label="Dời câu 2" onMove={(by) => setItems((items) => moveItem(items, item.id, by))} />
 */
export function SortHandle({ label, onMove }: { label: string; onMove: (by: -1 | 1) => void }) {
  const button = useRef<HTMLButtonElement>(null)
  const move = useRef(onMove)
  const stop = useRef<() => void>(undefined)
  useEffect(() => {
    move.current = onMove
  })
  useEffect(() => () => stop.current?.(), [])

  function start(event: PointerEvent) {
    if (event.button !== 0) return
    const row = button.current!.closest('li')!
    row.dataset.dragging = ''
    // Nghe ở cửa sổ: dòng đang kéo bị dời chỗ trên trang nên tự nó không nhận đủ sự kiện.
    const drag = ({ clientY }: globalThis.PointerEvent) => {
      const { previousElementSibling: above, nextElementSibling: below } = row
      if (above && clientY < middle(above)) move.current(-1)
      else if (below && clientY > middle(below)) move.current(1)
    }
    stop.current = () => {
      delete row.dataset.dragging
      window.removeEventListener('pointermove', drag)
      window.removeEventListener('pointerup', stop.current!)
      window.removeEventListener('pointercancel', stop.current!)
    }
    window.addEventListener('pointermove', drag)
    window.addEventListener('pointerup', stop.current)
    window.addEventListener('pointercancel', stop.current)
  }

  function press(event: KeyboardEvent) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    onMove(event.key === 'ArrowUp' ? -1 : 1)
  }

  return (
    <button
      ref={button}
      type="button"
      aria-label={`${label}, bấm mũi tên lên hoặc xuống`}
      title="Kéo để đổi chỗ"
      onPointerDown={start}
      onKeyDown={press}
      className="tap grid h-11 w-8 shrink-0 cursor-grab touch-none select-none place-items-center rounded-md text-[#7b8da6] hover:text-ink active:cursor-grabbing"
    >
      <Icon name="drag_indicator" />
    </button>
  )
}
