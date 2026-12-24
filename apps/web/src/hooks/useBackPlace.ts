import { useEffect, useLayoutEffect } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'

/** Chỗ đang cuộn của từng trang trong lịch sử, theo `location.key`. */
const places = new Map<string, number>()
/** Đường dẫn theo thứ tự trong lịch sử của tab. */
const trail: string[] = []
/** Nội dung về trễ hơn chừng này thì thôi, không kéo trang nữa. */
const WAIT_MS = 3000
const TOUCHED = ['pointerdown', 'wheel', 'keydown']

const historyIndex = () => Number((window.history.state as { idx?: number } | null)?.idx ?? 0)

/**
 * Lùi, Tiến thì về đúng chỗ đang đọc, kể cả khi nội dung còn đang tải nên trang chưa đủ dài. Link quay lại trên trang
 * (`data-back`) mà trỏ về trang vừa đi qua thì lùi về đúng trang đó, còn nguyên bộ lọc.
 */
export function useBackPlace() {
  const { key, pathname, search } = useLocation()
  const navigationType = useNavigationType()
  const navigate = useNavigate()

  useLayoutEffect(() => {
    // Bài mở riêng cùng đường dẫn với Bảng tin nhưng là trang con, nút về Bảng tin phải đi qua nó.
    trail[historyIndex()] = new URLSearchParams(search).has('post') ? `${pathname}?post` : pathname
    const place = navigationType === 'POP' ? places.get(key) : undefined
    let waiting = place !== undefined
    const save = () => {
      if (!waiting) places.set(key, window.scrollY)
    }
    // Trang dài thêm lúc nào thì về chỗ cũ lúc đó, tới khi người dùng chạm, lăn chuột hay bấm phím.
    const grow = new ResizeObserver(() => window.scrollTo({ top: place, behavior: 'instant' }))
    const settle = () => {
      waiting = false
      grow.disconnect()
      save()
    }
    if (waiting) grow.observe(document.body)
    else save()
    const timer = setTimeout(settle, WAIT_MS)
    window.addEventListener('scroll', save, { passive: true })
    for (const name of TOUCHED) window.addEventListener(name, settle, { passive: true })
    return () => {
      clearTimeout(timer)
      grow.disconnect()
      window.removeEventListener('scroll', save)
      for (const name of TOUCHED) window.removeEventListener(name, settle)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- mỗi mục trong lịch sử chỉ chạy một lần
  }, [key])

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest('a') : null
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return
      // Chạm lại mục đang đứng ở thanh dưới: lên đầu trang, kể cả khi đang lọc.
      if (link.pathname === window.location.pathname && link.closest('nav[aria-label="Menu dưới"]')) window.scrollTo({ top: 0, behavior: 'instant' })
      if (!('back' in link.dataset)) return
      const at = trail.slice(0, historyIndex()).lastIndexOf(link.pathname)
      if (at < 0) return
      event.preventDefault()
      navigate(at - historyIndex())
    }
    // capture: chạy trước Link của router.
    document.addEventListener('click', onClick, { capture: true })
    return () => document.removeEventListener('click', onClick, { capture: true })
  }, [navigate])
}
