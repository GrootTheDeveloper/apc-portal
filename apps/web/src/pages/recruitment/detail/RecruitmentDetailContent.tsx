import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { DepartmentCards } from '../../../components/DepartmentCards'
import { Eyebrow } from '../../../components/Eyebrow'
import { FanpageButton } from '../../../components/FanpageButton'
import { Icon } from '../../../components/Icon'
import { Shard } from '../../../components/JoinBand'
import { useApi } from '../../../hooks/useApi'
import { applyPath, shortDate, timeLeft } from '../../../layouts/siteData'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { formatTime } from '../../../lib/format'
import { capitalize, formatDay } from '../../../lib/when'
import type { AboutData, Department } from '../../about/types'
import { roundPhase } from '../roundPhase'
import type { RecruitmentRound } from '../types'

const REASONS = [
  { image: 'vat_workshop', width: 228, title: 'Làm dự án thật', text: 'Bạn sẽ cùng làm những dự án thực tế như UMTOJ, hệ thống chấm bài đang phục vụ sinh viên UMT.' },
  { image: 'vat_techtalk', width: 127, title: 'Đứng lớp, tổ chức sự kiện', text: 'Workshop, cuộc thi, Ngày hội. Ban sẽ kèm bạn ngay từ lần đầu.' },
  { image: 'vat_giaoluu', width: 251, title: 'Có anh chị đi cùng', text: 'Các anh chị khóa trước sẽ ngồi cạnh hướng dẫn từng bước, nên không ai bị bỏ lại phía sau.' },
]

const NEEDS = ['Đang học ở UMT', 'Rảnh mỗi tuần một buổi để sinh hoạt', 'Thích làm ra thứ gì đó chạy được']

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

function questions(resultsBy: string | null | undefined): { ask: string; answer: string }[] {
  return [
    { ask: 'Mình chưa biết code có vào được không?', answer: 'Được chứ. Nhiều bạn vào APC khi chưa viết dòng code nào. CLB có buổi dành cho người mới mỗi tuần, còn Ban Truyền thông hay Sự kiện lúc đầu cũng không cần biết code.' },
    { ask: 'Nộp đơn rồi bao lâu có tin?', answer: `Tụi mình sẽ đọc đơn ngay khi nhận được rồi nhắn Zalo hẹn lịch phỏng vấn với bạn.${resultsBy && new Date(resultsBy) > new Date() ? ` Kết quả sẽ có chậm nhất vào ngày ${shortDate(resultsBy)}.` : ''}` },
    { ask: 'Buổi phỏng vấn sẽ hỏi gì?', answer: 'Tụi mình sẽ trò chuyện khoảng 15 tới 30 phút để làm quen, nghe bạn chia sẻ điều bạn muốn học, điều muốn làm được trong sáu tháng tới và lịch rảnh của bạn. Không có câu đố đâu.' },
    { ask: 'Năm mấy cũng nộp được không?', answer: 'Được bạn nhé. Sinh viên UMT năm nào cũng nộp được, bạn chỉ cần sắp xếp thời gian để tham gia sinh hoạt đều.' },
    { ask: 'Nộp rồi muốn rút thì sao?', answer: 'Bạn vào mục Xem lại đơn, vé rồi chọn Rút đơn. Nếu muốn xóa luôn thông tin đã gửi, bạn nhắn qua fanpage để tụi mình hỗ trợ.' },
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
export function RecruitmentDetailContent({ round }: RoundProps) {
  const about = useApi<AboutData>('/public/about')
  const fanpage = about.data?.fanpage
  const phase = round && roundPhase(round)
  const steps = roundSteps(round)

  return (
    <main>
      <section className="relative z-[1] bg-apc-red text-paper">
        <Shard className="right-[330px] top-[-34px] w-[480px] max-lg:-right-16 max-lg:top-0 max-lg:w-[330px]" />
        <div className="relative mx-auto max-w-container-max px-4 pt-8 md:px-8 lg:pb-[66px] lg:pt-[46px]">
          <div className="lg:max-w-[600px]">
            <Eyebrow className="text-apc-gold-soft">{round ? `đợt tuyển ${yearLabel(round.clubYear ?? schoolYearOf(round.opensAt))}` : 'gia nhập apc'}</Eyebrow>
            <h1 className={`${bandTitleClass} mt-2 text-[clamp(46px,6vw,76px)]`}>
              Vào APC
              <br />
              <span className={markClass}>với tụi mình.</span>
            </h1>
            <p className="mt-4 text-balance font-display text-[clamp(20px,1.9vw,24px)] font-bold leading-tight">
              {phase === 'open' && (
                <>
                  Nhận đơn tới {shortDate(round!.closesAt)}, <span className="text-apc-gold-soft">{timeLeft(round!.closesAt)}.</span>
                </>
              )}
              {phase === 'upcoming' && `Đợt này mở lúc ${formatTime(round!.opensAt)} ${formatDay(round!.opensAt)}.`}
              {phase === 'closed' && 'Đợt này đã đóng. Khi mở đợt mới, tụi mình sẽ báo ở trang Gia nhập APC.'}
              {!round && 'Hiện chưa có đợt nào mở. Khi mở đợt mới, tụi mình sẽ báo ở đây.'}
            </p>
            <ApplyActions round={round} />
          </div>
          <img
            src="/assets/mascot/nhom_chung.webp"
            alt=""
            width={726}
            height={640}
            className="pointer-events-none relative mx-auto -mb-6 mt-3 h-[230px] w-auto lg:absolute lg:-bottom-[52px] lg:right-[54px] lg:m-0 lg:h-[clamp(340px,33vw,430px)]"
          />
        </div>
      </section>

      <Section className="pt-14 lg:pt-[92px]">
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

      <Section className="pt-14 lg:pt-28">
        <div className="grid gap-y-[88px] lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-16">
          <div>
            <h2 className={headingClass}>
              Làm thật, <span className="text-apc-red">học thật</span>
            </h2>
            <ul className="mt-6 grid gap-[22px]">
              {REASONS.map((reason) => (
                <li key={reason.title} className="flex items-center gap-4 md:gap-[22px]">
                  <img src={`/assets/mascot/${reason.image}.webp`} alt="" loading="lazy" width={reason.width} height={220} className="h-[72px] w-[72px] shrink-0 object-contain md:h-24 md:w-24" />
                  <div>
                    <h3 className="font-display text-[clamp(21px,2vw,26px)] font-extrabold leading-[1.1]">{reason.title}</h3>
                    <p className="md:text-[17.5px]">{reason.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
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
              Chưa biết code
              <br />
              cũng không sao.
            </h2>
            <p className="mb-5 mt-1.5 font-display text-[clamp(20px,2vw,25px)] font-bold leading-[1.12] text-apc-gold-soft">Quan trọng là đi đều.</p>
            <ul className="grid gap-3 text-[clamp(16px,1.4vw,18px)] font-bold">
              {NEEDS.map((need) => (
                <li key={need} className="flex items-center gap-[11px]">
                  <Icon name="check_circle" className="text-[25px] text-apc-gold-soft" />
                  {need}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section className="pt-14 lg:pt-[84px]">
        <h2 className={headingClass}>
          Bạn hợp <span className="text-apc-red">ban nào?</span>
        </h2>
        <AsyncState loading={about.loading} skeleton="cards" error={about.error} empty={about.data?.departments.length === 0} emptyText="Tụi mình đang cập nhật các ban" onRetry={about.reload}>
          {about.data && <Bans round={round} departments={about.data.departments} />}
        </AsyncState>
      </Section>

      <Section className="pt-14 lg:pt-16">
        <div className="grid gap-5 lg:grid-cols-[350px_minmax(0,1fr)] lg:gap-[52px]">
          <div>
            <h2 className={headingClass}>
              Bạn còn <span className="text-apc-red">thắc mắc nào không?</span>
            </h2>
            <p className="mt-3 text-[17.5px] max-lg:hidden">Nếu chưa thấy câu trả lời bạn cần, bạn cứ nhắn cho tụi mình nhé.</p>
            <FanpageButton href={fanpage} className="mt-[18px] !min-h-[46px] !px-[18px] !text-[16px] max-lg:!hidden" />
          </div>
          <div className="grid content-start gap-2.5">
            {questions(round?.resultsBy).map(({ ask, answer }, index) => (
              <details key={ask} open={index === 0} className="group rounded-[20px] bg-soft px-4 md:px-[22px]">
                <summary className="flex min-h-[62px] cursor-pointer list-none items-center gap-3 font-display text-[clamp(18px,1.6vw,20px)] font-bold leading-[1.15] [&::-webkit-details-marker]:hidden">
                  <span className="flex-1 py-2">{ask}</span>
                  <Icon name="add" className="text-[27px] text-apc-blue group-open:!hidden" />
                  <Icon name="remove" className="!hidden text-[27px] text-apc-blue group-open:!inline-block" />
                </summary>
                <p className="max-w-[720px] pb-[18px] md:text-[17px]">{answer}</p>
              </details>
            ))}
            <FanpageButton href={fanpage} className="mt-1 w-full lg:!hidden" />
          </div>
        </div>
      </Section>

      <section className="relative mt-16 bg-apc-red text-paper lg:mt-[124px]">
        <Shard className="-right-8 -top-[60px] w-[560px] max-lg:-bottom-20 max-lg:-right-16 max-lg:top-auto max-lg:w-[330px]" />
        <div className="relative mx-auto max-w-container-max px-4 pb-[190px] pt-8 md:px-8 lg:pb-[54px] lg:pt-[50px]">
          <div className="lg:max-w-[640px]">
            <h2 className={`${bandTitleClass} text-[clamp(36px,4.4vw,56px)]`}>
              {phase === 'open' ? 'Bạn sẵn sàng' : 'Hẹn bạn'}
              <br />
              <span className={markClass}>{phase === 'open' ? 'nộp đơn chưa?' : 'ở đợt tới nhé.'}</span>
            </h2>
            <p className="mt-4 text-[clamp(16px,1.5vw,19px)] text-[#FFE9E2]">
              {phase === 'open' ? 'Bạn điền đơn mất khoảng 3 phút.' : 'Khi đợt mới mở, bạn điền đơn mất khoảng 3 phút.'}
              <span className="max-lg:hidden"> Nộp xong bạn sẽ nhận được mã đơn, bạn nhớ chụp màn hình lại để xem lại đơn sau này.</span>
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
    </main>
  )
}
