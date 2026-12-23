import { useState } from 'react'

import { ActionMenu } from '../../../../components/ActionMenu'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { formatDayMonth } from '../../../../lib/format'
import { AddPersonDialog } from '../AddPerson'
import { EmailsDialog, GroupMessageDialog } from '../registrations/RegistrationDialogs'
import type { AdminEvent } from '../types'
import { useRegistrationExport } from '../useRegistrationExport'
import { AccountsDialog, ContactButton, ContestantDialog } from './ContestantDialogs'
import { cohortOrSchool, type Contestants } from './types'

const FIRST_SHOWN = 8
const FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'missing', label: 'Còn thiếu' },
  { key: 'guest', label: 'Khách' },
] as const
type Filter = (typeof FILTERS)[number]['key']
const REGISTERED = { status: 'REGISTERED' }

type Dialog = { kind: 'accounts'; ids: string[] } | { kind: 'person'; id: string } | { kind: 'add' | 'message' | 'emails' }

/** Tab Thí sinh của cuộc thi: ai chưa có tài khoản thi, nhắn từng bạn, đánh dấu khách không xét giải. */
export function ContestantsView({ event, onChanged }: { event: AdminEvent; onChanged: () => void }) {
  const toast = useToast()
  const { data, error, loading, refreshing, reload } = useApi<Contestants>(`/admin/events/${event.id}/contestants`)
  const { exporting, download } = useRegistrationExport(event.id)
  const [filter, setFilter] = useState<Filter>('all')
  const [all, setAll] = useState(false)
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)

  const people = data?.items ?? []
  const missing = people.filter(({ judgeAccount }) => !judgeAccount)
  const groups = { all: people, missing, guest: people.filter(({ notForPrize }) => notForPrize) }
  const needle = search.trim().toLocaleLowerCase('vi')
  const found = groups[filter].filter((person) => [person.fullName, person.studentId, person.email, person.judgeAccount].some((text) => text?.toLocaleLowerCase('vi').includes(needle)))
  const shown = all ? found : found.slice(0, FIRST_SHOWN)
  const open = event.status === 'PUBLISHED' && !event.postponedAt && new Date(event.endAt) > new Date()
  const editable = event.status !== 'ARCHIVED' && event.status !== 'CANCELLED'
  const person = dialog?.kind === 'person' ? people.find(({ id }) => id === dialog.id) : undefined
  const refresh = () => {
    reload()
    onChanged()
  }

  return (
    <AsyncState loading={loading} error={error} empty={false} refreshing={refreshing} onRetry={reload}>
      {editable && missing.length > 0 && (
        <section aria-label="Thiếu tài khoản" className="mb-3.5 flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-xl bg-apc-gold py-3 pl-[18px] pr-3.5">
          <Icon name="key_off" className="text-[30px]" />
          <p className="min-w-0 flex-1 basis-56">
            <b className="block font-display text-[21px] font-bold leading-tight">Hiện có {missing.length} bạn chưa có tài khoản UMTOJ</b>
            Nếu chưa có tài khoản, các bạn ấy sẽ không thi sơ loại được.
          </p>
          <Button type="button" className="!min-h-[50px] max-sm:w-full" onClick={() => setDialog({ kind: 'accounts', ids: missing.map(({ id }) => id) })}>
            <Icon name="key" className="text-[20px]" />
            Điền tài khoản
          </Button>
        </section>
      )}

      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div role="group" aria-label="Lọc thí sinh" className="flex flex-wrap gap-2">
          {FILTERS.map(({ key, label }) => (
            <button key={key} type="button" aria-pressed={filter === key} className={pillClass(filter === key)} onClick={() => setFilter(key)}>
              {label} {groups[key].length}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" disabled={exporting || people.length === 0} onClick={() => void download(REGISTERED)}>
            <Icon name="download" className="text-[20px]" />
            {exporting ? 'Đang tải…' : 'Tải danh sách'}
          </Button>
          <ActionMenu
            compact
            label="Việc khác với danh sách thí sinh"
            items={[
              ...(open ? [{ label: 'Thêm khách mời', icon: 'person_add', onClick: () => setDialog({ kind: 'add' }) }] : []),
              { label: 'Chép tin cho nhóm', icon: 'content_copy', onClick: () => setDialog({ kind: 'message' }) },
              { label: 'Chép email để dán vào Bcc', icon: 'mail', onClick: () => setDialog({ kind: 'emails' }) },
            ]}
          />
        </div>
        {all && people.length > FIRST_SHOWN && <SearchField label="Tên, MSSV hoặc tài khoản" value={search} onSearch={setSearch} />}
      </div>

      <AsyncState
        loading={false}
        empty={found.length === 0}
        filtered={needle !== ''}
        emptyText={needle ? `Không thấy ai khớp “${search}”` : filter === 'missing' ? 'Bạn nào cũng có tài khoản rồi' : filter === 'guest' ? 'Chưa có khách không xét giải' : 'Chưa có ai đăng ký thi'}
        emptyNote={!needle && filter === 'all' ? 'Bạn chép tin mời vào nhóm Zalo để mọi người biết nhé.' : undefined}
        emptyAction={
          !needle && filter === 'all' && open ? (
            <Button type="button" variant="blue" onClick={() => setDialog({ kind: 'message' })}>
              Chép tin cho nhóm
            </Button>
          ) : undefined
        }
      >
        <div className="overflow-hidden rounded-xl border border-[#D5DDE8]">
          <table className="admin-table seat-table">
            <thead>
              <tr>
                <th>Thí sinh</th>
                <th className="max-md:hidden">Khóa, trường</th>
                <th className="max-md:hidden">Đăng ký</th>
                <th className="max-md:hidden">Tài khoản UMTOJ</th>
                <th>
                  <span className="sr-only">Nhắn</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => {
                const account = item.judgeAccount ? <span className="font-code text-[15px] font-semibold [overflow-wrap:anywhere]">{item.judgeAccount}</span> : <span className="admin-badge admin-badge-red">Chưa có</span>
                return (
                  <tr key={item.id}>
                    <td>
                      <div className="flex items-center gap-[11px]">
                        <PersonAvatar name={item.fullName} src={item.avatarUrl} size={36} />
                        <div className="min-w-0">
                          <span className="flex flex-wrap items-center gap-x-2.5">
                            <button type="button" className="tap min-h-6 text-left text-[16px] font-bold text-apc-blue [overflow-wrap:anywhere] hover:underline" onClick={() => setDialog({ kind: 'person', id: item.id })}>
                              {item.fullName}
                            </button>
                            {item.notForPrize && <span className="admin-badge !text-ink">Khách</span>}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[14.5px] text-muted md:hidden">
                            {cohortOrSchool(item)} {account}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="max-md:hidden">{cohortOrSchool(item)}</td>
                    <td className="text-muted max-md:hidden">{formatDayMonth(item.registeredAt)}</td>
                    <td className="max-md:hidden">{account}</td>
                    <td className="w-[1%] whitespace-nowrap">{!item.judgeAccount && <ContactButton person={item} event={event} narrow />}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D5DDE8] px-4 py-1.5">
            <p className="text-[14.5px] text-muted">
              {shown.length} trên {found.length} bạn
            </p>
            {found.length > shown.length ? (
              <Button type="button" variant="text" onClick={() => setAll(true)}>
                <Icon name="expand_more" className="text-[20px]" />
                Xem tất cả
              </Button>
            ) : (
              <span className="min-h-11" />
            )}
          </div>
        </div>
      </AsyncState>

      {dialog?.kind === 'accounts' && (
        <AccountsDialog
          event={event}
          people={people.filter(({ id }) => dialog.ids.includes(id))}
          onClose={() => setDialog(null)}
          onSaved={(count) => {
            setDialog(null)
            refresh()
            toast(`Đã lưu tài khoản của ${count} bạn`)
          }}
        />
      )}
      {person && (
        <ContestantDialog
          key={person.id}
          event={event}
          person={person}
          editable={editable}
          onClose={() => setDialog(null)}
          onChanged={reload}
          onAccount={() => setDialog({ kind: 'accounts', ids: [person.id] })}
        />
      )}
      {dialog?.kind === 'add' && (
        <AddPersonDialog
          eventId={event.id}
          mode="seat"
          onClose={() => setDialog(null)}
          onAdded={({ added, item }) => {
            setDialog(null)
            refresh()
            toast(added ? `Đã thêm ${item.fullName} vào danh sách` : `${item.fullName} đã có trong danh sách rồi`)
          }}
        />
      )}
      {dialog?.kind === 'message' && <GroupMessageDialog event={event} left={null} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'emails' && <EmailsDialog eventId={event.id} filters={REGISTERED} onClose={() => setDialog(null)} />}
    </AsyncState>
  )
}
