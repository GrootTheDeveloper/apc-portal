import { type CSSProperties, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { FacePhoto } from '../../components/FacePhoto'
import { Icon } from '../../components/Icon'
import { JoinStrip } from '../../components/JoinBand'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../hooks/useToast'
import { useSiteContext } from '../../layouts/siteData'
import { departmentLook } from '../../lib/departmentLook'
import { uploadedImage } from '../../lib/image'
import { projectImage } from '../../lib/project'
import { copyText } from '../../lib/zalo'
import { NotFound } from '../NotFound'
import { cohortLabel, PROJECT_STAGES } from '../portal/members/types'
import { givenName, type Person, plainDepartment } from './types'

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties
const heading = 'font-display text-[31px] font-extrabold leading-[1.04] tracking-[-0.02em] lg:text-[44px]'
const CHECKS = ['bg-apc-red text-paper', 'bg-apc-gold text-ink', 'bg-apc-blue text-paper']

/** Trang của một gương mặt theo mã chia sẻ (PAGE-PUB-19), cũng là nơi mã QR trên thẻ dẫn tới. Mục nào trống thì ẩn. */
export function PersonPage() {
  const { code } = useParams<{ code: string }>()
  // Mã gửi qua body POST; options phải ổn định giữa các lần render để useApi không gọi lại liên tục.
  const options = useMemo(() => ({ method: 'POST' as const, body: { code } }), [code])
  const { data: person, loading, error, reload } = useApi<Person>(code ? '/public/members/by-code' : null, options)
  const { round } = useSiteContext()

  if (!code || error?.status === 404) return <NotFound />
  if (!person) {
    return (
      <main className="mx-auto w-full max-w-container-max px-4 py-10 md:px-8">
        <Seo title="Gương mặt APC" path={`/people/${code}`} robots="noindex, nofollow" />
        <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
          {null}
        </AsyncState>
      </main>
    )
  }
  const name = givenName(person.fullName)
  return (
    <>
      <main key={code}>
        <Seo title={person.fullName} path={`/people/${code}`} robots="noindex, nofollow" />
        <Hero person={person} />
        <Work person={person} />
        <Peers person={person} />
      </main>
      <JoinStrip band={{ lead: person.isAlumnus ? `Muốn nối bước ${name}?` : `Muốn làm cùng ${name}?`, mark: 'Vào APC.', image: 'nang_comat', width: 318, height: 420 }} round={round} />
    </>
  )
}

function Hero({ person }: { person: Person }) {
  const toast = useToast()
  const look = departmentLook(person.department?.code)
  const cohort = cohortLabel(person.cohort)

  async function share() {
    const url = window.location.href
    if (navigator.share) {
      // Bấm ra ngoài bảng chia sẻ cũng là lỗi: không cần báo gì.
      await navigator.share({ title: `${person.fullName}, CLB APC`, url }).catch(() => undefined)
      return
    }
    toast((await copyText(url)) ? 'Đã chép link trang này' : 'Trình duyệt chưa cho chép, bạn chép link trên thanh địa chỉ giúp nhé')
  }

  return (
    <section className="relative z-[1]">
      <div aria-hidden className="absolute inset-x-0 top-0 overflow-hidden bg-ink max-lg:bottom-[66px] lg:bottom-[114px]">
        <img alt="" src="/assets/mascot/manh_dam.webp" width={484} height={600} className="absolute -right-16 top-24 w-[300px] max-w-none lg:-right-[60px] lg:-top-[34px] lg:w-[480px]" />
      </div>
      <div className="relative mx-auto w-full max-w-container-max px-4 pt-2 text-paper md:px-8 lg:pt-[18px]">
        <Link to="/people" className="inline-flex min-h-11 items-center gap-1.5 font-extrabold hover:underline">
          <Icon name="arrow_back" className="text-[20px]" />
          Gương mặt APC
        </Link>
        <div className="mt-1 grid gap-x-[52px] lg:mt-3 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
          <div data-rv className={`h-[290px] overflow-hidden rounded-[20px] border-[7px] border-paper md:h-[440px] lg:row-span-2 ${look.card}`}>
            <FacePhoto src={person.avatarUrl} sizes="(min-width: 1024px) 430px, 100vw" seed={person.fullName} alt={`Ảnh của ${person.fullName}`} eager />
          </div>
          <div className="flex flex-col items-start justify-end pt-4 lg:min-h-[326px] lg:pb-7 lg:pt-0">
            {cohort && <p className="rounded-[7px] bg-apc-gold px-[9px] py-0.5 text-[14px] font-extrabold text-ink">{cohort}</p>}
            <h1 className="mt-2 font-display text-[clamp(38px,5.6vw,76px)] font-extrabold leading-none tracking-[-0.025em] [overflow-wrap:anywhere]">{person.fullName}</h1>
            {person.title && <p className="mt-2 rounded-[0.12em] bg-apc-red px-[0.2em] pb-[0.05em] pt-[0.06em] font-display text-[21px] font-extrabold leading-[1.1] lg:text-[32px]">{person.title}</p>}
            {person.quote && <p className="mt-4 max-w-[600px] font-display text-[18px] font-semibold leading-[1.4] lg:mt-5 lg:text-[23px]">“{person.quote}”</p>}
            {person.skills.length > 0 && (
              <ul aria-label="Kỹ năng" className="mt-4 flex flex-wrap gap-2 lg:mt-5">
                {person.skills.map((skill) => (
                  <li key={skill} className="rounded-[7px] bg-paper px-3 py-1.5 text-[15.5px] font-extrabold leading-snug text-[#0B4A94] [overflow-wrap:anywhere]">
                    {skill}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex h-[84px] items-end max-lg:mt-2 lg:h-[114px] lg:items-center">
            <Button type="button" variant="outline" className="mb-1 !min-h-[46px] !px-[18px] !text-[16px] max-md:w-full" onClick={() => void share()}>
              <Icon name="share" className="text-[21px]" />
              Chia sẻ trang này
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

function Work({ person: { projects, doneItems } }: { person: Person }) {
  if (projects.length === 0 && doneItems.length === 0) return null
  return (
    <section className="px-4 pt-9 md:px-8 lg:pt-11">
      <div className={`mx-auto grid w-full max-w-container-max items-start gap-x-[52px] gap-y-9 ${projects.length > 0 && doneItems.length > 0 ? 'lg:grid-cols-[1.5fr_1fr]' : 'lg:grid-cols-[minmax(0,820px)]'}`}>
        {projects.length > 0 && (
          <div>
            <h2 data-rv className={heading}>
              Dự án <span className="text-apc-red">đang làm</span>
            </h2>
            <ul className="mt-4 grid gap-4 lg:mt-6">
              {projects.map((project) => (
                <li key={project.slug} data-rv>
                  <Link to={`/projects/${project.slug}`} className="group grid items-center gap-x-7 overflow-hidden rounded-[20px] bg-apc-blue-pale text-ink md:min-h-[200px] md:grid-cols-[1.1fr_1fr]">
                    {project.thumbnailUrl && (
                      <span className="block h-[190px] overflow-hidden pl-4 pr-4 pt-4 md:h-[268px] md:pl-[26px] md:pr-0 md:pt-[26px]">
                        <img
                          {...uploadedImage(projectImage(project.thumbnailUrl)!, '(min-width: 768px) 420px, 100vw')}
                          alt={`Ảnh dự án ${project.title}`}
                          loading="lazy"
                          className="h-full w-full rounded-t-xl object-cover object-left-top"
                        />
                      </span>
                    )}
                    <span className={`block px-4 pb-5 pt-4 md:py-6 md:pr-[34px] ${project.thumbnailUrl ? 'md:pl-0' : 'md:col-span-2 md:pl-[26px]'}`}>
                      <span className="mb-2 inline-block rounded-[7px] bg-apc-blue px-[9px] py-0.5 text-[14px] font-extrabold text-paper">{PROJECT_STAGES[project.stage].label}</span>
                      <b className="block font-display text-[27px] font-extrabold leading-[1.05] tracking-[-0.015em] group-hover:underline lg:text-[36px]">{project.title}</b>
                      {project.part && <span className="mt-1.5 block text-[17px] lg:text-[18px]">{project.part}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {doneItems.length > 0 && (
          <div>
            <h2 data-rv className={heading}>
              Đã làm <span className="text-apc-red">xong</span>
            </h2>
            <ul className="mt-4 grid gap-3 lg:mt-6">
              {doneItems.map((item, index) => (
                <li key={`${index}-${item}`} data-rv className="flex items-center gap-3.5 rounded-[20px] bg-soft px-[18px] py-3.5">
                  <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${CHECKS[index % CHECKS.length]}`}>
                    <Icon name="check" className="text-[24px]" />
                  </span>
                  <b className="min-w-0 font-display text-[19px] font-bold leading-[1.15] [overflow-wrap:anywhere] lg:text-[20px]">{item}</b>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

function Peers({ person: { department, peers } }: { person: Person }) {
  if (!department || peers.length === 0) return null
  const look = departmentLook(department.code)
  const all = `/people?ban=${encodeURIComponent(department.code)}`
  const link = 'inline-flex min-h-11 items-center text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep'
  return (
    <section className="px-4 pb-10 pt-10 md:px-8 lg:pb-5 lg:pt-16">
      <div className="mx-auto w-full max-w-container-max">
        <div className="flex items-end justify-between gap-5">
          <h2 data-rv className={heading}>
            Cùng <span className="text-apc-red">Ban {plainDepartment(department.name)}</span>
          </h2>
          <Link to={all} className={`${link} max-lg:hidden`}>
            Xem cả ban →
          </Link>
        </div>
        <ul className="mt-4 grid grid-cols-3 gap-2.5 lg:mt-9 lg:grid-cols-4 lg:gap-[18px]">
          {peers.map((peer, index) => (
            <li key={peer.shareCode} data-rv style={delay(index * 80)}>
              <Link to={`/people/${peer.shareCode}`} className={`group block h-full overflow-hidden rounded-[20px] text-ink ${look.card}`}>
                <span className="block h-[116px] overflow-hidden md:h-[214px]">
                  <FacePhoto src={peer.avatarUrl} sizes="(min-width: 1024px) 340px, 33vw" seed={index + 1} />
                </span>
                <span className="block px-2.5 pb-3 pt-2 leading-[1.32] lg:px-[15px] lg:pb-4 lg:pt-2.5">
                  <b className="block font-display text-[15.5px] font-bold leading-[1.18] lg:text-[21px]">{peer.fullName}</b>
                  <span className={`mt-0.5 block text-[14.5px] font-extrabold ${look.accent}`}>{[peer.title, cohortLabel(peer.cohort)].filter(Boolean).join(', ')}</span>
                </span>
              </Link>
            </li>
          ))}
          <li data-rv className="max-lg:hidden" style={delay(240)}>
            <Link to={all} className={`flex h-full flex-col justify-end rounded-[20px] px-[18px] pb-4 pt-3 ${look.tile}`}>
              <img alt="" loading="lazy" src={`/assets/mascot/${look.image}.webp`} width={look.width} height={380} className="mx-auto mb-3 h-[190px] w-auto max-w-full object-contain" />
              <b className="font-display text-[29px] font-extrabold leading-none">
                Ban
                <br />
                {plainDepartment(department.name)}
              </b>
              {department.description && <span className="mt-1.5 text-[16px] leading-[1.35]">{department.description}</span>}
            </Link>
          </li>
        </ul>
        <Link to={all} className={`${link} mt-2 lg:hidden`}>
          Xem cả ban →
        </Link>
      </div>
    </section>
  )
}
