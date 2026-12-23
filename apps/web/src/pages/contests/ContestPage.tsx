import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { buttonClass } from '../../components/buttonClass'
import { FanpageLink } from '../../components/FanpageLink'
import { Icon } from '../../components/Icon'
import { Shard } from '../../components/JoinBand'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { useFanpage } from '../../hooks/useFanpage'
import { guardRedirect } from '../../lib/auth'
import { deadline, splitEdition } from '../../lib/contest'
import { formatDate, formatDayMonth, vnParts } from '../../lib/format'
import { uploadedImage } from '../../lib/image'
import { Mark } from '../events/list/EventsHero'
import { type ContestState, contestState, type PublicContest, rulesUrl } from './types'

const RULES = [
  { icon: 'school', text: 'Sinh viên UMT năm nào cũng tham gia được' },
  { icon: 'person', text: 'Thi cá nhân, mỗi bạn một tài khoản UMTOJ' },
  { icon: 'gpp_bad', text: 'Tự làm bài, không dùng AI hay nhờ người làm hộ' },
  { icon: 'code', text: 'Viết bằng C, C++, Python 3 hoặc Java' },
]

const QUESTIONS = [
  { ask: 'Lần đầu thi thì sao?', answer: 'Bạn cứ mạnh dạn tham gia nhé. Trước giờ thi sẽ có người hướng dẫn bạn cách lưu bài, chạy thử và nộp bài. Mỗi bài đều chia thành nhiều phần, nên làm được phần nào bạn sẽ có điểm phần đó.' },
  { ask: 'Bạn chưa có tài khoản UMTOJ thì sao?', answer: 'Khi đăng ký bạn cứ để trống phần này, tụi mình sẽ cấp tài khoản cho bạn.' },
  { ask: 'Thi bao lâu?', answer: 'Mỗi vòng thi kéo dài ba tiếng. Lần trước tụi mình thi vào buổi chiều, từ 13:00 tới 16:00.' },
  { ask: 'Cần mang theo gì?', answer: 'Bạn mang theo thẻ sinh viên, giấy nháp và bút nhé. Ở vòng chung kết, bạn sẽ thi trên máy tính của trường.' },
]

const h2Class = 'mb-4 text-balance font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] lg:mb-6 lg:text-[44px]'
const wrapClass = 'mx-auto w-full max-w-container-max'

/** Trang cuộc thi: không có slug thì là cuộc thi gần nhất, chưa có cuộc nào vẫn giới thiệu thể lệ và giải. */
export function ContestPage() {
  const { slug } = useParams()
  const latest = useApi<{ contest: PublicContest | null }>(slug ? null : '/public/contests')
  const one = useApi<PublicContest>(slug ? `/public/contests/${slug}` : null)
  const { loading, error, reload } = slug ? one : latest
  const contest = slug ? one.data : latest.data?.contest

  return (
    <main>
      {contest === undefined ? (
        <div className={`${wrapClass} px-4 py-10 md:px-8`}>
          <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
            {null}
          </AsyncState>
        </div>
      ) : (
        <Contest contest={contest} />
      )}
    </main>
  )
}

function Contest({ contest }: { contest: PublicContest | null }) {
  const fanpage = useFanpage()
  const state = contestState(contest)
  const { name, edition } = splitEdition(contest?.title ?? 'APC Contest')
  const short = lineOf(contest, state)
  // Đã thi xong mà hệ thống không có kết quả: chỉ kể lại buổi, không vẽ các bước hay bục giải gợi ý.
  const past = state === 'past' ? contest : null
  return (
    <>
      <Seo title={contest?.title ?? 'APC Contest'} description={contest?.summary ?? 'Cuộc thi lập trình cá nhân của CLB APC. Bạn làm được tới đâu sẽ có điểm tới đó.'} path={contest ? `/contests/${contest.slug}` : '/contests'} />
      <section className="relative z-[1] bg-apc-blue px-[18px] text-paper md:px-8">
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img alt="" src="/assets/mascot/manh_xanh.webp" width={560} height={507} className="absolute -right-[46px] -top-4 w-[230px] max-w-none lg:right-[31%] lg:-top-[34px] lg:w-[480px]" />
        </div>
        <div className={`relative ${wrapClass} pb-[120px] pt-[22px] lg:min-h-[440px] lg:pb-[62px] lg:pt-[46px]`}>
          <div className="lg:max-w-[600px]">
            <Link data-back to="/events" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-paper hover:text-paper hover:underline">
              <Icon name="arrow_back" className="text-[20px]" />
              Sự kiện
            </Link>
            <Eyebrow>cuộc thi lập trình của clb</Eyebrow>
            <h1 className="mt-1.5 font-display text-[50px] font-extrabold leading-[1.03] tracking-[-0.02em] [overflow-wrap:anywhere] lg:mt-2 lg:text-[76px]">
              {name}
              {edition && (
                <>
                  <br />
                  <Mark>lần {edition}.</Mark>
                </>
              )}
            </h1>
            <p className="mt-[13px] max-w-[330px] text-[16.5px] leading-[1.45] text-[#E4EFFC] md:max-w-[520px] lg:mt-[18px] lg:text-[19px] lg:leading-normal">
              <span className="md:hidden">Bạn sẽ thi cá nhân, làm được tới đâu sẽ có điểm tới đó.</span>
              <span className="max-md:hidden">Bạn sẽ thi cá nhân, máy chấm từng phần nên bạn làm tới đâu sẽ có điểm tới đó.</span>
            </p>
            <div className="mt-[18px] flex flex-wrap items-center gap-x-[22px] gap-y-2.5 max-md:flex-col lg:mt-6">
              <MainButton contest={contest} state={state} fanpage={fanpage} className="max-md:w-full md:min-w-[240px]" />
              <Link to="/lookup" className="inline-flex min-h-11 items-center text-[17px] font-extrabold underline decoration-2 underline-offset-[5px] hover:text-apc-gold-soft">
                Xem lại đơn, vé
              </Link>
            </div>
          </div>
          <Photo className="absolute -bottom-[54px] right-0 h-[470px] w-[43%] max-w-[500px] rotate-2 max-lg:hidden" />
        </div>
      </section>

      <Photo className="relative z-[2] mx-4 -mt-[100px] h-[236px] -rotate-[1.5deg] sm:mx-auto sm:h-[320px] sm:max-w-[520px] lg:hidden" />
      <div className="px-4 md:px-8">
        <div className={wrapClass}>
          <p className="mt-5 flex items-center gap-2 font-extrabold max-lg:justify-center lg:mt-[34px] lg:max-w-[600px] lg:text-[17px]">
            <Icon name="hourglass_top" className="text-[24px] text-apc-red" />
            {short.phone ? (
              <>
                <span className="lg:hidden">{short.phone}</span>
                <span className="max-lg:hidden">{short.text}</span>
              </>
            ) : (
              short.text
            )}
          </p>
          {contest?.results && <Results results={contest.results} twoRounds={contest.qualifierStartAt !== null} />}
          {past ? <PastContest contest={past} /> : <Steps contest={contest} state={state} />}
        </div>
      </div>

      <section className="mt-10 bg-soft px-4 py-9 md:px-8 lg:mt-16 lg:py-16">
        <div className={`${wrapClass} grid items-start gap-[30px] lg:gap-11 ${past && past.prizes.length === 0 ? '' : 'lg:grid-cols-2'}`}>
          <div>
            <h2 className={h2Class}>
              Thể lệ cuộc thi <span className="text-apc-red">rất ngắn gọn</span>
            </h2>
            <ul className="grid gap-2">
              {RULES.map(({ icon, text }) => (
                <li key={icon} className="flex min-h-[58px] items-center gap-3.5 rounded-xl bg-paper px-4 py-2 font-extrabold">
                  <Icon name={icon} className="text-[26px] text-apc-blue" />
                  {text}
                </li>
              ))}
            </ul>
            {contest?.rulesFileId && (
              <a href={rulesUrl(contest.rulesFileId)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-2">
                Tải thể lệ (PDF)<span className="sr-only"> (mở tab mới)</span>
              </a>
            )}
          </div>
          {!(past && past.prizes.length === 0) && <Podium prizes={contest?.prizes ?? []} twoRounds={!contest || contest.qualifierStartAt !== null} />}
        </div>
      </section>

      <section className="px-4 pt-10 md:px-8 lg:pt-16">
        <div className={`${wrapClass} grid items-start gap-[22px] lg:gap-11 ${contest?.previous ? 'lg:grid-cols-[1.25fr_1fr]' : ''}`}>
          <div>
            <h2 className={h2Class}>
              Những điều <span className="text-apc-red">bạn hay thắc mắc</span>
            </h2>
            <div className="grid gap-2.5">
              {QUESTIONS.map(({ ask, answer }, index) => (
                <details key={ask} open={index === 0} className="group rounded-[20px] bg-soft px-4 lg:px-[22px]">
                  <summary className="flex min-h-[58px] cursor-pointer list-none items-center gap-3 rounded-[20px] font-display text-[18px] font-bold leading-[1.12] lg:min-h-[62px] lg:text-[20px] [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{ask}</span>
                    <Icon name="add" className="text-[27px] text-apc-blue group-open:hidden" />
                    <Icon name="remove" className="hidden text-[27px] text-apc-blue group-open:inline-block" />
                  </summary>
                  <p className="max-w-[720px] pb-[18px] lg:text-[17px]">{answer}</p>
                </details>
              ))}
            </div>
            <p className="mt-3">
              Bạn còn thắc mắc? <FanpageLink url={fanpage} className="inline-flex min-h-11 items-center font-extrabold text-apc-blue underline underline-offset-2" />
            </p>
          </div>
          {contest?.previous && <Previous contest={contest.previous} />}
        </div>
      </section>

      <aside aria-label="Mời bạn dự thi" className="relative z-[1] mt-[66px] bg-apc-red px-[18px] text-paper md:px-8 lg:mt-[104px]">
        <Shard className="-right-[70px] -top-10 w-[290px] lg:-right-10 lg:-top-[120px] lg:w-[480px]" />
        <div className={`relative ${wrapClass} pb-7 pt-[26px] lg:flex lg:items-center lg:gap-8 lg:pb-[46px] lg:pt-11`}>
          <img alt="" loading="lazy" src="/assets/mascot/nang_comat.webp" width={318} height={420} className="pointer-events-none absolute bottom-[86px] right-0 h-[146px] w-auto lg:bottom-0 lg:right-[88px] lg:h-[210px]" />
          <h2 className="relative font-display text-[31px] font-extrabold leading-[1.08] tracking-[-0.02em] max-lg:mb-[18px] max-lg:min-h-[100px] lg:text-[44px]">
            Lần đầu đi thi? <br className="lg:hidden" />
            <Mark className="whitespace-nowrap">Bạn càng nên thử.</Mark>
          </h2>
          <MainButton contest={contest} state={state} fanpage={fanpage} className="relative max-md:w-full" />
        </div>
      </aside>
    </>
  )
}

const Eyebrow = ({ children }: { children: ReactNode }) => (
  <p className="font-code text-[15px] font-bold text-apc-gold-pale">
    <span aria-hidden className="opacity-60">
      {'// '}
    </span>
    {children}
  </p>
)

const Photo = ({ className }: { className: string }) => (
  <div className={className}>
    <img {...uploadedImage('/assets/home/photos/contest.jpg', '(min-width: 640px) 520px, 100vw')} alt="Linh vật APC giơ cúp chạy về đích" className="h-full w-full rounded-[20px] border-[7px] border-paper object-cover object-[50%_42%]" />
  </div>
)

/** Nút chính, giống nhau ở đầu và cuối trang: đang mở thì đăng ký, có kết quả thì xem điểm, còn lại thì theo dõi fanpage. */
function MainButton({ contest, state, fanpage, className }: { contest: PublicContest | null; state: ContestState; fanpage: string | undefined; className: string }) {
  const { user } = useAuth()
  const look = buttonClass('gold', `!min-h-14 lg:!text-[18px] ${className}`)
  const arrow = <Icon name="arrow_forward" className="text-[21px]" />
  if (contest && state === 'open')
    return (
      <Link to={`/events/${contest.slug}/register`} className={look}>
        Đăng ký thi
        {arrow}
      </Link>
    )
  if (contest && state === 'results')
    return (
      <Link to={guardRedirect(user).action === 'allow' ? `/portal/events/${contest.id}` : '/lookup'} className={look}>
        Xem điểm của mình
        {arrow}
      </Link>
    )
  return (
    <FanpageLink url={fanpage} className={look}>
      Theo dõi fanpage
      {arrow}
    </FanpageLink>
  )
}

/** Dòng tình trạng dưới ảnh; `phone` là bản ngắn cho màn hẹp. */
function lineOf(contest: PublicContest | null, state: ContestState): { text: string; phone?: string } {
  if (!contest || state === 'none') return { text: 'Có ngày thi, tụi mình sẽ báo trên fanpage nhé' }
  const { month, year } = vnParts(contest.startAt)
  switch (state) {
    case 'results':
      return { text: `${contest.title} đã có kết quả`, phone: 'Đã có kết quả' }
    case 'cancelled':
      return { text: 'Cuộc thi lần này đã hủy, hẹn gặp bạn ở lần sau nhé' }
    case 'postponed':
      return { text: 'Cuộc thi đang tạm hoãn, có ngày mới tụi mình sẽ báo nhé' }
    case 'past':
      return { text: `Cuộc thi đã diễn ra ngày ${formatDate(contest.startAt)}` }
    case 'live':
      return { text: 'Vòng chung kết đang diễn ra' }
    case 'open':
      return { text: contest.registrationClosesAt ? `Đang nhận đăng ký tới ${deadline(contest.registrationClosesAt)}` : 'Đang nhận đăng ký' }
    case 'not_open':
      return { text: contest.registrationOpensAt ? `Mở đăng ký từ ngày ${formatDayMonth(contest.registrationOpensAt)}` : `Diễn ra vào tháng ${month}/${year}` }
    case 'full':
      return { text: 'Đã đủ người đăng ký, cảm ơn các bạn nhé' }
    case 'members_only':
      return { text: 'Cuộc thi lần này dành cho thành viên APC' }
    default:
      return { text: `Đã đóng đăng ký, chung kết vào ngày ${formatDayMonth(contest.startAt)}` }
  }
}

const RESULT_COLORS = ['bg-apc-gold', 'bg-apc-blue-pale', 'bg-apc-red-pale']

function Results({ results, twoRounds }: { results: NonNullable<PublicContest['results']>; twoRounds: boolean }) {
  const cards = results.flatMap(({ name, winners }, index) => winners.map((winner, order) => ({ ...winner, name, key: `${name}-${order}`, color: RESULT_COLORS[index] ?? 'bg-soft' })))
  return (
    <section aria-label="Kết quả" className="mt-3.5 lg:mt-6">
      <ul className={`grid gap-2.5 lg:gap-[22px] ${cards.length === 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
        {cards.map(({ key, name, fullName, cohort, points, color }) => (
          <li key={key} className={`rounded-[20px] px-[22px] py-[18px] ${color}`}>
            <h2 className="font-display text-[22px] font-extrabold leading-[1.05] lg:text-[26px]">Giải {name}</h2>
            {fullName && <b className="mt-1.5 block text-[19px] font-extrabold [overflow-wrap:anywhere]">{fullName}</b>}
            <p className={`text-[15px] ${fullName ? '' : 'mt-1.5'}`}>{[cohort, `${points} điểm`].filter(Boolean).join(', ')}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3">Tên mỗi bạn chỉ hiện ở đây khi bạn ấy đồng ý. Bạn nào thi {twoRounds ? 'đủ hai vòng' : 'xong'} đều có giấy xác nhận và có thể tải về ở trang xem điểm.</p>
    </section>
  )
}

export function PastContest({ contest }: { contest: PublicContest }) {
  return (
    <section aria-label="Về cuộc thi này" className="mt-[22px] max-w-[820px] rounded-[20px] bg-soft p-5 lg:mt-11 lg:p-7">
      <p className="font-display text-[22px] font-bold leading-[1.15] [overflow-wrap:anywhere]">{[formatDate(contest.startAt), contest.location].filter(Boolean).join(', ')}</p>
      <p className="mt-2 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{contest.summary || contest.description}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link to={`/events/${contest.slug}`} className={buttonClass('blue')}>
          Xem trang buổi thi
        </Link>
        {contest.recapSlug && (
          <Link to={`/news/${contest.recapSlug}`} className={buttonClass('outline')}>
            Đọc bài kể lại
          </Link>
        )}
      </div>
    </section>
  )
}

const STEP_COLORS = ['bg-apc-red text-paper', 'bg-apc-gold text-ink', 'bg-apc-blue text-paper']

function Steps({ contest, state }: { contest: PublicContest | null; state: ContestState }) {
  // Còn sắp tới và chưa hoãn thì mới ghi ngày lên từng bước.
  const dated = contest && ['open', 'not_open', 'full', 'closed', 'members_only'].includes(state) ? contest : null
  const steps = [
    { title: 'Đăng ký', text: state === 'open' ? 'Bạn điền tên và MSSV, mất khoảng một phút' : 'Khi mở, tụi mình sẽ báo trên fanpage' },
    ...(contest && !contest.qualifierStartAt ? [] : [{ title: 'Sơ loại online', text: `${dated?.qualifierStartAt ? `Ngày ${formatDayMonth(dated.qualifierStartAt)}, làm` : 'Làm'} bài trên UMTOJ, ở đâu cũng được` }]),
    { title: 'Chung kết', text: `${dated ? `Ngày ${formatDayMonth(dated.startAt)}, thi` : 'Thi'} tại trường, trao giải ngay sau đó` },
  ]
  return (
    <ol aria-label="Các bước của cuộc thi" className="mt-[22px] grid gap-2.5 lg:mt-11 lg:max-w-[1000px] lg:auto-cols-fr lg:grid-flow-col lg:gap-6">
      {steps.map(({ title, text }, index) => (
        <li key={title} className="relative flex items-center gap-3.5 rounded-[20px] bg-soft px-4 py-3.5 leading-[1.35] lg:block lg:bg-transparent lg:p-0">
          {index < steps.length - 1 && <span aria-hidden className="absolute -right-10 left-10 top-[38px] h-1.5 bg-[#D5DDE8] max-lg:hidden" />}
          <span aria-hidden className={`relative grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full font-display text-[25px] font-extrabold leading-none lg:h-[82px] lg:w-[82px] lg:text-[40px] ${STEP_COLORS[index]}`}>
            {index + 1}
          </span>
          <div>
            <h2 className="font-display text-[20px] font-bold leading-[1.12] lg:mb-1 lg:mt-3.5 lg:text-[29px] lg:font-extrabold lg:tracking-[-0.015em]">{title}</h2>
            <p className="text-[15.5px] lg:pr-5 lg:text-[17px] lg:leading-[1.45]">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

const DEFAULT_PRIZES = ['Nhất', 'Nhì', 'Ba']

export function Podium({ prizes, twoRounds }: { prizes: PublicContest['prizes']; twoRounds: boolean }) {
  // Chưa lưu giải nào thì vẽ ba giải gợi ý; đã có thì chỉ vẽ đúng số giải, không chừa bục trống.
  const names = prizes.length > 0 ? prizes.map(({ name }) => name) : DEFAULT_PRIZES
  const [first, second, third, ...rest] = names
  const more = names.length < 3 ? null : rest.length === 0 || (rest.length === 1 && rest[0] === 'Tiềm năng') ? 'Thêm giải Tiềm năng cho khóa mới' : `Thêm giải ${rest.join(', ')}`
  const columns = third ? 'grid-cols-[1fr_1.15fr_1fr]' : second ? 'grid-cols-[1fr_1.15fr]' : 'mx-auto max-w-[240px]'
  const block = 'grid place-items-center rounded-t-[18px] px-2 text-center font-display text-[30px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] lg:text-[44px]'
  return (
    <div>
      <h2 className={h2Class}>
        Giải thưởng <span className="text-apc-red">có những gì?</span>
      </h2>
      <div className={`grid items-end gap-2 ${columns}`}>
        {second && <p className={`${block} h-[98px] bg-apc-blue text-paper lg:h-[130px]`}>{second}</p>}
        <div className={second ? 'order-first col-start-2 row-start-1' : ''}>
          <img alt="" src="/assets/mascot/vat_cuocthi.webp" width={239} height={220} className="mx-auto mb-1.5 h-20 w-auto lg:h-[110px]" />
          <p className={`${block} h-[135px] bg-apc-gold text-ink lg:h-[180px]`}>{first}</p>
        </div>
        {third && <p className={`${block} h-[72px] bg-apc-red text-paper lg:h-24`}>{third}</p>}
      </div>
      <p className="rounded-b-2xl bg-ink px-4 py-3 text-center font-extrabold text-paper">
        {more && (
          <>
            {more}
            <br />
          </>
        )}
        <span className="font-semibold text-apc-blue-pale">Ai thi {twoRounds ? 'đủ hai vòng' : 'xong'} đều có giấy xác nhận</span>
      </p>
    </div>
  )
}

function Previous({ contest }: { contest: NonNullable<PublicContest['previous']> }) {
  const { month, year } = vnParts(contest.startAt)
  const { topPrize } = contest
  return (
    <article className="overflow-hidden rounded-[20px] bg-ink text-paper">
      <img loading="lazy" {...uploadedImage('/assets/home/photos/award.jpg', '(min-width: 1024px) 50vw, 100vw')} alt="Ba linh vật nâng cúp" className="h-[170px] w-full object-cover object-[50%_30%] sm:h-[250px]" />
      <div className="px-[22px] pb-[22px] pt-[18px]">
        <Eyebrow>lần trước</Eyebrow>
        <h2 className="mb-0.5 mt-1 font-display text-[32px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] lg:text-[40px]">
          <Link to={`/contests/${contest.slug}`} className="hover:text-apc-gold-soft">
            {contest.title}
          </Link>
        </h2>
        <p className="text-apc-blue-pale">
          Cuộc thi diễn ra vào tháng {month}/{year}
          {contest.contestantCount > 0 && ` với ${contest.contestantCount} bạn tham gia`}
          {contest.hasQualifier && ' qua hai vòng'}.{' '}
          {topPrize && (topPrize.fullName ? `Giải ${topPrize.name} thuộc về ${topPrize.fullName}.` : `Tên bạn đạt giải ${topPrize.name} sẽ hiện ở đây khi bạn ấy đồng ý.`)}
        </p>
      </div>
    </article>
  )
}
