import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { formatDate, formatTime } from '../../../lib/format'
import { SITE_PATHS } from '../../../lib/siteText'
import { type Published, PublishDialog, PublishedDialog } from './PublishFlow'
import { BrowserDots, SiteFrame } from './SiteFrame'
import { type PageState, WEBSITE, type WebsiteOverview } from './types'

/** Mỗi lần xem thêm mấy bản trước */
const VERSIONS_SHOWN = 6

const shortDay = (value: string) => formatDate(value).slice(0, 5)
const linkClass = 'inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-4 hover:text-apc-red'

/** Website (PAGE-MGT-WEB-01): bản đang chạy, những chỗ chưa đưa lên, các trang khác và các bản trước. */
export function AdminWebsitePage() {
  const site = useApi<WebsiteOverview>(WEBSITE)
  return (
    <main>
      <h1 className="sr-only">Website</h1>
      <AsyncState loading={site.loading} skeleton="record" error={site.error} empty={false} refreshing={site.refreshing} onRetry={site.reload}>
        {site.data && <Overview data={site.data} reload={site.reload} />}
      </AsyncState>
    </main>
  )
}

function Overview({ data, reload }: { data: WebsiteOverview; reload: () => void }) {
  const navigate = useNavigate()
  const restored = (useLocation().state as { restored?: { title: string; path: string } } | null)?.restored
  const [asking, setAsking] = useState(false)
  const [published, setPublished] = useState<Published | null>(null)
  // Đổi số này để hai khung thu nhỏ mở lại bản vừa đưa lên.
  const [shot, setShot] = useState(0)
  const waiting = data.pages.filter((page) => page.changes.length > 0)
  const total = waiting.reduce((sum, page) => sum + page.changes.length, 0)
  const pageOf = (key: PageState['key']) => data.pages.find((page) => page.key === key)

  return (
    <>
      <section className="grid overflow-hidden rounded-2xl border border-[var(--line)] lg:grid-cols-[minmax(0,1fr)_337px]">
        <div className="relative flex items-end overflow-hidden bg-[#E3EAF4] px-[3%] pt-5 lg:min-h-[440px] lg:pt-[34px]">
          <div className="w-[calc(100%-20px)] overflow-hidden rounded-t-xl lg:w-[80%]">
            <BrowserDots />
            <SiteFrame key={`may-tinh-${shot}`} still screen={1280} src="/" title="Trang chủ trên máy tính" loading="lazy" className="h-[210px] sm:h-[340px] lg:h-[375px]" />
          </div>
          <div className="absolute -bottom-2 right-[3.5%] w-[21.5%] max-w-[172px] overflow-hidden rounded-t-[22px] border-[6px] border-b-0 border-ink bg-ink">
            <SiteFrame key={`dien-thoai-${shot}`} still screen={390} src="/" title="Trang chủ trên điện thoại" loading="lazy" className="h-[160px] rounded-t-[14px] sm:h-[280px] lg:h-[332px]" />
          </div>
        </div>
        <div className="relative flex flex-col justify-center gap-2.5 p-4 lg:px-[26px]">
          <img alt="" src="/assets/mascot/nang_chi.webp" width={620} height={640} className="pointer-events-none absolute right-4 top-3 h-[104px] w-auto lg:static lg:-mb-[122px] lg:h-[126px] lg:w-auto lg:self-end" />
          <span className="admin-badge admin-badge-blue self-start">Đang chạy</span>
          <h2 className="mb-1 max-w-[180px] font-display text-[31px] font-extrabold leading-[1.08]">Trang chủ APC</h2>
          {total > 0 ? (
            <button type="button" onClick={() => setAsking(true)} className="flex min-h-[46px] items-center gap-2 rounded-[10px] bg-apc-gold-pale px-3.5 text-left font-extrabold text-[#6B4700] hover:bg-[#FBDFA9]">
              <span className="flex-1">{total} thay đổi chưa lên web</span>
              <span className="underline underline-offset-2">Xem</span>
              <Icon name="chevron_right" className="text-[20px]" />
            </button>
          ) : (
            <p className="flex min-h-[46px] items-center gap-2 rounded-[10px] bg-soft px-3.5 text-muted">
              <Icon name="check_circle" className="text-[22px] text-apc-blue" />
              Web đang chạy bản mới nhất
            </p>
          )}
          <Button type="button" className="!min-h-[52px] w-full !text-[17px]" disabled={total === 0} onClick={() => setAsking(true)}>
            <Icon name="publish" />
            Đưa lên web
          </Button>
          <Link to={`${WEBSITE}/edit/home`} className={buttonClass('outline', '!min-h-[48px] w-full')}>
            <Icon name="edit" className="text-[20px]" />
            Sửa trang chủ
          </Link>
          <p className="flex flex-wrap justify-between gap-x-4">
            <a href="/?preview=draft" target="_blank" rel="noreferrer" className={linkClass}>
              Xem như khách<span className="sr-only"> (mở tab mới)</span>
            </a>
            <a href="/" target="_blank" rel="noreferrer" className={linkClass}>
              Mở web đang chạy<span className="sr-only"> (mở tab mới)</span>
            </a>
          </p>
        </div>
      </section>

      <h2 className="mb-2.5 mt-4 font-display text-[21px] font-bold leading-tight">Các trang khác</h2>
      <ul className="grid gap-3 lg:grid-cols-3">
        <PageCard icon="info" title="Giới thiệu" page={pageOf('about')} to={`${WEBSITE}/edit/about`} />
        <PageCard icon="person_add" title="Gia nhập APC" page={pageOf('join')} to={`${WEBSITE}/edit/join`} />
        <PageCard icon="shield" title="Quyền riêng tư" page={pageOf('settings')} to={`${WEBSITE}/settings`} note="Người phụ trách nằm ở Thiết lập" />
      </ul>

      <Versions versions={data.versions} />

      <PublishDialog
        open={asking}
        pages={waiting}
        onClose={() => setAsking(false)}
        onDone={(done) => {
          setPublished(done)
          setShot((count) => count + 1)
          reload()
        }}
        onReload={reload}
      />
      {published && <PublishedDialog published={published} onClose={() => setPublished(null)} />}
      {restored && <PublishedDialog title="Đã dùng lại bản cũ" published={{ text: `${restored.title} đã quay về bản bạn chọn.`, path: restored.path }} onClose={() => void navigate(WEBSITE, { replace: true })} />}
    </>
  )
}

function PageCard({ icon, title, page, to, note }: { icon: string; title: string; page: PageState | undefined; to: string; note?: string }) {
  const changes = page?.changes.length ?? 0
  return (
    <li className="flex items-center gap-3.5 rounded-2xl border border-[var(--line)] py-2 pl-3.5 pr-2.5">
      <Icon name={icon} className="text-[26px] text-apc-blue" />
      <div className="min-w-0 flex-1 leading-snug">
        <b>{title}</b>
        {note ? (
          <p className="text-[14.5px] text-muted">{note}</p>
        ) : changes > 0 ? (
          <p className="text-[14.5px] font-extrabold text-[#6B4700]">{changes} thay đổi chưa lên web</p>
        ) : (
          <p className="text-[14.5px] text-muted">{page?.updatedAt ? `Sửa lần cuối ${shortDay(page.updatedAt)}` : 'Chưa sửa lần nào'}</p>
        )}
      </div>
      <Link to={to} aria-label={`Sửa trang ${title}`} className={buttonClass('outline')}>
        <Icon name="edit" className="text-[20px]" />
        Sửa
      </Link>
    </li>
  )
}

function Versions({ versions }: { versions: WebsiteOverview['versions'] }) {
  const [shown, setShown] = useState(VERSIONS_SHOWN)
  const { hash } = useLocation()
  const section = useRef<HTMLElement>(null)
  // Tới từ nút Các bản trước của trang sửa: danh sách tải xong mới có chỗ để cuộn tới.
  useEffect(() => {
    if (hash === '#versions') section.current?.scrollIntoView()
  }, [hash])
  return (
    <section ref={section} className="mt-[18px] scroll-mt-24 rounded-2xl border border-[var(--line)] px-[18px] pb-2 pt-3.5">
      <div className={`flex flex-wrap items-baseline gap-x-3 pb-2.5 ${versions.length > 0 ? 'border-b border-[var(--line)]' : ''}`}>
        <h2 className="font-display text-[21px] font-bold leading-tight">Các bản trước</h2>
        <p className="text-[14.5px] text-muted">{versions.length > 0 ? 'Bạn bấm Xem để mở bản đó, kiểm tra thấy đúng rồi hãy dùng lại.' : 'Chưa có bản nào. Từ lần đầu đưa lên web, tụi mình giữ lại từng bản ở đây.'}</p>
      </div>
      <ul>
        {versions.slice(0, shown).map((version) => (
          <li key={version.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 last:border-0">
            <PersonAvatar name={version.publishedBy?.fullName ?? 'APC'} src={version.publishedBy?.avatarUrl ?? null} size={36} />
            <div className="min-w-0 flex-1 leading-snug">
              <b className="[overflow-wrap:anywhere]">
                {version.pageTitle}: {version.note}
              </b>
              <p className="text-[14.5px] text-muted">
                {version.publishedBy ? `${version.publishedBy.fullName}, ` : ''}
                {shortDay(version.publishedAt)} lúc {formatTime(version.publishedAt)}
              </p>
            </div>
            {version.running ? (
              <span className="admin-badge admin-badge-blue">Đang chạy</span>
            ) : (
              <Link to={`${SITE_PATHS[version.page]}?preview=${version.id}`} aria-label={`Xem bản ${version.pageTitle}: ${version.note}`} className={buttonClass('outline')}>
                <Icon name="visibility" className="text-[20px]" />
                Xem
              </Link>
            )}
          </li>
        ))}
      </ul>
      {versions.length > shown && (
        <Button type="button" variant="text" className="my-1.5" onClick={() => setShown((count) => count + VERSIONS_SHOWN)}>
          Xem thêm bản trước
        </Button>
      )}
    </section>
  )
}
