import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FilterSelect } from '../../../components/FilterSelect'
import { FilterSheet } from '../../../components/FilterSheet'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { type IncidentAccess, IncidentGate } from '../../../components/IncidentGate'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { SearchField } from '../../../components/SearchField'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { usePortalMobile } from '../../../hooks/usePortalMobile'
import { fieldErrors } from '../../../lib/formErrors'
import { formatTime } from '../../../lib/format'
import { actorLabel, AREA_BADGE, AREA_FILTERS, type AuditLogItem, type AuditLogPage, byDay, incidentScope, rangeKey, RANGES, validDay, vnDay, vnDayRange } from './types'

const PAGE_SIZE = 20
const DEFAULT_DAYS = 7
const AUTOMATIC = 'tu-chay'

/**
 * Nhật ký (B4, FLOW-21), chỉ đọc: mỗi dòng là một câu, bấm để xem trước và sau. Bộ lọc lưu trên URL trừ ô tìm (có thể là
 * tên người); mã sự cố và lý do gửi bằng POST. Ở chế độ sự cố mỗi lần tải là một dòng nhật ký.
 */
export function AuditLogsListPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [access, setAccess] = useState<IncidentAccess | null>(null)
  const [q, setQ] = useState('')
  const phone = usePortalMobile()
  const scope = incidentScope(user)
  const incidentMode = scope !== null && params.get('incident') === '1'
  const from = validDay(params.get('from')) ?? vnDay(1 - DEFAULT_DAYS)
  const to = validDay(params.get('to')) ?? vnDay(0)
  const [custom, setCustom] = useState(false)
  const range = custom ? 'custom' : rangeKey(from, to)
  const area = AREA_FILTERS.find((item) => item.key === (params.get('area') ?? ''))?.key ?? ''
  const actor = params.get('actor') ?? ''
  const filtered = !!(q || area || actor)

  const update = (values: Record<string, string>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )

  const filterKey = JSON.stringify({
    ...vnDayRange(from, to),
    pageSize: String(PAGE_SIZE),
    ...(area ? { area } : {}),
    ...(actor === AUTOMATIC ? { automatic: '1' } : actor ? { actor } : {}),
    ...(q ? { q } : {}),
  })
  // "Xem thêm" nối trang sau vào sau; đổi bộ lọc thì quay về trang đầu.
  const listKey = `${incidentMode}${filterKey}`
  const [asked, setAsked] = useState({ key: listKey, page: 1 })
  const page = asked.key === listKey ? asked.page : 1
  const request = useMemo(() => ({ ...(JSON.parse(filterKey) as Record<string, string>), page: String(page) }), [filterKey, page])
  const options = useMemo(
    () => (incidentMode && access ? { method: 'POST' as const, body: { ...request, ...access } } : undefined),
    [incidentMode, access, request],
  )
  const path = incidentMode ? (access ? '/admin/audit-logs/search' : null) : `/admin/audit-logs?${new URLSearchParams(request)}`
  const logs = useApi<AuditLogPage>(path, options, { keepPrevious: true })

  const [list, setList] = useState<{ source: AuditLogPage; items: AuditLogItem[] } | null>(null)
  const fresh = logs.data && !logs.refreshing ? logs.data : null
  if (fresh && list?.source !== fresh) {
    const before = fresh.page > 1 ? (list?.items ?? []) : []
    const seen = new Set(before.map((item) => item.id))
    setList({ source: fresh, items: [...before, ...fresh.items.filter((item) => !seen.has(item.id))] })
  }
  const items = list?.items ?? []
  const total = list?.source.total ?? 0
  const actors = list?.source.actors ?? []

  const issues = fieldErrors(logs.error)
  const incidentError = incidentMode ? (issues.incidentId ?? issues.reason)?.[0] : undefined
  const rangeText = range === 'custom' ? 'khoảng ngày đã chọn' : RANGES.find((item) => item.key === range)!.label.toLowerCase()

  function chooseRange(key: string) {
    const picked = RANGES.find((item) => item.key === key)
    setCustom(!picked)
    if (picked) update({ from: vnDay(1 - picked.days), to: vnDay(0) })
  }

  function clear() {
    setQ('')
    update({ area: '', actor: '' })
  }

  function switchMode(incident: boolean) {
    setList(null)
    if (!incident) setAccess(null)
    update({ incident: incident ? '1' : '' })
  }

  const selects = (
    <>
      <FilterSelect label="Người làm" value={actor} onChange={(value) => update({ actor: value })}>
        <option value="">Mọi người</option>
        <option value={AUTOMATIC}>Hệ thống tự chạy</option>
        {actors.map((item) => (
          <option key={item.id} value={item.id}>{item.fullName}</option>
        ))}
      </FilterSelect>
      <FilterSelect label="Khoảng ngày" icon="calendar_month" value={range} onChange={chooseRange}>
        {RANGES.map((item) => (
          <option key={item.key} value={item.key}>{item.label}</option>
        ))}
        <option value="custom">Chọn ngày</option>
      </FilterSelect>
    </>
  )
  const dates = range === 'custom' && (
    <div className="list-head-row">
      <label className={labelClass}>
        Từ ngày
        <input type="date" className={inputClass} value={from} max={to} onChange={(event) => event.target.value && update({ from: event.target.value })} />
      </label>
      <label className={labelClass}>
        Đến ngày
        <input type="date" className={inputClass} value={to} min={from} onChange={(event) => event.target.value && update({ to: event.target.value })} />
      </label>
    </div>
  )

  return (
    <main>
      <Seo title="Nhật ký thao tác" description="Ai đã làm gì và vào lúc nào trên APC Portal." path="/admin/audit-logs" robots="noindex, nofollow" />
      <h1 className="sr-only">Nhật ký thao tác</h1>

      {incidentMode && (
        <p className="admin-note admin-note-gold flex flex-wrap items-center justify-between gap-2">
          Bạn đang xem nhật ký {scope} theo mã sự cố.
          <Button type="button" variant="outline" onClick={() => switchMode(false)}>
            Về nhật ký thường
          </Button>
        </p>
      )}

      {incidentMode && (!access || incidentError) ? (
        <IncidentGate submitLabel="Xem nhật ký" onSubmit={setAccess} {...(incidentError ? { error: incidentError } : {})}>
          Nhật ký {scope} chỉ xem được khi có sự cố đã ghi trong sổ sự cố. Mỗi lần xem đều được ghi lại.
        </IncidentGate>
      ) : (
        <>
          <div className="list-head">
            <div className="list-head-row">
              <SearchField label="Tên người hoặc công việc" value={q} onSearch={setQ} />
              {phone ? (
                <FilterSheet
                  count={[actor, range !== '7'].filter(Boolean).length}
                  onClear={() => {
                    setCustom(false)
                    update({ actor: '', from: '', to: '' })
                  }}
                >
                  {selects}
                  {dates}
                </FilterSheet>
              ) : (
                selects
              )}
            </div>
            {!phone && dates}
            <div className="list-head-row" role="group" aria-label="Lọc theo mảng">
              {AREA_FILTERS.map((item) => (
                <button key={item.key} type="button" aria-pressed={item.key === area} className={pillClass(item.key === area)} onClick={() => update({ area: item.key })}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <AsyncState
            loading={logs.loading || (!list && logs.refreshing)}
            error={logs.error}
            refreshing={logs.refreshing}
            empty={items.length === 0}
            filtered={filtered}
            emptyText={filtered ? 'Không thấy hoạt động nào khớp' : `Chưa có hoạt động nào trong ${rangeText}`}
            emptyNote={filtered ? `Bạn thử bỏ bớt điều kiện lọc hoặc chọn khoảng ngày rộng hơn nhé.${scope && !incidentMode ? ` Nhật ký ${scope} thì chỉ xem được theo mã sự cố.` : ''}` : undefined}
            emptyAction={filtered ? <Button type="button" variant="outline" onClick={clear}>Bỏ lọc</Button> : undefined}
            onRetry={logs.reload}
          >
            <section className="admin-panel overflow-hidden">
              {byDay(items).map((day) => (
                <div key={day.heading}>
                  <h2 className="border-b border-[#d5dde8] bg-soft px-4 py-2.5 text-[14px] font-extrabold uppercase text-muted">{day.heading}</h2>
                  <ul>
                    {day.items.map((log) => (
                      <LogRow key={log.id} log={log} access={access} />
                    ))}
                  </ul>
                </div>
              ))}
              <div className="flex min-h-[64px] flex-wrap items-center justify-between gap-2 px-4 py-2">
                <p className="text-muted" role="status">
                  Có {total} hoạt động trong {rangeText}
                </p>
                {items.length < total && (
                  <Button type="button" variant="text" disabled={logs.refreshing} onClick={() => setAsked({ key: listKey, page: page + 1 })}>
                    <Icon name="expand_more" className="text-[20px]" />
                    Xem thêm
                  </Button>
                )}
              </div>
            </section>
          </AsyncState>

          {scope && !incidentMode && (
            <div className="mt-3">
              <Button type="button" variant="text" onClick={() => switchMode(true)}>
                <Icon name="lock" className="text-[20px]" />
                Xem theo mã sự cố
              </Button>
            </div>
          )}
        </>
      )}
    </main>
  )
}

/** Một dòng: giờ, người làm, câu kể việc, mảng. Mở ra là trước và sau, hoặc lý do. */
function LogRow({ log, access }: { log: AuditLogItem; access: IncidentAccess | null }) {
  const [open, setOpen] = useState(false)
  const badge = AREA_BADGE[log.area]
  return (
    <li className={`border-b border-[#d5dde8] ${open ? 'bg-soft' : ''}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft sm:gap-4 sm:py-4">
        <time dateTime={log.createdAt} className="w-[46px] shrink-0 text-[15px] font-bold text-muted">
          {formatTime(log.createdAt)}
        </time>
        {log.actor ? (
          <PersonAvatar name={log.actor.fullName} src={log.actor.avatarUrl} size={38} />
        ) : (
          <span aria-hidden className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-soft text-muted">
            <Icon name={log.serviceName ? 'settings' : 'person_off'} className="text-[22px]" />
          </span>
        )}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {log.actor ? <b>{actorLabel(log)}</b> : actorLabel(log)} {log.summary}
          <span className="mt-1 block sm:hidden">
            <span className={`admin-badge ${badge.tone}`}>{badge.label}</span>
          </span>
        </span>
        <span className={`admin-badge ${badge.tone} max-sm:!hidden`}>{badge.label}</span>
        <Icon name={open ? 'expand_less' : 'expand_more'} className="shrink-0 text-[22px] text-muted" />
      </button>
      {open && (
        <div className="grid gap-3 px-4 pb-4 sm:pl-[116px]">
          {log.change && (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <ChangeBox label="Trước" lines={log.change.before} />
              <ChangeBox label="Sau" lines={log.change.after} after />
            </div>
          )}
          {log.reason && <ChangeBox label="Lý do" lines={[log.reason]} />}
          {!log.change && !log.reason && <p className="text-muted">Việc này không có chi tiết kèm theo.</p>}
          <div>
            <Link className="font-bold text-apc-blue hover:underline" to={`/admin/audit-logs/${log.id}`} state={access ? { access } : undefined}>
              Xem chi tiết<span className="sr-only">: {log.summary}</span>
            </Link>
          </div>
        </div>
      )}
    </li>
  )
}

function ChangeBox({ label, lines, after = false }: { label: string; lines: string[]; after?: boolean }) {
  return (
    <div className={`rounded-[9px] bg-paper px-3.5 py-2.5 [overflow-wrap:anywhere] ${after ? 'shadow-[inset_0_0_0_2px_var(--blue)]' : ''}`}>
      <p className={`text-[14px] font-extrabold uppercase ${after ? 'text-apc-blue' : 'text-muted'}`}>{label}</p>
      {lines.map((line) => (
        <p key={line} className="font-bold">{line}</p>
      ))}
    </div>
  )
}
