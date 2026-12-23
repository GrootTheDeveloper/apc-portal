import { useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'

import { ActionMenu } from '../../../../components/ActionMenu'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { Pagination } from '../../../../components/Pagination'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { StickyAction } from '../../../../components/StickyAction'
import { WithSite } from '../../../../components/WithSite'
import { ZaloButton } from '../../../../components/ZaloButton'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { formatDayMonth, formatTime } from '../../../../lib/format'
import { daysUntil } from '../../../../lib/vnTime'
import { weekdayDate } from '../../../../lib/when'
import { zaloLink } from '../../../../lib/zalo'
import { givenName } from '../../recruitment/board'
import { AddPersonDialog } from '../AddPerson'
import { EventTabHead } from '../EventHeader'
import { ContestantsView } from '../contest/ContestantsView'
import { type AdminEvent, type AttendeeKind, CONTEST_TYPE, type EventRegistrationItem, type RegistrationSearchResult } from '../types'
import { useRegistrationExport } from '../useRegistrationExport'
import { CapacityDialog, EmailsDialog, GroupMessageDialog } from './RegistrationDialogs'

const KINDS: Record<AttendeeKind, { chip: string; label: string; badge: string }> = {
  MEMBER: { chip: 'Thành viên', label: 'Thành viên', badge: 'admin-badge-blue' },
  UMT: { chip: 'Khách UMT', label: 'Khách UMT', badge: 'admin-badge-gold' },
  OTHER_SCHOOL: { chip: 'Trường khác', label: 'Khách trường khác', badge: '' },
  GUEST: { chip: 'Khách khác', label: 'Khách', badge: '' },
}
const KIND_KEYS = Object.keys(KINDS) as AttendeeKind[]

/** "Hôm nay 09:56", "Hôm qua 21:12", "21/12 15:20" */
function seatTime(value: string) {
  const days = daysUntil(value)
  return `${days === 0 ? 'Hôm nay' : days === -1 ? 'Hôm qua' : formatDayMonth(value)} ${formatTime(value)}`
}

const schoolOf = ({ kind, school }: EventRegistrationItem) => (kind === 'MEMBER' ? 'APC, UMT' : kind === 'UMT' ? 'UMT' : (school ?? '–'))

/** Tab Giữ chỗ của một buổi (FLOW-16): còn bao nhiêu chỗ, ai đã giữ, thêm người, tải danh sách. */
export function AdminEventRegistrationsPage() {
  const { id = '' } = useParams<{ id: string }>()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const who = KIND_KEYS.find((kind) => kind === params.get('who'))
  const cancelled = params.get('who') === 'cancelled'
  const all = params.get('all') === '1'
  const page = Math.max(1, Number(params.get('page')) || 1)
  // Từ khóa có thể là tên hoặc email nên không để trên URL.
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<'add' | 'capacity' | 'message' | 'emails' | null>(null)
  const { exporting, download } = useRegistrationExport(id)

  const event = useApi<AdminEvent>(id ? `/admin/events/${id}` : null)
  const filters = useMemo(() => ({ status: cancelled ? 'CANCELLED' : 'REGISTERED', ...(who ? { who } : {}), ...(search ? { search } : {}) }), [cancelled, who, search])
  const options = useMemo(() => ({ method: 'POST' as const, body: { ...filters, page, pageSize: all ? 100 : 20 } }), [filters, page, all])
  const isContest = event.data?.eventType === CONTEST_TYPE
  const list = useApi<RegistrationSearchResult>(id && !isContest ? `/admin/events/${id}/registrations/search` : null, options, { keepPrevious: true })

  const { data } = list
  const info = event.data
  const items = data?.items ?? []
  const counts = data?.kindCounts
  const registered = counts ? KIND_KEYS.reduce((sum, kind) => sum + counts[kind], 0) : (info?.registeredCount ?? 0)
  const left = info && info.capacity !== null ? Math.max(0, info.capacity - registered) : null
  const open = info?.status === 'PUBLISHED' && !info.postponedAt && !info.attendanceFinalizedAt && new Date(info.endAt) > new Date()
  const editable = info?.status === 'DRAFT' || info?.status === 'PUBLISHED'

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries({ page: null, ...next })) {
      if (value === null) merged.delete(key)
      else merged.set(key, value)
    }
    setParams(merged)
  }
  const reload = () => {
    event.reload()
    list.reload()
  }

  const chip = (value: string | null, label: string, count: number, active: boolean) => (
    <button key={label} type="button" aria-pressed={active} onClick={() => update({ who: value, all: null })} className={pillClass(active)}>
      {label} {count}
    </button>
  )
  function greeting(item: EventRegistrationItem) {
    if (!info) return ''
    const hello = `Chào ${givenName(item.fullName ?? 'bạn')}, tụi mình là APC đây.`
    // Buổi đã xong, đang hoãn hay đã hủy thì không hẹn gặp nữa.
    if (!open || cancelled) return `${hello} Tụi mình nhắn bạn về buổi ${info.title} nhé.`
    return `${hello} Hẹn gặp bạn ở ${info.title}, ${weekdayDate(info.startAt)} lúc ${formatTime(info.startAt)}${info.location ? ` tại ${info.location}` : ''} nhé.`
  }

  if (event.data && isContest)
    return (
      <main>
        <EventTabHead id={id} event={event.data} reload={event.reload} />
        <WithSite>
          <ContestantsView event={event.data} onChanged={event.reload} />
        </WithSite>
      </main>
    )
  return (
    <main>
      <EventTabHead id={id} event={info} reload={reload} />
      <AsyncState loading={event.loading || list.loading} error={list.error ?? event.error} empty={false} refreshing={list.refreshing} onRetry={reload}>
        {info && data && (
          <>
            <div className="list-head">
              <div className="list-head-row justify-between">
                <div className="min-w-0 max-sm:w-full sm:w-[340px]">
                  <p className="flex items-baseline justify-between gap-3 font-extrabold">
                    <span>
                      <b className="font-display text-[32px] font-extrabold leading-none">{registered}</b> {info.capacity === null ? 'bạn đã giữ chỗ' : `trên ${info.capacity} chỗ`}
                    </span>
                    {left !== null && <span className={left > 0 ? 'text-[#17603A]' : 'text-apc-red-deep'}>{left > 0 ? `Còn ${left} chỗ` : 'Đã hết chỗ'}</span>}
                  </p>
                  {info.capacity !== null && <progress aria-label="Số chỗ đã giữ" className="seat-bar mt-1.5" max={info.capacity} value={Math.min(registered, info.capacity)} />}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {open && (
                    <StickyAction>
                      <Button type="button" onClick={() => setDialog('add')}>
                        <Icon name="person_add" className="text-[20px]" />
                        Thêm người
                      </Button>
                    </StickyAction>
                  )}
                  <Button type="button" variant="outline" disabled={exporting || data.total === 0} onClick={() => void download(filters)}>
                    <Icon name="download" className="text-[20px]" />
                    {exporting ? 'Đang tải…' : 'Tải danh sách'}
                  </Button>
                  <ActionMenu
                    compact
                    label="Việc khác với danh sách giữ chỗ"
                    items={[
                      ...(editable && info.capacity !== null ? [{ label: 'Tăng số chỗ', icon: 'add_circle', onClick: () => setDialog('capacity') }] : []),
                      ...(open ? [{ label: 'Chép tin cho nhóm', icon: 'content_copy', onClick: () => setDialog('message') }] : []),
                      { label: 'Chép email để dán vào Bcc', icon: 'mail', onClick: () => setDialog('emails') },
                    ]}
                  />
                </div>
              </div>
              <div className="list-head-row">
                <div role="group" aria-label="Lọc theo loại người" className="flex min-w-0 max-w-full gap-2 overflow-x-auto sm:flex-1">
                  {chip(null, 'Tất cả', registered, !who && !cancelled)}
                  {KIND_KEYS.map((kind) => (kind !== 'GUEST' || data.kindCounts.GUEST > 0 || who === 'GUEST' ? chip(kind, KINDS[kind].chip, data.kindCounts[kind], who === kind) : null))}
                  {(data.cancelledCount > 0 || cancelled) && chip('cancelled', 'Đã hủy', data.cancelledCount, cancelled)}
                </div>
                <SearchField
                  label="Tên, email hoặc MSSV"
                  value={search}
                  onSearch={(value) => {
                    setSearch(value)
                    if (params.has('page')) update({})
                  }}
                />
              </div>
            </div>

            <AsyncState
              loading={false}
              empty={items.length === 0}
              filtered={search !== ''}
              emptyText={search ? `Không thấy ai tên “${search}”` : registered === 0 && !cancelled ? 'Chưa có ai giữ chỗ' : 'Không có bạn nào ở mục này'}
              emptyNote={search ? undefined : registered === 0 && !cancelled ? 'Bạn chép tin mời vào nhóm Zalo để mọi người biết nhé.' : undefined}
              emptyAction={
                !search && registered === 0 && !cancelled && open ? (
                  <Button type="button" variant="blue" onClick={() => setDialog('message')}>
                    Chép tin cho nhóm
                  </Button>
                ) : undefined
              }
            >
              <div className="overflow-hidden rounded-xl border border-[#D5DDE8]">
                <div className="admin-scroll">
                  <table className="admin-table seat-table">
                    <thead>
                      <tr>
                        <th>Tên</th>
                        <th className="max-md:hidden">Phân loại</th>
                        <th className="max-md:hidden">MSSV</th>
                        <th className="max-lg:hidden">Lớp</th>
                        <th className="max-lg:hidden">Trường</th>
                        <th className="max-md:hidden">{cancelled ? 'Hủy lúc' : 'Giữ chỗ lúc'}</th>
                        <th>
                          <span className="sr-only">Nhắn</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => {
                        const name = item.fullName ?? 'Khách'
                        const kind = KINDS[item.kind]
                        const time = seatTime((cancelled && item.cancelledAt) || item.registeredAt)
                        return (
                          <tr key={item.id}>
                            <td>
                              <div className="flex items-center gap-4 max-md:gap-3">
                                <PersonAvatar name={name} src={item.avatarUrl} size={38} />
                                <p className="min-w-0 [overflow-wrap:anywhere]">
                                  <b className="text-[16px]">{name}</b>
                                  <span className="block text-[14.5px] text-muted md:hidden">{[kind.label, item.kind === 'OTHER_SCHOOL' ? item.school : item.studentId].filter(Boolean).join(', ')}</span>
                                  <span className="block text-[14.5px] text-muted md:hidden">{time}</span>
                                </p>
                              </div>
                            </td>
                            <td className="max-md:hidden">
                              <span className={`admin-badge !text-[14.5px] ${kind.badge}`}>{kind.label}</span>
                            </td>
                            <td className="max-md:hidden">{item.studentId ?? '–'}</td>
                            <td className="max-lg:hidden">{item.className ?? '–'}</td>
                            <td className="text-muted max-lg:hidden">{schoolOf(item)}</td>
                            <td className="whitespace-nowrap text-muted max-md:hidden">{time}</td>
                            <td className="w-[1%]">
                              <Contact item={item} name={name} text={greeting(item)} />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[#D5DDE8] px-4 py-3">
                  <p className="text-muted">
                    {items.length} trên {data.total} người, ai mới giữ chỗ nằm trên
                  </p>
                  {data.total > data.pageSize &&
                    (all ? (
                      <Pagination currentPage={data.page} totalPages={Math.ceil(data.total / data.pageSize)} onPageChange={(next) => update({ page: String(next) })} />
                    ) : (
                      <Button type="button" variant="text" onClick={() => update({ all: '1' })}>
                        <Icon name="expand_more" className="text-[20px]" />
                        Xem tất cả
                      </Button>
                    ))}
                </div>
              </div>
            </AsyncState>

            {dialog === 'add' && (
              <AddPersonDialog
                eventId={id}
                mode="seat"
                onClose={() => setDialog(null)}
                onAdded={({ added, item }) => {
                  setDialog(null)
                  reload()
                  toast(added ? `Đã thêm ${item.fullName} vào danh sách` : `${item.fullName} đã giữ chỗ từ trước rồi`)
                }}
              />
            )}
            {dialog === 'capacity' && (
              <CapacityDialog
                event={info}
                registered={registered}
                onClose={() => setDialog(null)}
                onReload={reload}
                onDone={(capacity) => {
                  setDialog(null)
                  reload()
                  toast(`Buổi này giờ có ${capacity} chỗ`)
                }}
              />
            )}
            {dialog === 'message' && <GroupMessageDialog event={info} left={left} onClose={() => setDialog(null)} />}
            {dialog === 'emails' && <EmailsDialog eventId={id} filters={filters} onClose={() => setDialog(null)} />}
          </>
        )}
      </AsyncState>
    </main>
  )
}

/** Có số Zalo thì nhắn Zalo, không có thì gửi email; thiếu cả hai thì để trống. */
function Contact({ item, name, text }: { item: EventRegistrationItem; name: string; text: string }) {
  if (zaloLink(item.phone)) return <ZaloButton phone={item.phone} text={text} compactName={name} />
  if (!item.email) return null
  return (
    <a href={`mailto:${item.email}`} title={`Gửi email cho ${name}`} className="grid h-11 w-11 place-items-center rounded-[9px] bg-soft text-apc-blue hover:bg-apc-blue-pale">
      <Icon name="mail" className="text-[20px]" />
      <span className="sr-only">Gửi email cho {name}</span>
    </a>
  )
}
