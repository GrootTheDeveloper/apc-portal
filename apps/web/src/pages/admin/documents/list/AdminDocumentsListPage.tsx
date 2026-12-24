import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { FilterSelect } from '../../../../components/FilterSelect'
import { FilterSheet } from '../../../../components/FilterSheet'
import { Icon } from '../../../../components/Icon'
import { ListHead } from '../../../../components/ListHead'
import { SearchField } from '../../../../components/SearchField'
import { Seo } from '../../../../components/Seo'
import { ShortList } from '../../../../components/ShortList'
import { useApi } from '../../../../hooks/useApi'
import { usePortalMobile } from '../../../../hooks/usePortalMobile'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../../lib/api'
import { schoolYearOf, schoolYearOptions, yearLabel } from '../../../../lib/clubYear'
import { safeHttpUrl } from '../../../../lib/content'
import {
  ADMIN_GROUP_ORDER,
  audienceBadge,
  daysLeft,
  departmentLabel,
  DOCUMENT_CATEGORIES,
  documentAuthor,
  documentDate,
  fileKind,
  filterDocuments,
  groupByCategory,
  shortDate,
} from '../../../../lib/documents'
import { FileTile } from '../FileTile'
import { type DocumentItem, downloadUrl } from '../types'
import { useDocumentDepartments } from '../useDocumentDepartments'

const ROW = 'relative flex items-center gap-3 rounded-xl border border-[#d5dde8] bg-paper px-3 py-2.5'
const SQUARE = 'relative z-[1] grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft text-ink hover:bg-apc-blue-pale'

export function AdminDocumentsListPage() {
  const [params, setParams] = useSearchParams()
  const archivedView = params.get('view') === 'cat'
  const q = params.get('q') ?? ''
  const year = params.get('year') ?? ''
  const audience = params.get('xem') ?? ''
  const category = params.get('muc') ?? ''
  // Cả thư viện của CLB gói trong một trang, lọc ở trình duyệt.
  const active = useApi<Page<DocumentItem>>('/admin/documents?status=ACTIVE&pageSize=1000')
  const archived = useApi<Page<DocumentItem>>('/admin/documents?status=ARCHIVED&pageSize=1000')
  const { board, departments } = useDocumentDepartments()

  function update(changes: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace })
  }

  const all = active.data?.items ?? []
  const matched = filterDocuments(all, { q, year, audience })
  const groups = groupByCategory(category ? matched.filter((document) => document.category === category) : matched, ADMIN_GROUP_ORDER)
  const filtered = !!(q || year || audience || category)
  const years = schoolYearOptions(Number(year) || schoolYearOf(new Date()))

  /** Trưởng ban chỉ có ô năm để chọn nên không cần tấm Lọc. */
  const folded = usePortalMobile() && board
  const yearSelect = (
    <FilterSelect label="Năm học" icon="calendar_month" value={year} onChange={(value) => update({ year: value })}>
      <option value="">Mọi năm</option>
      {years.map((option) => (
        <option key={option} value={option}>
          Năm học {yearLabel(option)}
        </option>
      ))}
    </FilterSelect>
  )
  const audienceSelect = (
    <FilterSelect label="Quyền xem" value={audience} onChange={(value) => update({ xem: value })}>
      <option value="">Quyền xem: tất cả</option>
      <option value="club">Cả CLB</option>
      {departments.map((department) => (
        <option key={department.id} value={department.id}>
          {departmentLabel(department.name)}
        </option>
      ))}
      <option value="board">Chỉ Ban Chủ nhiệm</option>
    </FilterSelect>
  )
  const archivedPill = (
    <button type="button" className={pillClass(false)} onClick={() => update({ view: 'cat' })}>
      Đã cất {archived.data?.total}
    </button>
  )

  return (
    <main>
      <Seo title="Tài liệu" description="Thư viện tài liệu nội bộ APC." path="/admin/documents" robots="noindex, nofollow" />
      <h1 className="sr-only">Tài liệu của CLB</h1>
      <ListHead
        tabs={
          archivedView ? (
            <div role="group" aria-label="Đang dùng hay đã cất" className="flex gap-2">
              <button type="button" aria-pressed={false} className={pillClass(false)} onClick={() => update({ view: '' })}>
                Đang dùng {active.data?.total}
              </button>
              <button type="button" aria-pressed className={pillClass(true)}>
                Đã cất {archived.data?.total}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 max-sm:contents">
              <SearchField label="Tên tài liệu" value={q} onSearch={(value) => update({ q: value }, true)} />
              {folded ? (
                <FilterSheet count={[year, audience].filter(Boolean).length} onClear={() => update({ year: '', xem: '' })}>
                  {yearSelect}
                  {audienceSelect}
                </FilterSheet>
              ) : (
                <>
                  {board && audienceSelect}
                  {archivedPill}
                </>
              )}
            </div>
          )
        }
        extra={!archivedView && !folded && yearSelect}
        action={
          <Link to="/admin/documents/upload" className={buttonClass()}>
            <Icon name="upload" className="text-[20px]" />
            Tải tài liệu lên
          </Link>
        }
      >
        {!archivedView && (
          <div role="group" aria-label="Lọc theo mục" className="flex max-w-full gap-2 max-sm:overflow-x-auto sm:flex-wrap">
            <button type="button" aria-pressed={!category} className={pillClass(!category)} onClick={() => update({ muc: '' })}>
              Tất cả {active.data && matched.length}
            </button>
            {DOCUMENT_CATEGORIES.map(({ name }) => (
              <button key={name} type="button" aria-pressed={category === name} className={pillClass(category === name)} onClick={() => update({ muc: name })}>
                {name}
              </button>
            ))}
            {folded && archivedPill}
          </div>
        )}
      </ListHead>

      {archivedView ? (
        <AsyncState loading={archived.loading} error={archived.error} empty={!archived.data?.items.length} emptyText="Chưa có tài liệu nào được cất" onRetry={archived.reload}>
          <ArchivedList
            documents={archived.data?.items ?? []}
            onRestored={() => {
              active.reload()
              archived.reload()
            }}
          />
        </AsyncState>
      ) : (
        <AsyncState
          loading={active.loading}
          error={active.error}
          empty={groups.length === 0}
          filtered={filtered}
          emptyText={q ? `Không thấy tài liệu nào tên “${q}”` : filtered ? 'Không có tài liệu nào khớp bộ lọc' : 'Chưa có tài liệu nào'}
          emptyNote={filtered ? undefined : 'Bạn tải tài liệu đầu tiên lên để mọi người dùng chung nhé.'}
          emptyAction={
            filtered && (
              <Button variant="blue" onClick={() => setParams(new URLSearchParams())}>
                Bỏ tìm và lọc
              </Button>
            )
          }
          onRetry={active.reload}
        >
          <div className="flex flex-col gap-3">
            {groups.map((group) => (
              <section key={group.category}>
                <h2 className="mb-1.5 font-display text-[19px] font-bold">
                  {group.category} <span className="ml-1 text-[15px] text-muted">{group.items.length}</span>
                </h2>
                <ShortList items={group.items} limit={4} noun="tài liệu" all={filtered}>
                  {(shown) => (
                    <ul className="grid gap-1.5 xl:grid-cols-2">
                      {shown.map((document) => (
                        <DocumentRow key={document.id} document={document} />
                      ))}
                    </ul>
                  )}
                </ShortList>
              </section>
            ))}
            {active.data && active.data.total > all.length && <p className="text-muted">Đang hiện {all.length} tài liệu mới nhất.</p>}
          </div>
        </AsyncState>
      )}
    </main>
  )
}

function DocumentRow({ document }: { document: DocumentItem }) {
  const version = document.currentVersion
  const link = version ? null : safeHttpUrl(document.linkUrl)
  const badge = audienceBadge(document)
  const audience = (
    <>
      <Icon name={badge.icon} className="text-[18px]" />
      {badge.label}
    </>
  )
  return (
    <li className={`${ROW} hover:border-apc-blue`}>
      <FileTile plain="bg-soft" kind={fileKind(version?.mimeType)} />
      <div className="min-w-0 flex-1">
        {/* Bấm đâu trên dòng cũng mở, trừ nút tải. */}
        <Link to={`/admin/documents/${document.id}`} className="font-extrabold underline decoration-[#b9c6d8] underline-offset-4 [overflow-wrap:anywhere] after:absolute after:inset-0">
          {document.title}
        </Link>
        <p className="text-[14.5px] text-muted">
          {version ? `bản ${version.versionNumber}` : 'liên kết'}, {shortDate(documentDate(document))}, {documentAuthor(document)}
        </p>
        <p className="flex items-center gap-1.5 text-[14.5px] font-bold text-muted sm:hidden">{audience}</p>
      </div>
      <p className="flex items-center gap-1.5 pr-4 text-[14.5px] font-bold text-muted max-sm:hidden">{audience}</p>
      {version?.scanStatus === 'CLEAN' && (
        <a className={SQUARE} href={downloadUrl(document.id, version.id)} aria-label={`Tải ${document.title}`} title="Tải xuống">
          <Icon name="download" className="text-[22px]" />
        </a>
      )}
      {version && version.scanStatus !== 'CLEAN' && <span className="admin-badge admin-badge-gold">Đang quét tệp</span>}
      {link && (
        <a className={SQUARE} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Mở liên kết ${document.title}`} title="Mở liên kết">
          <Icon name="open_in_new" className="text-[22px]" />
        </a>
      )}
    </li>
  )
}

/** "Hồ Gia Long" → "Gia Long" */
const shortName = (name: string) => name.split(' ').slice(-2).join(' ')

function ArchivedList({ documents, onRestored }: { documents: DocumentItem[]; onRestored: () => void }) {
  const toast = useToast()
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')

  async function restore(document: DocumentItem) {
    setPending(document.id)
    setError('')
    try {
      await api(`/admin/documents/${document.id}/restore`, { method: 'POST', body: { updatedAt: document.updatedAt } })
      toast(`Đã lấy lại “${document.title}”`)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lấy lại được. Bạn thử lại giúp nhé.')
    } finally {
      setPending('')
      onRestored()
    }
  }

  return (
    <>
      {error && (
        <p role="alert" className="admin-note admin-note-red">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-1.5">
        {documents.map((document) => {
          const left = document.restoreUntil ? daysLeft(document.restoreUntil) : 30
          return (
            <li key={document.id} className={`${ROW} flex-wrap`}>
              <Icon name="inventory_2" className="text-[24px] text-muted" />
              <div className="min-w-[12rem] flex-1">
                <p className="font-extrabold [overflow-wrap:anywhere]">{document.title}</p>
                <p className="text-[14.5px] text-muted">
                  {document.archivedBy ? `${shortName(document.archivedBy.fullName)} đã cất` : 'Đã cất'}
                  {document.archivedAt && ` ngày ${shortDate(document.archivedAt)}`}, {left > 0 ? `còn ${left} ngày` : 'đã quá 30 ngày'}
                </p>
              </div>
              {left > 0 && (
                <Button variant="blue" className="ml-auto" disabled={!!pending} onClick={() => restore(document)} aria-label={`Khôi phục ${document.title}`}>
                  <Icon name="undo" className="text-[20px]" />
                  {pending === document.id ? 'Đang lấy lại…' : 'Khôi phục'}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-[14.5px] text-muted">Sau 30 ngày, bạn không lấy lại được ở đây nữa, nhưng tụi mình vẫn giữ dữ liệu.</p>
    </>
  )
}
