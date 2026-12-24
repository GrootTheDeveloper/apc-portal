import type { ReactNode } from 'react'

import { useKept } from '../hooks/useKept'
import { Icon } from './Icon'

type ShortListProps<T> = {
  items: readonly T[]
  limit: number
  /** Giữ đúng giới hạn kể cả khi chỉ dư một dòng. */
  strictLimit?: boolean
  /** "bạn", "tài liệu": nút ghi "Xem cả 15 bạn" */
  noun: string
  /** phân biệt khi một trang có nhiều danh sách cùng `noun` */
  name?: string
  /** đang tìm, đang lọc: hiện hết để khỏi sót */
  all?: boolean
  children: (shown: readonly T[]) => ReactNode
}

/** Danh sách dài thì hiện vài dòng đầu kèm nút xem hết. Chỉ dư một dòng thì hiện luôn, khỏi bắt bấm. */
export function ShortList<T>({ items, limit, noun, name = noun, all = false, strictLimit = false, children }: ShortListProps<T>) {
  const [open, setOpen] = useKept(name, false)
  const long = !all && items.length > limit + (strictLimit ? 0 : 1)
  return (
    <>
      {children(long && !open ? items.slice(0, limit) : items)}
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-12 w-full items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
          {open ? 'Thu gọn' : `Xem cả ${items.length} ${noun}`}
          <Icon name={open ? 'expand_less' : 'expand_more'} className="text-[22px]" />
        </button>
      )}
    </>
  )
}
