import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { Icon } from '../components/Icon'

type SiteSearchProps = { onSearch?: () => void; defaultValue?: string; autoFocus?: boolean }

/** Ô tìm trên trang công khai (menu điện thoại, trang không tìm thấy, trang tìm kiếm): Enter là sang /search. */
export function SiteSearch({ onSearch, defaultValue, autoFocus = false }: SiteSearchProps) {
  const navigate = useNavigate()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const q = String(new FormData(event.currentTarget).get('q')).trim()
    onSearch?.()
    navigate(q ? `/search?${new URLSearchParams({ q })}` : '/search')
  }
  return (
    <form role="search" onSubmit={submit} className="w-full">
      <label className="flex min-h-[54px] items-center gap-2.5 rounded-xl bg-paper px-3.5 text-ink shadow-[inset_0_0_0_1.5px_#8093AD] transition-shadow focus-within:shadow-[inset_0_0_0_2px_#1568C9,0_0_0_4px_rgba(21,104,201,0.2)]">
        <Icon name="search" className="text-[24px] text-muted" />
        <span className="sr-only">Tìm sự kiện, tin tức, thành viên</span>
        <input
          name="q"
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          type="search"
          maxLength={100}
          enterKeyHint="search"
          placeholder="Tìm sự kiện, tin tức, thành viên"
          className="min-w-0 flex-1 bg-transparent text-[16.5px] font-bold !outline-none placeholder:text-ink"
        />
      </label>
    </form>
  )
}
