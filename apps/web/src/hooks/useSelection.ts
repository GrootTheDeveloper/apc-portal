import { useState } from 'react'

/**
 * Các dòng đang được đánh dấu. `ids` là các dòng đang hiện: đổi bộ lọc, đổi trang thì dòng không còn trên màn tự bỏ dấu,
 * để không ai làm nhầm lên dòng mình không thấy.
 */
export function useSelection(ids: readonly string[]) {
  const [chosen, setChosen] = useState<readonly string[]>([])
  const selected = chosen.filter((id) => ids.includes(id))
  if (selected.length !== chosen.length) setChosen(selected)
  return {
    selected,
    has: (id: string) => selected.includes(id),
    toggle: (id: string) => setChosen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id])),
    /** đặt lại đúng các dòng này, vd giữ dấu ở dòng chưa làm được */
    set: setChosen,
    clear: () => setChosen([]),
  }
}
