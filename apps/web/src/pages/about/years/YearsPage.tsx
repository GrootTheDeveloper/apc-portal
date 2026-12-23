import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { FacePhoto } from '../../../components/FacePhoto'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { eventIcon } from '../../../lib/eventVisual'
import { highlightType, type PublicYear, splitFact, splitHeadline, yearFacts } from './yearText'

// Năm đang chạy và năm liền trước mở sẵn, các năm cũ hơn là một dải.
const OPEN_BY_DEFAULT = 2

const LOOKS = [
  { tag: 'bg-apc-gold text-ink', card: 'bg-apc-blue', cardTag: 'bg-apc-gold text-ink', story: 'bg-apc-blue-pale', header: { file: 'nang_tenlua', width: 557, height: 640 }, image: { file: 'nang_laptop', width: 206, height: 320 } },
  { tag: 'bg-apc-red text-paper', card: 'bg-apc-red', cardTag: 'bg-paper text-apc-red-deep', story: 'bg-apc-gold-pale', header: { file: 'song_code', width: 371, height: 380 }, image: { file: 'song_code', width: 371, height: 380 } },
  { tag: 'bg-apc-blue-pale text-[#0B4A94]', card: 'bg-ink', cardTag: 'bg-apc-gold text-ink', story: 'bg-apc-blue-pale', header: { file: 'lua_chao', width: 398, height: 440 }, image: { file: 'lua_chao', width: 398, height: 440 } },
]
const lookOf = (index: number) => LOOKS[Math.min(index, LOOKS.length - 1)]!

const TAG = 'inline-block whitespace-nowrap rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold'

function YearNumber({ year, className }: { year: number; className: string }) {
  return (
    <>
      {year}
      <span className={`text-[0.56em] tracking-normal ${className}`}>-{year + 1}</span>
    </>
  )
}

function Facts({ facts }: { facts: string[] }) {
  if (facts.length === 0) return null
  return (
    <p className="text-[17px] font-bold leading-[1.3]">
      {facts.map((fact, index) => {
        const [value, label] = splitFact(fact)
        return (
          <span key={fact}>
            {index > 0 && ', '}
            {value && <b className="font-display text-[25px] font-extrabold leading-[1.05] text-apc-blue">{value}</b>} {label}
          </span>
        )
      })}
    </p>
  )
}

/** Một năm đang mở: ai điều hành, vài con số, câu chuyện của năm và các điểm nhấn. */
function OpenYear({ item, index, focus }: { item: PublicYear; index: number; focus: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null)
  // Nút vừa bấm đã biến mất, nên đưa tiêu điểm vào năm vừa mở.
  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true })
  }, [focus])
  const look = lookOf(index)
  const [lead, rest] = splitHeadline(item.headline ?? '')
  const cards = item.highlights.filter((highlight) => highlight.text)
  const flipped = index % 2 === 1
  const box = flipped ? 'bg-paper' : 'bg-soft'

  return (
    <section className={`px-4 py-[26px] md:px-8 lg:py-[58px] ${flipped ? 'bg-soft' : 'bg-paper'} ${index === 0 ? 'lg:pt-[72px]' : ''}`}>
      <div className={`mx-auto flex w-full max-w-container-max flex-col gap-[18px] lg:items-start lg:gap-11 ${flipped ? 'lg:flex-row-reverse' : 'lg:flex-row'}`}>
        <div className="flex flex-col lg:w-[352px] lg:shrink-0">
          <div className={`relative min-h-28 rounded-[20px] py-4 pl-[18px] pr-32 text-paper lg:static lg:min-h-0 lg:bg-transparent lg:p-0 lg:text-ink ${look.card}`}>
            <h2 ref={heading} tabIndex={-1} className="whitespace-nowrap font-display text-[44px] font-extrabold leading-[0.95] tracking-[-0.02em] outline-none lg:text-[72px]">
              <YearNumber year={item.year} className="lg:text-apc-red" />
            </h2>
            {item.tag && (
              <p className="mt-2">
                <span className={`${TAG} lg:hidden ${look.cardTag}`}>{item.tag}</span>
                <span className={`${TAG} max-lg:hidden ${look.tag}`}>{item.tag}</span>
              </p>
            )}
            <img alt="" loading="lazy" src={`/assets/mascot/${look.header.file}.webp`} width={look.header.width} height={look.header.height} className="absolute bottom-0 right-2.5 h-[124px] w-auto max-w-[124px] object-contain object-bottom lg:hidden" />
          </div>
          <div className="mt-4 lg:order-last lg:mt-5">
            <Facts facts={yearFacts(item)} />
          </div>
          {item.board.length > 0 && (
            <ul className="mt-3.5 grid grid-cols-3 gap-2.5 lg:mt-[18px] lg:grid-cols-1 lg:gap-3">
              {item.board.map(({ title, fullName, avatarUrl }, order) => (
                <li key={`${title}-${order}`} className="text-center leading-tight lg:flex lg:items-center lg:gap-3 lg:text-left">
                  <span className="mx-auto mb-1.5 block h-[60px] w-[60px] shrink-0 overflow-hidden rounded-full bg-apc-gold-pale lg:m-0 lg:h-12 lg:w-12">
                    <FacePhoto src={avatarUrl} sizes="60px" seed={order} />
                  </span>
                  <span className="min-w-0">
                    {fullName && <b className="block text-[15px] lg:text-[17px]">{fullName}</b>}
                    <span className={fullName ? 'mt-0.5 block text-[13.5px] text-muted lg:mt-0 lg:text-[15px]' : 'block text-[15px] font-bold'}>
                      {/* Ba cột ở điện thoại chỉ đủ chỗ cho "Phó thường trực". */}
                      <span className="lg:hidden">{title.replace('Phó Chủ nhiệm', 'Phó')}</span>
                      <span className="max-lg:hidden">{title}</span>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid min-w-0 flex-1 gap-3.5 lg:gap-[18px]">
          {lead && (
            <div className={`flex items-center gap-3 rounded-[20px] px-4 py-3.5 lg:gap-[26px] lg:py-4 lg:pl-[22px] lg:pr-7 ${look.story}`}>
              <img alt="" loading="lazy" src={`/assets/mascot/${look.image.file}.webp`} width={look.image.width} height={look.image.height} className="h-24 w-auto max-w-[104px] shrink-0 object-contain lg:h-[150px] lg:max-w-[190px]" />
              <p className="min-w-0 text-[15.5px] leading-[1.45] lg:text-[18px]">
                <b className="mb-1 block font-display text-[19px] font-bold leading-[1.2] lg:text-[26px]">{lead}</b>
                {rest}{' '}
                {item.running && (
                  <Link to="/projects" className="font-extrabold text-apc-blue underline underline-offset-2 hover:text-apc-blue-deep">
                    Xem dự án
                  </Link>
                )}
              </p>
            </div>
          )}
          {cards.length > 0 && (
            <ul className={`grid grid-cols-2 gap-2.5 lg:gap-3.5 ${cards.length === 3 ? 'lg:grid-cols-3' : ''}`}>
              {cards.map(({ title, text }) => (
                <li key={title} className={`rounded-[20px] px-[13px] pb-3.5 pt-3 leading-[1.35] lg:flex lg:items-center lg:gap-4 lg:p-3 lg:pr-4 ${box}`}>
                  <span className="mb-[9px] grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-apc-blue-pale lg:m-0 lg:h-20 lg:w-20">
                    <img alt="" loading="lazy" src={eventIcon(highlightType(title)).src} width={eventIcon(highlightType(title)).width} height={220} className="h-[50px] w-auto max-w-[54px] object-contain lg:h-[60px] lg:max-w-[66px]" />
                  </span>
                  <span className="min-w-0">
                    <b className="block font-display text-[17px] font-bold leading-[1.15] lg:text-[20px]">{title}</b>
                    <span className="mt-0.5 block text-[14.5px] lg:mt-0 lg:text-[15px]">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

/** Năm cũ thu gọn thành một dải, bấm thì mở ra tại chỗ. */
function ClosedYear({ item, onOpen }: { item: PublicYear; onOpen: () => void }) {
  return (
    <section className="border-t border-[#D5DDE8] bg-soft px-4 py-5 md:px-8 lg:py-[22px]">
      <div className="mx-auto grid w-full max-w-container-max gap-2.5 lg:grid-cols-[260px_1fr_330px_190px] lg:items-center lg:gap-7">
        <div className="flex items-center justify-between gap-3 lg:block">
          <h2 className="whitespace-nowrap font-display text-[36px] font-extrabold leading-[0.95] tracking-[-0.02em] lg:text-[48px]">
            <YearNumber year={item.year} className="text-apc-red" />
          </h2>
          {item.tag && (
            <p className="lg:mt-1.5">
              <span className={`${TAG} bg-apc-blue-pale text-[#0B4A94]`}>{item.tag}</span>
            </p>
          )}
        </div>
        <p className="font-display text-[19px] font-bold leading-[1.3] lg:text-[21px]">{splitHeadline(item.headline ?? '')[0]}</p>
        <Facts facts={yearFacts(item)} />
        <button type="button" onClick={onOpen} aria-label={`Xem năm ${item.year}-${item.year + 1}`} className={buttonClass('outline', '!px-[18px] !text-[16px] max-lg:w-full')}>
          <Icon name="expand_more" />
          Xem năm này
        </button>
      </div>
    </section>
  )
}

/** APC qua các năm, dữ liệu từ GET /public/years. */
export function YearsPage() {
  const years = useApi<{ items: PublicYear[] }>('/public/years')
  const [opened, setOpened] = useState<number[]>([])
  const items = years.data?.items ?? []
  const isOpen = (item: PublicYear, index: number) => index < OPEN_BY_DEFAULT || opened.includes(item.year)
  const last = items.length - 1
  // Năm cuối nền xám thì kéo nền tới sát dải mời, không hở một khoảng trắng.
  const softEnd = last >= 0 && (last % 2 === 1 || !isOpen(items[last]!, last))

  return (
    <main className={softEnd ? '-mb-14' : ''}>
      <Seo title="APC qua các năm" description="Hành trình từ GDSC-UMT đến APC: mỗi năm ai điều hành, có những gì đáng nhớ." path="/about/years" imageUrl="/assets/home/00-apc-logo.png" />
      <section className="relative overflow-hidden bg-ink px-4 pb-6 pt-2 text-paper md:px-8 lg:pb-[70px]">
        <img alt="" src="/assets/mascot/manh_dam.webp" width={484} height={600} className="pointer-events-none absolute -right-10 -top-6 w-[230px] max-w-none lg:-right-[60px] lg:top-2 lg:w-[480px]" />
        <div className="relative mx-auto w-full max-w-container-max">
          <Link to="/about" className="inline-flex min-h-11 items-center gap-1.5 font-extrabold hover:text-apc-gold-soft">
            <Icon name="arrow_back" />
            Giới thiệu
          </Link>
          <div className="max-w-[680px] max-lg:min-h-[190px] lg:pt-[46px]">
            <p className="font-code text-[15px] font-bold text-apc-gold-soft">
              <span aria-hidden className="opacity-60">
                {'// '}
              </span>
              giới thiệu, qua các năm
            </p>
            <h1 className="mt-1.5 font-display text-[clamp(43px,6vw,76px)] font-extrabold leading-[1.02] tracking-[-0.025em] lg:mt-2">
              APC qua
              <br />
              <span className="mt-[0.09em] inline-block whitespace-nowrap rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em]">các năm.</span>
            </h1>
            <p className="mt-3 max-w-[520px] text-[16.5px] leading-normal text-[#D3DEEC] max-lg:max-w-[52%] lg:mt-[18px] lg:text-[19px]">
              <span className="lg:hidden">Từ GDSC-UMT tới APC.</span>
              <span className="max-lg:hidden">Hành trình từ GDSC-UMT đến APC, bạn có thể mở từng năm ra để xem lại.</span>
            </p>
          </div>
        </div>
        <img
          alt=""
          src="/assets/mascot/nhom_bangiao.webp"
          width={958}
          height={640}
          fetchPriority="high"
          className="pointer-events-none absolute bottom-0 right-1 h-[120px] w-auto lg:right-[max(70px,calc((100vw-1520px)/2+70px))] lg:h-[300px]"
        />
      </section>
      <AsyncState
        loading={years.loading}
        error={years.error}
        empty={items.length === 0}
        emptyText="Tụi mình đang gom lại chuyện các năm"
        emptyNote="Bạn ghé lại sau nhé, trong lúc đó mời bạn xem các buổi đã qua."
        emptyAction={<Link to="/events?tab=past" className={buttonClass('outline')}>Xem sự kiện đã qua</Link>}
        onRetry={years.reload}
      >
        {items.map((item, index) =>
          isOpen(item, index) ? (
            <OpenYear key={item.year} item={item} index={index} focus={opened.at(-1) === item.year} />
          ) : (
            <ClosedYear key={item.year} item={item} onOpen={() => setOpened((list) => [...list, item.year])} />
          ),
        )}
        {softEnd && <div aria-hidden className="h-14 bg-soft lg:h-20" />}
      </AsyncState>
    </main>
  )
}
