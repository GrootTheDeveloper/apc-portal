import { useEffect, useRef, useState } from 'react'

import { inputClass } from './formClass'
import { Icon } from './Icon'

/**
 * Ô tìm của danh sách: ngừng gõ 300ms thì gọi `onSearch`, không có nút Tìm. `value` là từ khóa đang dùng để lọc (thường
 * đọc từ URL); nó đổi từ chỗ khác (tìm nhanh, nút Lùi) thì ô tự theo.
 */
export function SearchField({ label, placeholder = label, value, onSearch }: { label: string; /** gợi ý ngắn hơn nhãn khi ô hẹp */ placeholder?: string; value: string; onSearch: (value: string) => void }) {
  const [text, setText] = useState(value)
  /** từ khóa gần nhất đã gửi đi hoặc nhận về */
  const [known, setKnown] = useState(value)
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    // Chính ô này vừa gửi thì giữ nguyên, người dùng có thể đã gõ tiếp.
    if (value !== known) {
      setKnown(value)
      setText(value)
    }
  }

  const latest = useRef(onSearch)
  useEffect(() => {
    latest.current = onSearch
  })
  const next = text.trim()
  useEffect(() => {
    if (next === known) return
    const timer = setTimeout(() => {
      setKnown(next)
      latest.current(next)
    }, 300)
    return () => clearTimeout(timer)
  }, [next, known])

  return (
    <div role="search" className="search-field">
      <Icon name="search" className="text-[22px]" />
      <input type="search" aria-label={label} placeholder={placeholder} maxLength={100} autoComplete="off" className={inputClass} value={text} onChange={(event) => setText(event.target.value)} />
    </div>
  )
}
