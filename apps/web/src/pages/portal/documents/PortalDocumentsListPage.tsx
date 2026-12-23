import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { SearchField } from '../../../components/SearchField'
import { Seo } from '../../../components/Seo'
import { ShortList } from '../../../components/ShortList'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import type { Page } from '../../../lib/api'
import { safeHttpUrl } from '../../../lib/content'
import { DOCUMENT_CATEGORIES, documentAuthor, documentDate, fileKind, fileSize, filterDocuments, groupByCategory, isNew, shortDate } from '../../../lib/documents'
import { FileTile } from '../../admin/documents/FileTile'
import { type DocumentItem, downloadUrl } from '../../admin/documents/types'

const MINE = 'ban-minh'
const SQUARE = 'grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft text-ink hover:bg-apc-blue-pale'
const ORDER: readonly string[] = DOCUMENT_CATEGORIES.map((category) => category.name)

export function PortalDocumentsListPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const chip = params.get('muc') ?? ''
  const { data, loading, error, reload } = useApi<Page<DocumentItem>>('/portal/documents?pageSize=1000')

  function update(changes: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace })
  }

  const all = data?.items ?? []
  const matches = filterDocuments(all, { q })
  const mine = (document: DocumentItem) => document.scope === 'DEPARTMENT' && document.departmentId === user?.departmentId
  const documentsFor = (value: string) => matches.filter((document) => !value || (value === MINE ? mine(document) : document.category === value))

  const groups = groupByCategory(documentsFor(chip), ORDER)
  const chips = [{ value: '', label: 'Tất cả' }, ...(user?.departmentId ? [{ value: MINE, label: 'Của ban mình' }] : []), ...ORDER.map((name) => ({ value: name, label: name }))]

  return (
    <main>
      <Seo title="Tài liệu" description="Thư viện tài liệu nội bộ APC dành cho thành viên." path="/portal/documents" robots="noindex, nofollow" />
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3 lg:mb-6 lg:flex-nowrap">
        <div>
          <h1 className="font-display text-[29px] font-extrabold leading-[1.05] lg:text-[44px]">Tài liệu</h1>
          {data && <p className="text-muted max-lg:hidden">Hiện có {data.total} tài liệu của CLB và ban của bạn.</p>}
        </div>
        <div className="flex w-full lg:w-[430px] [&>.search-field]:flex-1 [&_.field]:!min-h-[52px] [&_.field]:!rounded-xl [&_.field]:!shadow-[inset_0_0_0_2px_#081F3D] [&_.material-symbols-outlined]:!text-apc-blue">
          <SearchField label='Tìm tài liệu, ví dụ "slide Git"' value={q} onSearch={(value) => update({ q: value }, true)} />
        </div>
      </div>
      <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div role="group" aria-label="Lọc theo mục" className="mb-4 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap lg:sticky lg:top-24 lg:mb-0 lg:flex-col lg:flex-nowrap lg:overflow-visible lg:pb-0">
          {chips.map(({ value, label }) => (
            <button key={label} type="button" aria-pressed={chip === value} className={`${pillClass(chip === value)} lg:justify-between lg:!rounded-xl`} onClick={() => update({ muc: value })}>
              {label}
              {data && <span className="font-code text-[13px] max-lg:hidden">{documentsFor(value).length}</span>}
            </button>
          ))}
        </div>
        <div className="min-w-0">
          <AsyncState
            loading={loading}
            error={error}
            empty={groups.length === 0}
            filtered={!!(q || chip)}
            emptyText={q ? `Không thấy tài liệu nào tên “${q}”` : chip ? 'Mục này chưa có tài liệu' : 'Chưa có tài liệu nào dành cho bạn'}
            emptyNote={q || chip ? undefined : 'Khi Ban Chủ nhiệm hoặc trưởng ban tải lên, tài liệu sẽ hiện ở đây.'}
            emptyAction={
              (q || chip) && (
                <Button variant="blue" onClick={() => setParams(new URLSearchParams())}>
                  Xem tất cả tài liệu
                </Button>
              )
            }
            onRetry={reload}
          >
            <div className="flex flex-col gap-5 xl:grid xl:grid-cols-2 xl:items-start xl:gap-8">
              {groups.map((group) => (
                <section key={group.category} className={groups.length === 1 ? 'xl:col-span-2' : ''}>
                  <h2 className="flex items-center gap-2 pb-2 font-display text-[21px] font-bold max-lg:border-b max-lg:border-[#d5dde8] lg:border-b-2 lg:border-ink">
                    <Icon name={group.icon} className="text-[22px] text-apc-blue" />
                    {group.category}
                    <span className="text-[15px] text-muted">{group.items.length}</span>
                  </h2>
                  <ShortList items={group.items} limit={4} noun="tài liệu" name={group.category} all={!!(q || chip)}>
                    {(shown) => (
                      <ul className={groups.length === 1 ? 'xl:grid xl:grid-cols-2 xl:gap-x-8' : ''}>
                        {shown.map((document) => (
                          <DocumentRow key={document.id} document={document} />
                        ))}
                      </ul>
                    )}
                  </ShortList>
                </section>
              ))}
              {data && data.total > all.length && <p className="text-muted xl:col-span-2">Đang hiện {all.length} tài liệu mới nhất.</p>}
            </div>
          </AsyncState>
        </div>
      </div>
    </main>
  )
}

/** Điện thoại: chạm đâu trên dòng cũng mở tài liệu, chỉ còn nút tải bên phải. */
function DocumentRow({ document }: { document: DocumentItem }) {
  const version = document.currentVersion
  const link = version ? null : safeHttpUrl(document.linkUrl)
  const kind = fileKind(version?.mimeType)
  const date = documentDate(document)
  return (
    <li className="flex items-center gap-3 py-2.5 max-lg:border-b max-lg:border-[#d5dde8] max-sm:relative lg:border-b-2 lg:border-soft">
      <FileTile kind={kind} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2.5 max-sm:flex-col-reverse max-sm:items-start">
          <Link to={`/portal/documents/${document.id}`} className="tap font-extrabold [overflow-wrap:anywhere] hover:text-apc-blue max-sm:static">
            {document.title}
          </Link>
          {isNew(date) && <span className="rounded-[6px] bg-apc-gold px-2 text-[13px] font-extrabold text-ink">Mới</span>}
        </p>
        <p className="text-[14.5px] text-muted">{version ? `${kind.label}, ${fileSize(version.size)}` : link ? `Liên kết tới ${new URL(link).hostname}` : 'Liên kết'}</p>
        <p className="text-[14.5px] text-muted">
          {documentAuthor(document)} đã đưa lên ngày {shortDate(date)}
        </p>
        {version && version.scanStatus !== 'CLEAN' && <p className="text-[14.5px] font-bold text-[#6b4700]">Tệp đang được quét, bạn đợi một chút nhé.</p>}
      </div>
      {link ? (
        <a className={`${SQUARE} max-sm:relative sm:mr-14`} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Mở liên kết ${document.title}`} title="Mở liên kết">
          <Icon name="open_in_new" className="text-[22px]" />
        </a>
      ) : (
        <Link className={`${SQUARE} max-sm:hidden`} to={`/portal/documents/${document.id}`} aria-label={`Mở ${document.title}`} title="Mở">
          <Icon name="open_in_new" className="text-[22px]" />
        </Link>
      )}
      {version?.scanStatus === 'CLEAN' && (
        <a className={`${SQUARE} max-sm:relative`} href={downloadUrl(document.id, version.id)} aria-label={`Tải ${document.title}`} title="Tải xuống">
          <Icon name="download" className="text-[22px]" />
        </a>
      )}
    </li>
  )
}
