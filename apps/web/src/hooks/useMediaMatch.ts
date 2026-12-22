import { useEffect, useRef } from 'react'

/** Gọi `onMatch` khi cửa sổ vừa đổi sang khớp `query`, vd xoay ngang máy tính bảng. Khớp sẵn từ đầu thì không gọi. */
export function useMediaMatch(query: string, onMatch: () => void) {
  const latest = useRef(onMatch)
  useEffect(() => {
    latest.current = onMatch
  })
  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => media.matches && latest.current()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])
}
