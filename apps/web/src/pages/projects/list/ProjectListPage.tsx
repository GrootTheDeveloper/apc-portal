import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Eyebrow } from '../../../components/Eyebrow'
import { Icon } from '../../../components/Icon'
import { Pagination } from '../../../components/Pagination'
import { ProjectCard } from '../../../components/ProjectCard'
import { Seo } from '../../../components/Seo'
import { UmtojLink } from '../../../components/UmtojLink'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { type ProjectItem, safeHttpUrl } from '../../../lib/content'
import { uploadedImage } from '../../../lib/image'
import { projectImage, STAGES } from '../../../lib/project'
import { CONTEST_TYPE } from '../../events/types'

const PAGE_SIZE = 13
const LEAD = 'relative z-[2] mx-auto -mt-[62px] max-w-[calc(1520px-64px)] overflow-hidden rounded-[20px] bg-apc-blue text-paper md:-mt-[106px] md:grid md:min-h-[384px] md:grid-cols-[1.22fr_1fr]'

/** Dự án đứng đầu danh sách: thẻ lớn đè lên mép dưới của mảng xanh than. */
function LeadProject({ item }: { item: ProjectItem }) {
  const { label, mascot } = STAGES[item.stage]
  const productUrl = safeHttpUrl(item.projectUrl)
  const image = projectImage(item.thumbnailUrl)
  const detail = `/projects/${item.slug}`
  // Mọi cuộc thi của CLB chấm trên hệ thống này.
  const isJudge = /umtoj/i.test(item.slug)
  const contest = useApi<{ contest: { endAt: string } | null }>(isJudge ? '/public/contests' : null).data?.contest
  const upcoming = !!contest && new Date(contest.endAt) > new Date()
  return (
    <article className={LEAD}>
      <div className={`grid h-[196px] place-items-end justify-center overflow-hidden bg-apc-gold md:h-auto ${image ? 'md:place-items-center md:justify-stretch md:bg-apc-blue-pale md:px-7' : ''}`}>
        <img alt="" src={`/assets/mascot/${mascot.file}.webp`} width={mascot.width} height={mascot.height} className={`h-[176px] w-auto md:h-[320px] ${image ? 'md:hidden' : ''}`} />
        {image && (
          <img alt={`Ảnh màn hình ${item.title}`} width={1500} height={745} {...uploadedImage(image, '(min-width: 768px) 700px, 1px')} className="aspect-[1500/745] w-full rounded-xl object-cover object-top max-md:hidden" />
        )}
      </div>
      <div className="flex flex-col justify-center px-[18px] pb-[18px] pt-4 md:px-[38px] md:py-8">
        <p className="mb-2">
          <span className="inline-block rounded-[7px] bg-apc-gold px-[9px] py-0.5 text-[14px] font-extrabold text-ink">{label}</span>
        </p>
        <h2 className="font-display text-[36px] font-extrabold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[clamp(36px,4.5vw,58px)]">
          <Link to={detail} className="hover:underline">
            {item.title}
          </Link>
        </h2>
        <p className="mt-1 text-[16.5px] md:text-[19px]">{item.summary}</p>
        {item.stageNote && <p className="mt-3 md:mt-[18px]">{item.stageNote}</p>}
        <div className="mt-3.5 flex flex-wrap items-center gap-[18px] md:mt-[22px]">
          {productUrl ? (
            <a href={productUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('gold', '!min-h-14 !text-[18px] max-md:w-full')}>
              Mở {item.title}
              <Icon name="north_east" className="text-[21px]" />
              <span className="sr-only"> (mở tab mới)</span>
            </a>
          ) : isJudge ? (
            <UmtojLink className={buttonClass('gold', '!min-h-14 !text-[18px] max-md:w-full')}>Mở {item.title}</UmtojLink>
          ) : (
            <Link to={detail} className={buttonClass('gold', '!min-h-14 !text-[18px] max-md:w-full')}>
              Xem dự án này
              <Icon name="arrow_forward" className="text-[21px]" />
            </Link>
          )}
          {(productUrl || isJudge) && (
            <Link to={upcoming ? `/events?type=${encodeURIComponent(CONTEST_TYPE)}` : detail} className="inline-flex min-h-11 items-center text-[17px] font-extrabold underline decoration-2 underline-offset-[5px] hover:text-apc-gold-soft max-md:mx-auto">
              {upcoming ? 'Xem cuộc thi sắp tới' : 'Xem dự án này'}
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}

/** Trang dự án: một dự án lớn rồi lưới các dự án còn lại, theo thứ tự quản trị xếp. */
export function ProjectListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const { data, loading, refreshing, error, reload } = useApi<Page<ProjectItem>>(`/public/projects?page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })
  const items = data?.items ?? []
  const lead = data?.page === 1 ? items[0] : undefined
  const others = lead ? items.slice(1) : items

  // Đang tải thì giữ sẵn chỗ cho thẻ lớn để trang không nhảy.
  const overlap = !!lead || (loading && page === 1)
  return (
    <main>
      <Seo title="Dự án" description="Các dự án và sản phẩm do thành viên APC làm." path="/projects" />
      <section className={`relative bg-ink px-4 pt-[22px] text-paper md:px-8 md:pt-[46px] ${overlap ? 'pb-[88px] md:pb-[150px]' : 'pb-9 md:pb-14'}`}>
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img alt="" src="/assets/mascot/manh_dam.webp" width={484} height={600} className="pointer-events-none absolute -right-11 -top-4 w-[230px] max-w-none md:-right-[60px] md:-top-[34px] md:w-[480px]" />
        </div>
        <div className="relative mx-auto max-w-container-max">
          <img alt="" src="/assets/mascot/nang_laptop.webp" width={206} height={320} className={`pointer-events-none absolute right-0 h-[140px] w-auto md:h-[250px] lg:right-[158px] lg:h-[312px] ${overlap ? '-bottom-[25px] md:-bottom-[43px]' : '-bottom-9 md:-bottom-14'}`} />
          <div className="relative max-w-[720px]">
            <Eyebrow className="!text-[15px] text-apc-gold-soft">dự án</Eyebrow>
            <h1 className="mt-1.5 font-display text-[clamp(32px,9.6vw,43px)] font-extrabold leading-[1.03] tracking-[-0.025em] md:mt-2 md:text-[clamp(52px,6vw,76px)] md:leading-[1.02]">
              Tụi mình
              <br />
              <span className="mt-[0.09em] inline-block whitespace-nowrap rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em]">làm những dự án gì?</span>
            </h1>
            <p className="mt-[13px] max-w-[230px] text-[16.5px] leading-normal text-[#D3DEEC] md:mt-[18px] md:max-w-[520px] md:text-[19px]">
              <span className="md:hidden">Những dự án thành viên APC đã và đang làm.</span>
              <span className="max-md:hidden">Đây là những dự án thành viên APC đã và đang làm.</span>
            </p>
          </div>
        </div>
      </section>

      <div className="px-4 md:px-8">
        {lead ? <LeadProject item={lead} /> : overlap && <div aria-hidden className={`${LEAD} h-[420px]`} />}
        <div className="mx-auto max-w-container-max pt-11 md:pt-10">
          <AsyncState
            loading={loading}
            skeleton="cards"
            error={error}
            refreshing={refreshing}
            empty={items.length === 0}
            emptyText="Chưa có dự án nào"
            emptyNote="Khi có dự án mới, tụi mình sẽ giới thiệu ở đây."
            onRetry={reload}
          >
            <h2 className="sr-only">Danh sách dự án</h2>
            <section aria-label="Các dự án" className="grid gap-x-[22px] gap-y-[26px] md:grid-cols-2 lg:grid-cols-3">
              {others.map((item, index) => (
                <div key={item.id} data-rv className="min-w-0" style={{ '--d': `${(index % 3) * 80}ms` } as CSSProperties}>
                  <ProjectCard item={item} />
                </div>
              ))}
            </section>
            {data && data.total > PAGE_SIZE && (
              <div className="mt-12">
                <Pagination currentPage={page} totalPages={Math.ceil(data.total / PAGE_SIZE)} onPageChange={(next) => setSearchParams(next > 1 ? { page: String(next) } : {})} />
              </div>
            )}
          </AsyncState>
        </div>
      </div>
    </main>
  )
}
