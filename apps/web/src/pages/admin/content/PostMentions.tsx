import { useState } from 'react'

import { Icon } from '../../../components/Icon'
import { SearchField } from '../../../components/SearchField'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'

export type Mention = { id: string; fullName: string }

/** Khai thành viên có tên trong bài: API kiểm từng người đã đồng ý hiện tên trên web hay chưa (CMS-12). */
export function PostMentions({ picked, onChange }: { picked: Mention[]; onChange: (picked: Mention[]) => void }) {
  const [q, setQ] = useState('')
  const found = useApi<Page<Mention>>(q ? `/portal/members?${new URLSearchParams({ q, pageSize: '5' })}` : null, undefined, { keepPrevious: true })
  const people = q ? (found.data?.items ?? []).filter((person) => !picked.some((other) => other.id === person.id)) : []

  return (
    // Enter ở ô tìm sẽ bấm luôn nút đăng của hộp thoại.
    <details className="mt-4 rounded-xl bg-soft px-3.5" onKeyDown={(event) => event.key === 'Enter' && event.target instanceof HTMLInputElement && event.preventDefault()}>
      <summary className="flex min-h-11 cursor-pointer items-center font-extrabold">Bài có nhắc tên bạn nào không?</summary>
      <div className="grid gap-2.5 pb-3.5">
        <p className="text-[15px] text-muted">Bạn chọn tên ở đây, tụi mình kiểm giúp bạn ấy đã đồng ý hiện tên trên web chưa.</p>
        {picked.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {picked.map((person) => (
              <li key={person.id}>
                <button type="button" aria-label={`Bỏ ${person.fullName}`} onClick={() => onChange(picked.filter((other) => other.id !== person.id))} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 font-bold text-paper">
                  {person.fullName}
                  <Icon name="close" className="text-[18px]" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <SearchField label="Tìm tên thành viên" value={q} onSearch={setQ} />
        {people.length > 0 && (
          <ul className="grid gap-1">
            {people.map((person) => (
              <li key={person.id}>
                <button type="button" onClick={() => onChange([...picked, { id: person.id, fullName: person.fullName }])} className="flex min-h-11 w-full items-center gap-2 rounded-lg bg-paper px-3 text-left font-bold hover:bg-apc-blue-pale">
                  <Icon name="add" className="text-[20px] text-apc-blue" />
                  {person.fullName}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p role="status" className="text-[15px] text-muted">
          {found.error ? 'Tụi mình chưa tìm được. Bạn thử lại giúp nhé.' : q && !found.loading && !found.refreshing && people.length === 0 && 'Không thấy ai khác tên như vậy.'}
        </p>
      </div>
    </details>
  )
}
