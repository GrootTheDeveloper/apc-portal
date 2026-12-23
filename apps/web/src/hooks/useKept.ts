import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { isPhone } from './usePortalMobile'

const kept = new Map<string, unknown>()

/** Như useState, thêm: trên điện thoại bấm Lùi về trang này thì còn nguyên (danh sách đang xổ, trang đang xem). `name` không trùng trong một trang. */
export function useKept<T>(name: string, initial: T) {
  const id = `${useLocation().key} ${name}`
  const [value, setValue] = useState<T>(() => (isPhone() && kept.has(id) ? (kept.get(id) as T) : initial))
  useEffect(() => {
    kept.set(id, value)
  }, [id, value])
  return [value, setValue] as const
}
