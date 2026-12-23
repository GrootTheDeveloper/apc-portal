import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { DepartmentCards } from '../../../components/DepartmentCards'
import { Eyebrow } from '../../../components/Eyebrow'
import { FanpageButton } from '../../../components/FanpageButton'
import { Icon } from '../../../components/Icon'
import { Shard } from '../../../components/JoinBand'
import { SiteSection } from '../../../components/SiteSection'
import { useApi } from '../../../hooks/useApi'
import { useSiteText } from '../../../hooks/useSite'
import { applyPath, shortDate, timeLeft } from '../../../layouts/siteData'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { formatTime } from '../../../lib/format'
import { faqOf, fill, RESULTS_BY } from '../../../lib/siteText'
import { capitalize, formatDay } from '../../../lib/when'
import type { AboutData, Department } from '../../about/types'
import { roundPhase } from '../roundPhase'
import type { RecruitmentRound } from '../types'

const REASONS = [
  { image: 'vat_workshop', width: 228 },
  { image: 'vat_techtalk', width: 127 },
  { image: 'vat_giaoluu', width: 251 },
]

const headingClass = 'text-balance font-display text-[clamp(29px,3.4vw,44px)] font-extrabold leading-[1.04] tracking-[-0.02em]'
const bandTitleClass = 'font-display font-extrabold leading-[1.04] tracking-[-0.025em]'
const markClass = 'mt-[0.09em] inline-block rounded-[0.12em] bg-apc-gold px-[0.15em] pb-[0.05em] text-ink'
const lookupClass = 'inline-flex min-h-11 items-center text-[17px] font-extrabold underline decoration-2 underline-offset-[5px] hover:text-apc-gold-soft'
const goldClass = '!min-h-14 !bg-apc-gold !text-[18px] hover:!text-ink max-md:w-full'

type RoundProps = { round: RecruitmentRound | null }

/** Nút vàng: đang nhận đơn thì nộp, ngoài đợt thì ghi tên chờ nhắc. Đợt sắp mở thì trang nộp đơn tự hiện ô ghi tên kèm giờ mở. */
function ApplyActions({ round }: RoundProps) {
  const phase = round && roundPhase(round)
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 max-md:justify-center">
      <Link to={round && phase !== 'closed' ? applyPath(round) : '/recruitment/remind'} className={buttonClass('light', goldClass)}>
        {phase === 'open' ? 'Nộp đơn gia nhập APC' : phase === 'upcoming' ? 'Nhắc mình khi mở' : 'Nhắc mình đợt sau'}
        <Icon name={phase === 'open' ? 'arrow_forward' : 'notifications'} />
      </Link>
      <Link to="/lookup" className={lookupClass}>
        Xem lại đơn, vé
      </Link>
    </div>
  )
}

/** Bốn mốc từ nộp đơn tới buổi đầu. Mốc nào chưa có ngày hoặc đã qua thì nói chung, không hiện ngày cũ. */
function roundSteps(round: RecruitmentRound | null, now = new Date()) {
  const ahead = (value: string | null | undefined) => (value && new Date(value) > now ? value : null)
  const phase = round && roundPhase(round, now)
  const [resultsBy, firstMeetingAt] = [ahead(round?.resultsBy), ahead(round?.firstMeetingAt)]
  const where = { ONLINE: 'online', IN_PERSON: 'gặp trực tiếp', any: 'gặp trực tiếp hoặc online' }[round?.interviewMode ?? 'any']
  return [
    {
      title: 'Nộp đơn',
      open: phase === 'open',
      text: phase === 'open' ? `Nhận đơn tới ${shortDate(round!.closesAt)}, điền khoảng 3 phút` : phase === 'upcoming' ? `Mở nhận đơn lúc ${formatTime(round!.opensAt)} ${formatDay(round!.opensAt)}, điền khoảng 3 phút` : 'Điền khoảng 3 phút khi đợt mới mở',
      circle: 'bg-apc-red text-paper',
    },
    { title: 'Phỏng vấn', open: false, text: `Hẹn riêng từng bạn, 15 tới 30 phút, ${where}`, circle: 'bg-apc-gold text-ink' },
    { title: 'Báo kết quả', open: false, text: resultsBy ? `Chậm nhất ${shortDate(resultsBy)}, tụi mình nhắn bạn qua Zalo` : 'Tụi mình nhắn bạn qua Zalo', circle: 'bg-apc-blue text-paper' },
    { title: 'Buổi đầu tiên', open: false, text: firstMeetingAt ? `${capitalize(formatDay(firstMeetingAt))}, ${formatTime(firstMeetingAt)}` : 'Tụi mình báo ngày giờ khi có kết quả', circle: 'bg-ink text-paper' },
  ]
}

/** Các ban nhận người ở đợt này; đợt không ghi ban nào thì là mọi ban đang hoạt động. */
function Bans({ round, departments }: RoundProps & { departments: Department[] }) {
  const wanted = new Set(round?.departments.map((department) => department.id))
  const shown = wanted.size > 0 ? departments.filter((department) => wanted.has(department.id)) : departments
  return <DepartmentCards departments={shown} />
}

const Section = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <section className={`px-4 md:px-8 ${className}`}>
    <div className="mx-auto max-w-container-max">{children}</div>
  </section>
)

/** Trang giới thiệu của một đợt tuyển: dùng ở trang Gia nhập APC, trang của từng đợt và bản xem trước trong quản trị. */
export function RecruitmentDetailContent({ round, last }: RoundProps & { /** đợt vừa đóng, khi chưa có đợt mới */ last?: RecruitmentRound | undefined }) {
  const about = useApi<AboutData>('/public/about')
  const fanpage = about.data?.fanpage
  const phase = round && roundPhase(round)
  const closed = phase === 'closed' ? round : last
  const steps = roundSteps(round)
  const t = useSiteText('join')
  const resultsBy = round?.resultsBy && new Date(round.resultsBy) > new Date() ? `Kết quả sẽ có chậm nhất vào ngày ${shortDate(round.resultsBy)}.` : ''
  const faq = faqOf(t)

  return (
    <main>
      <SiteSection page="join" name="hero">
        <section className="relative z-[1] bg-apc-red text-paper">
          <Shard className="right-[330px] top-[-34px] w-[480px] max-lg:-right-16 max-lg:top-0 max-lg:w-[330px]" />
          <div className="relative mx-auto flow-root max-w-container-max px-4 pt-8 md:px-8 lg:pb-[66px] lg:pt-[46px]">
            <div className="lg:max-w-[600px]">
              <Eyebrow className="text-apc-gold-pale">{round ? `đợt tuyển ${yearLabel(round.clubYear ?? schoolYearOf(round.opensAt))}` : 'gia nhập apc'}</Eyebrow>
              <h1 className={`${bandTitleClass} mt-2 text-[clamp(46px,6vw,76px)]`}>
                {t('hero.title')}
                <br />
                <span className={markClass}>{t('hero.mark')}</span>
              </h1>
              <p className="mt-4 text-balance font-display text-[clamp(20px,1.9vw,24px)] font-bold leading-tight">
                {phase === 'open' && (
                  <>
                    Nhận đơn tới {shortDate(round!.closesAt)}, <span className="text-apc-gold-pale">{timeLeft(round!.closesAt)}.</span>
                  </>
                )}
                {phase === 'upcoming' && `Đợt này mở lúc ${formatTime(round!.opensAt)} ${formatDay(round!.opensAt)}.`}
                {closed && `Đợt tuyển ${yearLabel(closed.clubYear ?? schoolYearOf(closed.opensAt))} nhận đơn tới ${shortDate(closed.closesAt)} và đã đóng rồi. `}
                {!round && !closed && 'Hiện chưa có đợt nào mở. '}
                {(!round || closed) && 'Bạn cứ để lại tên, khi mở đợt sau tụi mình sẽ nhắn bạn ngay.'}
              </p>
              <ApplyActions round={round} />
            </div>
            <img
              src="/assets/mascot/nhom_chung.webp"
              alt=""
              width={726}
              height={640}
              className="pointer-events-none relative mx-auto -mb-4 mt-3 h-[230px] w-auto lg:absolute lg:-bottom-[52px] lg:right-[54px] lg:m-0 lg:h-[clamp(340px,33vw,430px)]"
            />
          </div>
        </section>
      </SiteSection>

      <SiteSection page="join" name="steps">
        <Section className="pt-11 lg:pt-[92px]">
          <h2 className={headingClass}>
            Từ lúc nộp đơn <span className="text-apc-red">đến buổi đầu tiên</span>
          </h2>
          <ol className="relative mt-6 grid gap-5 md:mt-[30px] md:grid-cols-4 md:gap-6">
            {steps.map((step, index) => (
              <li key={step.title} className="relative flex gap-4 md:block">
                {/* Đường nối sang mốc kế tiếp: dọc trên điện thoại, ngang trên máy tính. */}
                {index < steps.length - 1 && <span aria-hidden className="absolute rounded-full bg-[#D5DDE8] max-md:-bottom-5 max-md:left-[26px] max-md:top-0 max-md:w-1 md:left-10 md:right-[-24px] md:top-[38px] md:h-1.5" />}
                <span aria-hidden className={`relative grid h-14 w-14 shrink-0 place-items-center rounded-full font-display text-[27px] font-extrabold md:h-[82px] md:w-[82px] md:text-[40px] ${step.circle}`}>
                  {index + 1}
                </span>
                <div>
                  <h3 className="flex flex-wrap items-center gap-x-2.5 font-display text-[22px] font-extrabold leading-[1.15] tracking-[-0.015em] md:mb-1 md:mt-4 md:text-[clamp(23px,2.2vw,29px)]">
                    {step.title}
                    {step.open && <span className="rounded-[7px] bg-apc-gold px-2 py-0.5 font-body text-[14px] font-extrabold tracking-normal">Đang mở</span>}
                  </h3>
                  <p className="leading-[1.45] md:pr-3.5 md:text-[17px]">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>
      </SiteSection>

      <Section className="pt-10 empty:hidden lg:pt-28">
        <div className="grid gap-y-[88px] lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-16">
          <SiteSection page="join" name="reasons">
            <div>
              <h2 className={headingClass}>
                {t('reasons.title')} <span className="text-apc-red">{t('reasons.mark')}</span>
              </h2>
              <ul className="mt-6 grid gap-[22px]">
                {REASONS.map((reason, index) => (
                  <li key={reason.image} className="flex items-center gap-4 md:gap-[22px]">
                    <img src={`/assets/mascot/${reason.image}.webp`} alt="" loading="lazy" width={reason.width} height={220} className="h-[72px] w-[72px] shrink-0 object-contain md:h-24 md:w-24" />
                    <div>
                      <h3 className="font-display text-[clamp(21px,2vw,26px)] font-extrabold leading-[1.1]">{t(`reasons.title${index + 1}`)}</h3>
                      <p className="md:text-[17.5px]">{t(`reasons.text${index + 1}`)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </SiteSection>
          <SiteSection page="join" name="needs">
            <div className="relative rounded-[20px] bg-apc-blue p-5 text-paper md:p-10">
              <img
                src="/assets/mascot/nang_comat.webp"
                alt=""
                loading="lazy"
                width={318}
                height={420}
                className="pointer-events-none absolute -top-[86px] right-4 h-[140px] w-auto md:-top-[118px] md:right-[26px] md:h-[226px]"
              />
              <h2 className="font-display text-[clamp(31px,3.6vw,46px)] font-extrabold leading-[1.02] tracking-[-0.02em] max-md:pr-16 md:mt-[62px]">
                {t('needs.title')}
                <br />
                {t('needs.mark')}
              </h2>
              <p className="mb-5 mt-1.5 font-display text-[clamp(20px,2vw,25px)] font-bold leading-[1.12] text-apc-gold-soft">{t('needs.text')}</p>
              <ul className="grid gap-3 text-[clamp(16px,1.4vw,18px)] font-bold">
                {[t('needs.need1'), t('needs.need2'), t('needs.need3')].filter(Boolean).map((need) => (
                  <li key={need} className="flex items-center gap-[11px]">
                    <Icon name="check_circle" className="text-[25px] text-apc-gold-soft" />
                    {need}
                  </li>
                ))}
              </ul>
            </div>
          </SiteSection>
        </div>
      </Section>

      <SiteSection page="join" name="departments">
        <Section className="pt-10 lg:pt-[84px]">
          <h2 className={headingClass}>
            {t('departments.title')} <span className="text-apc-red">{t('departments.mark')}</span>
          </h2>
          <AsyncState loading={about.loading} skeleton="cards" error={about.error} empty={about.data?.departments.length === 0} emptyText="Tụi mình đang cập nhật các ban" onRetry={about.reload}>
            {about.data && <Bans round={round} departments={about.data.departments} />}
          </AsyncState>
        </Section>
      </SiteSection>

      <SiteSection page="join" name="faq">
        <Section className="pt-10 lg:pt-16">
          <div className="grid gap-5 lg:grid-cols-[350px_minmax(0,1fr)] lg:gap-[52px]">
            <div>
              <h2 className={headingClass}>
                {t('faq.title')} <span className="text-apc-red">{t('faq.mark')}</span>
              </h2>
              <p className="mt-3 text-[17.5px] max-lg:hidden">Nếu chưa thấy câu trả lời bạn cần, bạn cứ nhắn cho tụi mình nhé.</p>
              <FanpageButton href={fanpage} className="mt-[18px] !min-h-[46px] !px-[18px] !text-[16px] max-lg:!hidden" />
            </div>
            <div className="grid content-start gap-2.5">
              {faq.map(({ ask, answer }, index) => (
                <details key={ask} open={index === 0} className="group rounded-[20px] bg-soft px-4 md:px-[22px]">
                  <summary className="flex min-h-[62px] cursor-pointer list-none items-center gap-3 font-display text-[clamp(18px,1.6vw,20px)] font-bold leading-[1.15] [&::-webkit-details-marker]:hidden">
                    <span className="flex-1 py-2">{ask}</span>
                    <Icon name="add" className="text-[27px] text-apc-blue group-open:!hidden" />
                    <Icon name="remove" className="!hidden text-[27px] text-apc-blue group-open:!inline-block" />
                  </summary>
                  <p className="max-w-[720px] pb-[18px] md:text-[17px]">{fill(answer, RESULTS_BY, resultsBy)}</p>
                </details>
              ))}
              <FanpageButton href={fanpage} className="mt-1 w-full lg:!hidden" />
            </div>
          </div>
        </Section>
      </SiteSection>

      <SiteSection page="join" name="apply">
        <section className="relative mt-10 bg-apc-red text-paper lg:mt-[124px]">
          <Shard className="-right-8 -top-[60px] w-[560px] max-lg:-bottom-20 max-lg:-right-16 max-lg:top-auto max-lg:w-[330px]" />
          <div className="relative mx-auto max-w-container-max px-4 pb-[190px] pt-8 md:px-8 lg:pb-[54px] lg:pt-[50px]">
            <div className="lg:max-w-[640px]">
              <h2 className={`${bandTitleClass} text-[clamp(36px,4.4vw,56px)]`}>
                {phase === 'open' ? t('apply.title') : 'Hẹn bạn'}
                <br />
                <span className={markClass}>{phase === 'open' ? t('apply.mark') : 'ở đợt tới nhé.'}</span>
              </h2>
              <p className="mt-4 text-[clamp(16px,1.5vw,19px)] text-[#FFE9E2]">
                {phase === 'open' ? t('apply.text') : 'Khi đợt mới mở, bạn điền đơn mất khoảng 3 phút.'}
              </p>
              <ApplyActions round={round} />
            </div>
            <img
              src="/assets/mascot/nang_chi.webp"
              alt=""
              loading="lazy"
              width={620}
              height={640}
              className="pointer-events-none absolute bottom-0 right-3 h-[168px] w-auto lg:right-[70px] lg:h-[clamp(280px,28vw,356px)]"
            />
          </div>
        </section>
      </SiteSection>
    </main>
  )
}
