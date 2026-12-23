import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FilterSelect } from '../../../components/FilterSelect'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { schoolYearOf, schoolYearOptions, yearLabel } from '../../../lib/clubYear'
import { eventIcon, eventPhoto } from '../../../lib/eventVisual'
import { highlight } from './highlight'

type Kind = 'EVENT' | 'PROGRAM' | 'MEMBER' | 'CONTACT' | 'DOCUMENT' | 'PAPER' | 'POST'
type Item = {
  id: string
  kind: Kind
  title: string
  note: string
  year: number | null
  /** chép tay từ sổ cũ */
  manual: boolean
  eventType?: string | null
  coverImageUrl?: string | null
  avatarUrl?: string | null
  report?: boolean
}
type Group = { total: number; items: Item[] }
const GROUPS = [
  { key: 'events', label: 'Buổi' },
  { key: 'people', label: 'Người' },
  { key: 'documents', label: 'Giấy tờ' },
  { key: 'posts', label: 'Bài viết' },
  { key: 'partners', label: 'Đối tác' },
] as const
type GroupKey = (typeof GROUPS)[number]['key']
type Results = Record<GroupKey, Group>

/** Từ khóa có thể là tên hoặc số điện thoại nên giữ trong lịch sử của tab, không đưa lên địa chỉ trang. */
type SearchState = { q: string; year: number | null; group: GroupKey | null }
const readState = (state: unknown): SearchState => ({ q: '', year: null, group: null, ...(state as Partial<SearchState> | null) })

/** Ở màn Tất cả, mỗi nhóm hiện chừng này kết quả đầu. */
const PREVIEW = 5

/** Trang của kết quả; đối tác, cố vấn chưa có trang riêng thì chỉ hiện thông tin. */
function linkOf({ kind, id, year }: Item) {
  const path = encodeURIComponent(id)
  if (kind === 'EVENT' || kind === 'PAPER') return `/admin/events/${path}`
  if (kind === 'PROGRAM') return `/admin/plan?year=${year}`
  if (kind === 'MEMBER') return `/admin/members/${path}`
  if (kind === 'DOCUMENT') return `/admin/documents/${path}`
  if (kind === 'POST') return `/admin/content/posts/${path}`
  return null
}

function Marked({ text, query }: { text: string; query: string }) {
  return highlight(text, query).map((part, index) =>
    part.hit ? (
      <mark key={index} className="rounded bg-apc-gold-soft px-0.5 text-ink">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  )
}

function Picture({ item, group }: { item: Item; group: GroupKey }) {
  if (item.kind === 'EVENT') return <img src={eventPhoto(item.eventType ?? '', item.coverImageUrl)} alt="" loading="lazy" width={64} height={48} className="h-12 w-16 shrink-0 rounded-[9px] object-cover" />
  if (item.kind === 'PROGRAM')
    return (
      <span className="grid h-12 w-16 shrink-0 place-items-center rounded-[9px] bg-apc-gold-soft">
        <img src={eventIcon('').src} alt="" className="h-9 max-w-[94%] object-contain" />
      </span>
    )
  if (group === 'people') return <PersonAvatar name={item.title} src={item.avatarUrl} size={42} />
  const [icon, tone] = group === 'documents' ? [item.report ? 'summarize' : 'description', 'bg-[#DCE9FA] text-apc-blue-deep'] : group === 'posts' ? ['article', 'bg-apc-gold-pale text-[#6B4700]'] : ['handshake', 'bg-soft']
  return (
    <span className={`grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] ${tone}`}>
      <Icon name={icon!} />
    </span>
  )
}

function Row({ item, group, query }: { item: Item; group: GroupKey; query: string }) {
  const to = linkOf(item)
  const className = 'flex min-h-[76px] items-center gap-3 py-2'
  const content = (
    <>
      <Picture item={item} group={group} />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <b className="block group-hover:text-apc-blue">
          <Marked text={item.title} query={query} />
        </b>
        <span className="block text-[14.5px] text-muted">
          <Marked text={item.note} query={query} />
        </span>
      </span>
      {(item.year || item.manual) && (
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-[14px]">
          {item.year && <span className="whitespace-nowrap rounded-[7px] bg-soft px-2 py-0.5 font-extrabold">{yearLabel(item.year)}</span>}
          {item.manual && <span className="font-bold text-muted">Nhập tay</span>}
        </span>
      )}
    </>
  )
  return (
    <li className="border-t border-[#d5dde8]">
      {to ? (
        <Link to={to} className={`${className} group`}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  )
}

type SectionProps = { group: (typeof GROUPS)[number]; data: Group; query: string; full: boolean; onOpen: () => void }

function ResultSection({ group, data, query, full, onOpen }: SectionProps) {
  const items = full ? data.items : data.items.slice(0, PREVIEW)
  return (
    <section>
      <h2 className="mb-1 flex items-baseline gap-2 font-display text-[23px] font-extrabold leading-tight">
        {group.label} <span className="text-[17px] text-muted">{data.total}</span>
      </h2>
      <ul>
        {items.map((item) => (
          <Row key={`${item.kind}-${item.id}-${item.title}`} item={item} group={group.key} query={query} />
        ))}
      </ul>
      {!full && data.total > PREVIEW && (
        <Button type="button" variant="text" onClick={onOpen}>
          Xem cả {data.total} kết quả
        </Button>
      )}
      {full && data.total > items.length && (
        <p className="border-t border-[#d5dde8] py-3 text-muted">
          Tụi mình hiện {items.length} trên {data.total} kết quả. Bạn gõ rõ hơn để tìm nhanh nhé.
        </p>
      )}
    </section>
  )
}

const Hint = ({ icon, title, children }: { icon: string; title: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border-[1.5px] border-dashed border-[#9fb0c6] px-[22px] py-[18px]">
    <Icon name={icon} className="text-[28px] text-muted" />
    <p>
      <b className="mr-1 font-display text-[20px]">{title}</b> {children}
    </p>
  </div>
)

/** PAGE-MGT-02: tìm buổi, người, giấy tờ, bài viết, đối tác của mọi năm trong phạm vi người đang xem. */
export function AdminSearchPage() {
  const navigate = useNavigate()
  const state = readState(useLocation().state)
  const { year, group } = state
  const [text, setText] = useState(state.q)
  const input = useRef<HTMLInputElement>(null)
  const query = state.q.trim()
  const options = useMemo(() => ({ method: 'POST' as const, body: { q: query, ...(year !== null && { year }) } }), [query, year])
  const ready = query.length >= 2
  const { data, loading, refreshing, error, reload } = useApi<Results>(ready ? '/admin/search' : null, options, { keepPrevious: true })

  const update = (change: Partial<SearchState>) => void navigate('/admin/search', { replace: true, state: { ...state, ...change } })
  const latest = useRef(update)
  useEffect(() => {
    latest.current = update
  })
  useEffect(() => {
    if (text === state.q) return
    const timer = setTimeout(() => latest.current({ q: text, group: null }), 300)
    return () => clearTimeout(timer)
  }, [text, state.q])

  // Mở trang mới thì gõ được ngay; quay lại từ một kết quả thì giữ nguyên chỗ đang xem.
  useEffect(() => {
    if (!input.current?.value) input.current?.focus()
  }, [])

  const found = GROUPS.filter(({ key }) => (data?.[key].total ?? 0) > 0)
  const total = found.reduce((sum, { key }) => sum + data![key].total, 0)
  const open = found.find(({ key }) => key === group)
  const section = (item: (typeof GROUPS)[number], full = false) => (
    <ResultSection
      key={item.key}
      group={item}
      data={data![item.key]}
      query={query}
      full={full}
      onOpen={() => {
        update({ group: item.key })
        window.scrollTo({ top: 0 })
      }}
    />
  )
  const left = found.filter(({ key }) => key === 'events' || key === 'people')
  const right = found.filter((item) => !left.includes(item))

  return (
    <main>
      <h1 className="sr-only">Tìm toàn CLB</h1>
      <div role="search" className="mb-3.5 rounded-2xl bg-ink px-4 pb-4 pt-4 sm:px-[22px] sm:pb-[18px] sm:pt-5">
        <div className="flex h-[58px] items-center gap-3 rounded-xl bg-paper pl-[18px] pr-2.5 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-apc-gold sm:h-[66px]">
          <Icon name="search" className="text-[32px] text-apc-blue" />
          <input
            ref={input}
            id="admin-search"
            aria-label="Tìm trong mọi năm"
            placeholder="Bạn muốn tìm gì?"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={100}
            className="min-h-11 min-w-0 flex-1 bg-transparent font-display text-[22px] font-extrabold !outline-none placeholder:font-bold placeholder:text-muted sm:text-[30px]"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && !event.nativeEvent.isComposing && text !== state.q && update({ q: text, group: null })}
          />
          {text && (
            <button
              type="button"
              aria-label="Xóa nội dung"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft hover:bg-apc-blue-pale"
              onClick={() => {
                setText('')
                input.current?.focus()
              }}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
        <p className="mt-[11px] text-apc-blue-pale">Bạn có thể gõ không dấu, nhập MSSV hoặc số Zalo để tìm.</p>
      </div>

      {!ready ? (
        <Hint icon="manage_search" title="Bạn gõ ít nhất hai ký tự nhé">
          Tụi mình sẽ tìm trong mọi năm học.
        </Hint>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-[7px]">
            {data && total > 0 && (
              <div role="group" aria-label="Nhóm kết quả" className="flex flex-wrap gap-[7px]">
                <button type="button" className={pillClass(!open)} aria-pressed={!open} onClick={() => update({ group: null })}>
                  Tất cả {total}
                </button>
                {found.map(({ key, label }) => (
                  <button key={key} type="button" className={pillClass(key === open?.key)} aria-pressed={key === open?.key} onClick={() => update({ group: key })}>
                    {label} {data[key].total}
                  </button>
                ))}
              </div>
            )}
            <div className="ml-auto">
              <FilterSelect label="Năm học" icon="calendar_month" value={year === null ? '' : String(year)} onChange={(value) => update({ year: value ? Number(value) : null })}>
                <option value="">Mọi năm học</option>
                {schoolYearOptions(year ?? schoolYearOf(new Date())).map((item) => (
                  <option key={item} value={item}>
                    Năm học {yearLabel(item)}
                  </option>
                ))}
              </FilterSelect>
            </div>
          </div>
          <p role="status" className="sr-only">
            {data && !refreshing && (total > 0 ? `Có ${total} kết quả` : 'Không có kết quả nào')}
          </p>
          <AsyncState loading={loading} error={error} empty={false} refreshing={refreshing} onRetry={reload}>
            {data && total === 0 && (
              <Hint icon="search_off" title="Không có kết quả nào">
                {year === null ? 'Bạn thử gõ tên ngắn hơn' : 'Bạn thử gõ tên ngắn hơn, hoặc tìm trong mọi năm học'}
              </Hint>
            )}
            {data && total > 0 && open && section(open, true)}
            {data && total > 0 && !open && (
              <div className={`grid items-start gap-x-9 gap-y-[22px] ${left.length > 0 && right.length > 0 ? 'lg:grid-cols-2' : ''}`}>
                {[left, right].map((column, index) => column.length > 0 && <div key={index} className="grid min-w-0 gap-[22px]">{column.map((item) => section(item))}</div>)}
              </div>
            )}
          </AsyncState>
        </>
      )}
    </main>
  )
}
