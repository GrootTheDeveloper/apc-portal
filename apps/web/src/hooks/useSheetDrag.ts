import { type PointerEvent, useRef } from 'react'

/** Kéo quá chừng này (px) thì đóng, chưa tới thì tấm về chỗ cũ. */
const CLOSE_AFTER = 90

/** Gắn vào phần đầu của tấm trượt lên từ đáy: chạm giữ rồi kéo xuống để đóng. */
export function useSheetDrag(close: () => void) {
  const start = useRef<number | null>(null)
  const move = (event: PointerEvent<HTMLElement>, down: number) => {
    const sheet = event.currentTarget.closest('dialog')
    if (sheet) sheet.style.translate = down > 0 ? `0 ${down}px` : ''
  }
  const release = (event: PointerEvent<HTMLElement>) => {
    start.current = null
    move(event, 0)
  }
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.pointerType === 'mouse' || (event.target as Element).closest('button')) return
      start.current = event.clientY
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (start.current !== null) move(event, event.clientY - start.current)
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const far = start.current !== null && event.clientY - start.current > CLOSE_AFTER
      release(event)
      if (far) close()
    },
    onPointerCancel: release,
  }
}
