import { useEffect, useRef } from 'react'

/** Kéo quá chừng này mới tính là kéo, ít hơn là bấm vào thẻ. */
const DRAG_FROM = 6
/** Thả tay ra thì trôi thêm một đoạn, mỗi mili giây còn lại chừng này tốc độ. */
const GLIDE = 0.996

/**
 * Dải lặp hai lần, chạy bằng hiệu ứng CSS trên `ul`. Kéo tay, kéo chuột hay lăn ngang thì dời thời điểm của hiệu ứng thay vì cuộn:
 * hết một lượt lại về đầu nên không bao giờ tới chỗ trống. Người dùng tắt chuyển động thì không có hiệu ứng, dải cuộn như thường.
 */
export function useEndlessRow(loop: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = ref.current
    const track = row?.querySelector('ul')
    if (!loop || !row || !track?.getAnimations || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    row.classList.add('is-endless')

    let last: { id: number; x: number; y: number; at: number } | null = null
    let dragging = false
    let speed = 0
    let frame = 0

    function shift(px: number) {
      // Safari dựng hiệu ứng chậm hơn một nhịp, nên tìm lúc kéo chứ không tìm sẵn.
      const run = track!.getAnimations()[0]
      if (!run) return
      const length = Number(run.effect?.getComputedTiming().duration)
      const time = (Number(run.currentTime) - (px / (track!.scrollWidth / 2)) * length) % length
      run.currentTime = time < 0 ? time + length : time
    }
    function rest() {
      cancelAnimationFrame(frame)
      row!.classList.remove('is-held')
    }
    function glide(before: number) {
      frame = requestAnimationFrame((now) => {
        const gap = Math.min(now - before, 50)
        shift(speed * gap)
        speed *= GLIDE ** gap
        if (Math.abs(speed) < 0.03) rest()
        else glide(now)
      })
    }
    function onDown(event: PointerEvent) {
      if (event.button !== 0 || last) return
      cancelAnimationFrame(frame)
      dragging = false
      speed = 0
      last = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp }
      row!.classList.add('is-held')
    }
    function onMove(event: PointerEvent) {
      if (last?.id !== event.pointerId) return
      const px = event.clientX - last.x
      if (!dragging) {
        if (Math.abs(px) < DRAG_FROM) return
        dragging = true
        row!.setPointerCapture(event.pointerId)
      }
      shift(px)
      const gap = Math.max(event.timeStamp - last.at, 1)
      speed = 0.7 * (px / gap) + 0.3 * speed
      last = { ...last, x: event.clientX, at: event.timeStamp }
    }
    function onUp(event: PointerEvent) {
      if (last?.id !== event.pointerId) return
      // Dừng tay một lúc rồi mới thả thì đứng lại luôn.
      const stopped = event.timeStamp - last.at > 80
      last = null
      if (!dragging || stopped) rest()
      else glide(performance.now())
    }
    // Kéo xong nhả tay trên một thẻ thì không mở thẻ đó.
    function onClick(event: MouseEvent) {
      if (!dragging) return
      dragging = false
      event.preventDefault()
      event.stopPropagation()
    }
    function onWheel(event: WheelEvent) {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      event.preventDefault()
      shift(-event.deltaX)
    }
    // Tab tới thẻ nằm ngoài khung thì trình duyệt tự cuộn khung: đổi đoạn cuộn đó thành dời dải.
    function onScroll() {
      if (!row!.scrollLeft) return
      shift(-row!.scrollLeft)
      row!.scrollLeft = 0
    }
    const stopNativeDrag = (event: DragEvent) => event.preventDefault()

    row.addEventListener('pointerdown', onDown)
    row.addEventListener('pointermove', onMove)
    row.addEventListener('pointerup', onUp)
    row.addEventListener('pointercancel', onUp)
    row.addEventListener('click', onClick, true)
    row.addEventListener('wheel', onWheel, { passive: false })
    row.addEventListener('scroll', onScroll)
    row.addEventListener('dragstart', stopNativeDrag)
    return () => {
      rest()
      row.classList.remove('is-endless')
      row.removeEventListener('pointerdown', onDown)
      row.removeEventListener('pointermove', onMove)
      row.removeEventListener('pointerup', onUp)
      row.removeEventListener('pointercancel', onUp)
      row.removeEventListener('click', onClick, true)
      row.removeEventListener('wheel', onWheel)
      row.removeEventListener('scroll', onScroll)
      row.removeEventListener('dragstart', stopNativeDrag)
    }
  }, [loop])
  return ref
}
