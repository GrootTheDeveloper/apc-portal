import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { MascotState } from '../../../components/MascotState'
import { DOWNLOAD } from '../../../hooks/usePrint'
import { api, ApiError } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { formatDate, formatDayMonth } from '../../../lib/format'
import { certificateGroups, type JourneyItem, type JourneyPaper, type JourneyPraise } from './journey'

const quiet = 'shrink-0 !rounded-[10px] !px-3.5 !text-[15.5px] !shadow-[inset_0_0_0_1.5px_#8093AD]'

const DownloadLabel = () => (
  <>
    <Icon name="download" className="text-[20px]" />
    Tải về
  </>
)

/** Mọi giấy của mình: hai giấy hay dùng đứng đầu, rồi giấy khen và giấy từng buổi theo năm học. */
export function CertificatesTab({ items, praises, alumni }: { items: readonly JourneyItem[]; praises: readonly JourneyPraise[]; alumni: boolean }) {
  const { total, groups } = certificateGroups(items, praises)
  const [year, setYear] = useState<number | null>(null)
  const years = groups.filter((group) => group.papers.length > 0).map((group) => group.year)
  const shown = groups.filter((group) => year === null || group.year === year)
  return (
    <div className="max-w-[980px]">
      <CommonPapers />
      {total > 0 && (
        <div role="group" aria-label="Năm học" className="mt-3.5 flex flex-wrap gap-[7px]">
          {[null, ...years].map((option) => (
            <button key={option} type="button" aria-pressed={year === option} onClick={() => setYear(option)} className={`${pillClass(year === option)} !min-h-11 !rounded-full !px-[15px] !text-[15.5px]`}>
              {option === null ? `Tất cả ${total}` : yearLabel(option)}
            </button>
          ))}
        </div>
      )}
      {total === 0 && (
        <div className="mt-3.5">
          <MascotState
            kind="empty"
            title="Bạn chưa có giấy nào"
            text="Sau mỗi buổi bạn có mặt, giấy xác nhận sẽ tự hiện ở đây."
            action={
              !alumni && (
                <Link to="/portal/events" className={buttonClass('primary')}>
                  Xem buổi sắp tới
                </Link>
              )
            }
          />
        </div>
      )}
      {shown.map((group, index) => (
        <YearGroup key={group.year} {...group} preview={index === 0 ? 3 : 2} />
      ))}
    </div>
  )
}

function CommonPapers() {
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')

  async function issueTenure() {
    if (pending) return
    setPending(true)
    setProblem('')
    try {
      const { id } = await api<{ id: string }>('/portal/certificates', { body: { kind: 'TENURE' } })
      void navigate(`/portal/certificates/${id}`, { state: DOWNLOAD })
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa mở được giấy này. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  const card = 'flex items-center gap-3 rounded-[14px] bg-soft py-2.5 pl-3.5 pr-3'
  return (
    <>
      <div className="grid gap-2.5 md:grid-cols-2">
        <section className={card}>
          <Icon name="badge" className="text-[28px] text-apc-blue" />
          <div className="min-w-0 flex-1 text-[15px] leading-snug text-muted">
            <h2 className="text-[16px] font-extrabold text-ink">Bản tóm tắt hoạt động</h2>
            Tệp PDF một trang, phù hợp để bạn dùng khi xin việc
          </div>
          <Link to="/portal/journey/summary" state={DOWNLOAD} aria-label="Tải bản tóm tắt hoạt động" className={buttonClass('outline', quiet)}>
            <DownloadLabel />
          </Link>
        </section>
        <section className={card}>
          <Icon name="workspace_premium" className="text-[28px] text-apc-blue" />
          <div className="min-w-0 flex-1 text-[15px] leading-snug text-muted">
            <h2 className="text-[16px] font-extrabold text-ink">Giấy xác nhận thời gian và vai trò</h2>
            Dùng khi nộp cho khoa
          </div>
          <Button type="button" variant="outline" disabled={pending} aria-label="Tải giấy xác nhận thời gian và vai trò" onClick={() => void issueTenure()} className={quiet}>
            <DownloadLabel />
          </Button>
        </section>
      </div>
      {problem && (
        <p role="alert" className="mt-2.5 rounded-[14px] bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
          {problem}
        </p>
      )}
    </>
  )
}

type GroupProps = { year: number; papers: JourneyPaper[]; waiting: JourneyItem | null; /** số dòng hiện sẵn trên điện thoại */ preview: number }

function YearGroup({ year, papers, waiting, preview }: GroupProps) {
  const [all, setAll] = useState(false)
  const hidden = all ? 0 : Math.max(0, papers.length - preview)
  if (papers.length === 0 && !waiting) return null
  return (
    <section className={`mt-4 ${papers.length === 0 ? 'max-sm:hidden' : ''}`}>
      <div className="mb-2 flex items-center gap-3 max-sm:mb-0">
        <h2 className="font-display text-[27px] font-extrabold leading-tight max-sm:text-[21px] max-sm:font-bold">{yearLabel(year)}</h2>
        <span className="font-bold text-muted max-sm:hidden">{papers.length} giấy</span>
        <span aria-hidden className="h-0.5 flex-1 bg-ink max-sm:hidden" />
      </div>
      <ul className="grid sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
        {papers.map((paper, index) => (
          <PaperCard key={paper.id} paper={paper} className={!all && index >= preview ? 'max-sm:hidden' : ''} />
        ))}
        {waiting && (
          <li className="grid min-h-[170px] content-center justify-items-center rounded-2xl border-2 border-dashed border-[#9FB0C6] px-4 py-3 text-center max-sm:hidden">
            <Icon name="hourglass_empty" className="text-[30px] text-apc-blue" />
            <b className="mt-1 font-extrabold [overflow-wrap:anywhere]">
              {waiting.title} {formatDayMonth(waiting.startAt)}
            </b>
            <p className="text-muted">Sau khi bạn tham gia buổi này, giấy sẽ hiện ở đây</p>
          </li>
        )}
      </ul>
      {hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="mt-1 min-h-11 w-full font-extrabold text-apc-blue sm:hidden">
          Xem thêm {hidden} giấy
        </button>
      )}
    </section>
  )
}

/** Máy tính là một thẻ có sọc ba màu; điện thoại là một dòng. */
function PaperCard({ paper, className }: { paper: JourneyPaper; className: string }) {
  return (
    <li className={`max-sm:flex max-sm:items-center max-sm:gap-3 max-sm:border-b max-sm:border-[#D5DDE8] max-sm:py-2 sm:flex sm:min-h-[170px] sm:flex-col sm:overflow-hidden sm:rounded-2xl sm:border sm:border-[#D5DDE8] ${className}`}>
      <span aria-hidden className="grid h-2 grid-cols-3 max-sm:hidden">
        <span className="bg-apc-red" />
        <span className="bg-apc-gold" />
        <span className="bg-apc-blue" />
      </span>
      <span aria-hidden className="flex items-start justify-between sm:px-[15px] sm:pt-3.5">
        <span className="mark-stack block w-6 max-sm:hidden">
          {['red', 'gold', 'blue'].map((color) => (
            <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
          ))}
        </span>
        <Icon name="workspace_premium" className="text-[30px] text-apc-gold" />
      </span>
      <div className="min-w-0 flex-1 leading-snug sm:px-[15px] sm:pt-1.5">
        <h3 className="font-extrabold [overflow-wrap:anywhere] sm:font-display sm:text-[19px] sm:font-bold">{paper.title}</h3>
        <p className="text-[15px] text-muted sm:hidden">{formatDate(paper.date)}</p>
      </div>
      <div className="flex items-center justify-between gap-3 sm:px-[15px] sm:pb-3">
        <span className="text-[15px] text-muted max-sm:hidden">{formatDate(paper.date)}</span>
        <Link to={`/portal/certificates/${paper.id}`} state={DOWNLOAD} aria-label={`Tải giấy ${paper.title}`} className={buttonClass('outline', quiet)}>
          <DownloadLabel />
        </Link>
      </div>
    </li>
  )
}
