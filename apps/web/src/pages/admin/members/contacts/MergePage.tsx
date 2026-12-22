import { type ReactNode, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { formatDate, formatDayMonth } from '../../../../lib/format'
import { phoneText } from '../../../portal/members/types'
import { type Comparison, type ContactDetail, foundLine, type FoundPerson, historyLine, KIND, type MergeSide, recentNote, recentTitle, sameText, sideLine } from './contactText'

const messageOf = (caught: unknown, fallback: string) => (caught instanceof ApiError ? caught.message : fallback)

const Alert = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="admin-note admin-note-red mt-3 !mb-0">
    {children}
  </p>
)

// ─── Bước 1: tìm người ───────────────────────────────────────────────────────

function FindStep({ self, onNext }: { self: ContactDetail; onNext: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState('')
  const options = useMemo(() => ({ method: 'POST' as const, body: { q, except: self.id } }), [q, self.id])
  const found = useApi<{ items: FoundPerson[] }>('/admin/people/search', options, { keepPrevious: true })
  const items = found.data?.items ?? []
  const picked = items.find(({ id }) => id === chosen)
  return (
    <form
      className="person-box"
      onSubmit={(event) => {
        event.preventDefault()
        if (picked) onNext(picked.id)
      }}
    >
      <ModalTitle>Gộp với người khác</ModalTitle>
      <p>
        Bạn đang xem hồ sơ <b>{self.fullName}</b>. Bạn muốn gộp với ai?
      </p>
      <p className="mb-1.5 mt-3 font-extrabold" aria-hidden>
        Tìm người
      </p>
      <SearchField label="Tên, số Zalo hoặc email" value={q} onSearch={setQ} />
      <div className="mt-3">
        <AsyncState
          compact
          loading={found.loading}
          error={found.error}
          refreshing={found.refreshing}
          empty={items.length === 0}
          emptyText={q ? 'Tụi mình không thấy ai khớp. Bạn thử tên khác, số Zalo hoặc email nhé.' : 'Tụi mình chưa thấy ai có vẻ trùng với bạn ấy. Bạn gõ tên để tìm nhé.'}
          onRetry={found.reload}
        >
          <fieldset>
            <legend className={q ? 'sr-only' : 'mb-1.5 text-muted'}>{q ? 'Chọn một người' : 'Có vẻ là cùng một người'}</legend>
            <div className="grid gap-2">
              {items.map((person) => (
                <label key={person.id} className="pick-card">
                  <input type="radio" name="person" className="sr-only" checked={chosen === person.id} onChange={() => setChosen(person.id)} />
                  <PersonAvatar name={person.fullName} src={person.avatarUrl} size={38} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <b className="block">{person.fullName}</b>
                    <span className="text-[15px] text-muted">{foundLine(person)}</span>
                  </span>
                  {chosen === person.id && <Icon name="check_circle" className="text-[22px] text-apc-blue" />}
                </label>
              ))}
            </div>
          </fieldset>
        </AsyncState>
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Quay lại</ModalCloseButton>
        <Button type="submit" variant="blue" disabled={!picked}>
          So sánh để gộp
          <Icon name="arrow_forward" className="text-[20px]" />
        </Button>
      </div>
    </form>
  )
}

// ─── Bước 2: so sánh ─────────────────────────────────────────────────────────

type SideKey = 'a' | 'b'
type Choice = 'fullName' | 'email' | 'phoneNumber'

/** Hai ô cạnh nhau: giống nhau thì một ô dài, khác nhau mà chọn được thì hai thẻ, còn lại chỉ để đọc. */
function CompareRow({ label, a, b, same = a === b, empty = 'Chưa có', strong = false, choice }: { label: string; a: string | null; b: string | null; same?: boolean; empty?: string; strong?: boolean; choice?: { name: Choice; value: SideKey; onChange: (side: SideKey) => void } | undefined }) {
  if (same && a) {
    return (
      <>
        <b className="merge-label">{label}</b>
        <div className={`merge-same ${strong ? 'bg-[#fceaca] text-[#6B4700]' : 'bg-soft'}`}>
          <b className="text-ink">{a}</b>
          <span className="shrink-0 font-bold">Giống nhau</span>
        </div>
      </>
    )
  }
  const values = [['a', a], ['b', b]] as const
  return (
    <>
      <b className="merge-label">{label}</b>
      {values.map(([side, value]) => (
        <div key={side}>
          {choice && a && b ? (
            <label className="pick-card pick-card-row">
              <input type="radio" name={choice.name} checked={choice.value === side} onChange={() => choice.onChange(side)} aria-label={`${label}: ${value}`} />
              <b className="min-w-0 [overflow-wrap:anywhere]">{value}</b>
            </label>
          ) : (
            <span className={`block px-3 py-2.5 [overflow-wrap:anywhere] ${value ? 'font-bold' : 'text-muted'}`}>{value ?? empty}</span>
          )}
        </div>
      ))}
    </>
  )
}

function SideHead({ side }: { side: MergeSide }) {
  const { label, icon } = KIND[side.kind]
  return (
    <div className="rounded-[10px] bg-ink px-3 py-2.5 leading-tight text-paper">
      <b className="flex items-center gap-2 font-display text-[18px]">
        <Icon name={icon} className="text-[20px] text-apc-gold" />
        {label}
      </b>
      <span className="text-[15px]">{sideLine(side)}</span>
    </div>
  )
}

function CompareStep({ data, onMerged, onBack, onReload }: { data: Comparison; onMerged: (id: string) => void; onBack: () => void; onReload: () => void }) {
  const toast = useToast()
  const { a, b, same, blocked } = data
  const [keep, setKeep] = useState<Record<Choice, SideKey>>({ fullName: 'b', email: 'b', phoneNumber: 'b' })
  const [pending, setPending] = useState<'merge' | 'different' | null>(null)
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null)
  const account = [a, b].find((side) => side.kind === 'ACCOUNT')
  const stopped = a.doNotContact || b.doNotContact
  const reason = sameText(data)

  async function run(kind: 'merge' | 'different') {
    if (pending) return
    setPending(kind)
    setError(null)
    try {
      const pair = { a: a.id, b: b.id }
      if (kind === 'merge') {
        const { id } = await api<{ id: string }>('/admin/contacts/merge', { body: { ...pair, keep, seen: { a: a.updatedAt, b: b.updatedAt } } })
        return onMerged(id)
      }
      await api('/admin/contacts/not-same', { body: pair })
      toast('Đã ghi nhớ đây là hai người khác nhau')
      onBack()
    } catch (caught) {
      setError({ message: messageOf(caught, 'Tụi mình chưa làm được. Bạn thử lại giúp nhé.'), stale: caught instanceof ApiError && caught.status === 409 })
      setPending(null)
    }
  }

  // Có tài khoản thì tên, số, email đi theo tài khoản nên không có gì để chọn.
  const choice = (name: Choice) => (account ? undefined : { name, value: keep[name], onChange: (side: SideKey) => setKeep((current) => ({ ...current, [name]: side })) })
  return (
    <>
      <ModalTitle>{reason ? 'Hai hồ sơ này có thể là cùng một người' : 'So sánh hai hồ sơ'}</ModalTitle>
      <div className="px-2 pb-4">
        {blocked ? (
          <p role="alert" className="admin-note admin-note-red">
            {blocked}
          </p>
        ) : (
          <p className="admin-note admin-note-gold flex items-start gap-3 !py-3">
            <Icon name="lightbulb" className="text-[22px]" />
            {reason ?? 'Tụi mình chưa thấy hai hồ sơ này giống nhau ở điểm nào. Bạn xem kỹ trước khi gộp nhé.'}
          </p>
        )}
        <div className="merge-grid">
          <span className="max-sm:hidden" />
          <SideHead side={a} />
          <SideHead side={b} />
          <CompareRow label="Họ tên" a={a.fullName} b={b.fullName} choice={choice('fullName')} />
          <CompareRow label="Email chính" a={a.email} b={b.email} choice={choice('email')} />
          <CompareRow label="Số Zalo" a={a.phoneNumber && phoneText(a.phoneNumber)} b={b.phoneNumber && phoneText(b.phoneNumber)} same={same.phone} strong choice={choice('phoneNumber')} />
          <CompareRow label="Lớp" a={a.place} b={b.place} />
          <CompareRow label="MSSV" a={a.studentId} b={b.studentId} />
          <CompareRow label="Đã tham gia" a={a.visits + a.applications > 0 ? historyLine(a) : null} b={b.visits + b.applications > 0 ? historyLine(b) : null} same={false} empty="Chưa có buổi nào" />
        </div>
        {account && <p className="mt-3">Tên, số Zalo và email sẽ lấy theo tài khoản của {account.fullName}.</p>}
        {stopped && <p className="mt-3 font-bold">Một trong hai bên đã nhờ CLB đừng liên hệ, nên hồ sơ sau khi gộp cũng sẽ là Không liên hệ.</p>}
        <p className="mt-3 text-muted">Sau khi gộp, lịch sử của hai hồ sơ sẽ nối thành một và email còn lại vẫn được giữ. Thao tác gộp này cũng sẽ được ghi lại trong Nhật ký.</p>
        {error && (
          <div role="alert" className="admin-note admin-note-red mt-3 !mb-0 flex flex-wrap items-center justify-between gap-2">
            {error.message}
            {error.stale && (
              <Button variant="outline" onClick={onReload}>
                Tải lại
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="admin-actions !justify-between">
        <Button variant="outline" disabled={!!pending} onClick={() => (blocked ? onBack() : void run('different'))}>
          {blocked ? 'Quay lại' : pending === 'different' ? 'Đang ghi…' : 'Không phải, hai người khác nhau'}
        </Button>
        <Button disabled={!!pending || !!blocked} onClick={() => void run('merge')}>
          <Icon name="merge" className="text-[20px]" />
          {pending === 'merge' ? 'Đang gộp…' : 'Gộp thành một'}
        </Button>
      </div>
    </>
  )
}

function Compare({ self, other, onMerged, onBack }: { self: string; other: string; onMerged: (id: string) => void; onBack: () => void }) {
  // Người vừa tìm đứng trái, người đang xem đứng phải.
  const pair = useApi<Comparison>(`/admin/contacts/${encodeURIComponent(other)}/compare/${encodeURIComponent(self)}`)
  return (
    <AsyncState loading={pair.loading} error={pair.error} empty={false} skeleton="record" onRetry={pair.reload}>
      {pair.data && <CompareStep key={`${pair.data.a.updatedAt}|${pair.data.b.updatedAt}`} data={pair.data} onMerged={onMerged} onBack={onBack} onReload={pair.reload} />}
    </AsyncState>
  )
}

// ─── Bước 3: đã gộp ──────────────────────────────────────────────────────────

function DoneStep({ person, onSplit }: { person: ContactDetail; onSplit: () => void }) {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const timeline = person.recent.toReversed()

  async function split() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await api(`/admin/contacts/${encodeURIComponent(person.id)}/split`, { body: { mergedId: person.merged?.id } })
      toast('Đã tách lại thành hai hồ sơ')
      onSplit()
    } catch (caught) {
      setError(messageOf(caught, 'Tụi mình chưa tách được. Bạn thử lại giúp nhé.'))
      setPending(false)
    }
  }

  return (
    <div className="person-box">
      <ModalTitle>Đã gộp</ModalTitle>
      <div className="flex items-center gap-3.5 rounded-[14px] bg-soft p-4">
        <PersonAvatar name={person.fullName} src={person.avatarUrl} size={56} />
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="admin-title">{person.fullName}</h1>
          <p className="text-muted">
            {[person.visits > 0 ? `${person.visits} buổi` : 'Chưa tới buổi nào', person.application && '1 đơn đang chờ'].filter(Boolean).join(', ')}
          </p>
        </div>
        <img src="/assets/mascot/song_ok.webp" alt="" width={88} height={95} className="-my-2 w-[88px] shrink-0 max-[380px]:hidden" />
      </div>
      {timeline.length > 0 && (
        <ol className="merge-timeline">
          {timeline.map((item) => (
            <li key={`${item.kind}-${item.id}`} className={item.kind === 'APPLICATION' ? 'is-application' : undefined}>
              <span className="font-bold text-muted">{formatDayMonth(item.at)}</span>
              <span className="min-w-0 leading-snug">
                <b className="block">{recentTitle(item)}</b>
                <span className="text-[15px] text-muted">{recentNote(item)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {person.merged && (
        <section className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#d5dde8] px-3.5 py-3">
          <div className="min-w-0 flex-1 basis-[220px] leading-snug">
            <h2 className="font-extrabold">Lỡ gộp nhầm?</h2>
            <p className="text-[15px] text-muted">Bạn vẫn có thể tách lại hồ sơ đến ngày {formatDate(person.merged.until)}.</p>
          </div>
          <Button variant="outline" disabled={pending} onClick={() => void split()}>
            <Icon name="call_split" className="text-[20px]" />
            {pending ? 'Đang tách…' : 'Tách lại'}
          </Button>
        </section>
      )}
      {error && <Alert>{error}</Alert>}
      <div className="admin-actions">
        {person.application && (
          <Link className={buttonClass('outline')} to={`/admin/recruitment/${person.application.roundId}/applications/${person.application.id}`}>
            <Icon name="description" className="text-[20px]" />
            Xem đơn
          </Link>
        )}
        <ModalCloseButton variant="primary">Đã xong</ModalCloseButton>
      </div>
    </div>
  )
}

/** Gộp hai hồ sơ của một người: tìm, so sánh, xem kết quả và tách lại được trong 30 ngày. `:id` là mã liên hệ hoặc tài khoản. */
export function MergePage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const done = params.has('done')
  const self = useApi<ContactDetail>(`/admin/contacts/${encodeURIComponent(id)}`)
  const [other, setOther] = useState('')
  const finish = (merged: boolean) => {
    setOther('')
    setParams(merged ? { done: '1' } : {}, { replace: true })
    self.reload()
  }
  return (
    <main>
      <AsyncState loading={self.loading} error={self.error} empty={false} skeleton="record" onRetry={self.reload}>
        {self.data &&
          (done && self.data.merged ? (
            // Vừa gộp xong thì chờ bản mới, để không hiện thoáng qua lịch sử cũ.
            !self.refreshing && <DoneStep person={self.data} onSplit={() => finish(false)} />
          ) : other ? (
            <Compare self={self.data.id} other={other} onMerged={() => finish(true)} onBack={() => setOther('')} />
          ) : (
            !(done && self.refreshing) && <FindStep self={self.data} onNext={setOther} />
          ))}
      </AsyncState>
    </main>
  )
}
