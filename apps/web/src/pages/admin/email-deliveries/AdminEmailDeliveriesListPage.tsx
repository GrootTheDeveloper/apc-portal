import { useContext, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FilterSelect } from '../../../components/FilterSelect'
import { Icon } from '../../../components/Icon'
import { type IncidentAccess, IncidentGate } from '../../../components/IncidentGate'
import { Seo } from '../../../components/Seo'
import { RefreshContext, useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasAnyRole, hasRole } from '../../../lib/auth'
import { DeliveryRows } from './DeliveryRows'
import { MailboxCard } from './MailboxCard'
import { type DeliveryPageData, INCIDENT_NOTE, TYPE_LABEL, VIEWER_ROLES } from './types'

const PAGE_SIZE = 20
const GROUPS = [
  { value: '', label: 'Tất cả', count: 'all' },
  { value: 'failed', label: 'Chưa gửi được', count: 'failed' },
  { value: 'waiting', label: 'Đang chờ', count: 'waiting' },
] as const

/** Một trang của danh sách; quyền INCIDENT gửi mã sự cố trong body, không đặt trên URL. */
function useDeliveries(query: string, access: IncidentAccess | null, incidentMode: boolean, page: number) {
  const options = useMemo(
    () =>
      incidentMode && access
        ? { method: 'POST' as const, body: { ...Object.fromEntries(new URLSearchParams(query)), page, pageSize: PAGE_SIZE, ...access } }
        : undefined,
    [incidentMode, access, query, page],
  )
  const path = incidentMode
    ? access && '/admin/email-deliveries/search'
    : `/admin/email-deliveries?${query}&page=${page}&pageSize=${PAGE_SIZE}`
  return useApi<DeliveryPageData>(path, options, { keepPrevious: true })
}

type ListProps = { query: string; search: string; access: IncidentAccess | null; incidentMode: boolean; canRetry: boolean; onChanged: () => void }

/** Phần "Xem thêm": mỗi trang tự tải. */
function MorePage({ page, query, search, access, incidentMode, canRetry, onChanged }: ListProps & { page: number }) {
  const more = useDeliveries(query, access, incidentMode, page)
  return (
    <AsyncState loading={more.loading} error={more.error} empty={false} onRetry={more.reload}>
      <DeliveryRows
        items={more.data?.items ?? []}
        search={search}
        access={access}
        canRetry={canRetry}
        onChanged={onChanged}
      />
    </AsyncState>
  )
}

/**
 * Thư đã gửi (NTF-04). Trưởng ban: ban mình; BOARD: tất cả; TECH_ADMIN: chỉ thông tin giao nhận, sau khi nhập mã sự cố
 * và lý do. Thư chưa tới đứng đầu.
 */
export function AdminEmailDeliveriesListPage() {
  const { user } = useAuth()
  const incidentMode = !hasAnyRole(user, VIEWER_ROLES)
  const canRetry = !incidentMode && hasRole(user, 'BOARD')
  const [params, setParams] = useSearchParams()
  const [access, setAccess] = useState<IncidentAccess | null>(null)
  const [pages, setPages] = useState(1)
  // Một thư đổi trạng thái là đổi thứ tự, nên mọi trang đang mở cùng tải lại.
  const refresh = useContext(RefreshContext)
  const [version, setVersion] = useState(0)
  // `status=FAILED` là link từ trang Hôm nay.
  const group = params.get('group') ?? (params.get('status') === 'FAILED' ? 'failed' : '')
  const type = params.get('type') ?? ''
  const query = new URLSearchParams({ ...(group ? { group } : {}), ...(type ? { type } : {}) }).toString()

  const list = useDeliveries(query, access, incidentMode, 1)
  const data = list.data
  const total = data?.total ?? 0
  const shown = Math.min(total, pages * PAGE_SIZE)
  // 422 từ quyền INCIDENT: sai dạng mã hoặc thiếu lý do → quay lại form, giữ thông báo.
  const incidentError = incidentMode && access && list.error?.status === 422 ? list.error.message : undefined

  function update(key: 'group' | 'type', value: string) {
    const next = new URLSearchParams(params)
    next.delete('status')
    if (key === 'type' && group) next.set('group', group)
    if (value) next.set(key, value)
    else next.delete(key)
    setPages(1)
    setParams(next, { replace: true })
  }

  function reloadAll() {
    list.reload()
    setVersion((current) => current + 1)
  }

  const shared = { query, search: params.toString(), access, incidentMode, canRetry, onChanged: reloadAll }

  return (
    <main>
      <Seo title="Email đã gửi" description="Theo dõi các thư CLB APC đã gửi." path="/admin/email-deliveries" robots="noindex, nofollow" />
      <h1 className="sr-only">Email đã gửi</h1>

      {incidentMode && (!access || incidentError) ? (
        <div className="delivery-layout">
          <IncidentGate submitLabel="Xem email" onSubmit={setAccess} {...(incidentError ? { error: incidentError } : {})}>
            {INCIDENT_NOTE}
          </IncidentGate>
          <MailboxCard onSent={reloadAll} />
        </div>
      ) : (
        <div className={hasAnyRole(user, ['BOARD', 'TECH_ADMIN']) ? 'delivery-layout' : undefined}>
          <section className="admin-panel min-w-0 self-start !rounded-[14px]">
            <div className="delivery-filters">
              <div role="group" aria-label="Tình trạng" className="flex flex-wrap gap-2">
                {GROUPS.map((item) => (
                  <button key={item.value} type="button" className={pillClass(group === item.value)} aria-pressed={group === item.value} onClick={() => update('group', item.value)}>
                    {item.label}
                    {data && ` ${data.counts[item.count]}`}
                  </button>
                ))}
              </div>
              <FilterSelect label="Loại thư" icon="filter_list" value={type} onChange={(value) => update('type', value)}>
                <option value="">Mọi loại thư</option>
                {Object.entries(TYPE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </FilterSelect>
            </div>
            <AsyncState
              loading={list.loading}
              error={list.error}
              refreshing={list.refreshing}
              empty={data?.items.length === 0}
              filtered={!!query}
              emptyText={query ? 'Không có thư nào ở mục này' : 'Chưa có thư nào'}
              emptyNote={query ? 'Bạn thử chọn "Tất cả" hoặc loại thư khác nhé.' : 'Thư gửi cho ứng viên và người giữ chỗ sẽ hiện ở đây.'}
              emptyAction={query ? <Button type="button" variant="outline" onClick={() => setParams({}, { replace: true })}>Xem mọi thư</Button> : undefined}
              onRetry={list.reload}
            >
              <DeliveryRows items={data?.items ?? []} search={shared.search} access={access} canRetry={canRetry} onChanged={reloadAll} />
              <RefreshContext.Provider value={refresh + version}>
                {Array.from({ length: pages - 1 }, (_, index) => (
                  <MorePage key={`${query}:${index}`} page={index + 2} {...shared} />
                ))}
              </RefreshContext.Provider>
              <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                <p className="text-[14px] text-muted">{shown} trên {total} thư</p>
                {shown < total && (
                  <Button type="button" variant="text" onClick={() => setPages((count) => count + 1)}>
                    <Icon name="expand_more" className="text-[20px]" />
                    Xem thêm
                  </Button>
                )}
              </div>
            </AsyncState>
          </section>
          {hasAnyRole(user, ['BOARD', 'TECH_ADMIN']) && <MailboxCard onSent={reloadAll} />}
        </div>
      )}
    </main>
  )
}
