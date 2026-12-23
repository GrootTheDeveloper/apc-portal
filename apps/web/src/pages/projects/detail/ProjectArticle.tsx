import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { FacePhoto } from '../../../components/FacePhoto'
import { Icon } from '../../../components/Icon'
import { UmtojLink } from '../../../components/UmtojLink'
import { safeHttpUrl } from '../../../lib/content'
import { departmentLook } from '../../../lib/departmentLook'
import { uploadedImage } from '../../../lib/image'
import { projectImage, STAGES } from '../../../lib/project'
import { nextSeat, peopleCount, type ProjectDetail, type ProjectMember } from '../types'

const FEATURES = [
  { card: 'bg-apc-blue-pale', image: 'vat_workshop', width: 228 },
  { card: 'bg-apc-gold-pale', image: 'vat_techtalk', width: 127 },
  { card: 'bg-apc-red-pale', image: 'vat_giaoluu', width: 251 },
  { card: 'bg-[#DFE6F0]', image: 'vat_cuocthi', width: 239 },
]

const headingClass = 'font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] text-balance lg:text-[44px]'
const lightLink = 'inline-flex min-h-11 items-center gap-1 text-[17px] font-extrabold underline decoration-2 underline-offset-[5px] hover:text-apc-gold-soft'

function Technologies({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Công nghệ">
      {items.map((name) => (
        <li key={name} className="rounded-[7px] bg-apc-blue-pale px-[13px] py-[7px] text-[16px] font-extrabold text-[#0B4A94]">
          {name}
        </li>
      ))}
    </ul>
  )
}

function MemberCard({ member, index }: { member: ProjectMember; index: number }) {
  const look = departmentLook(member.departmentCode ?? undefined)
  const content = (
    <>
      <span className="block h-[104px] w-full lg:h-[178px]">
        <FacePhoto src={member.avatarUrl} sizes="(min-width: 1024px) 20vw, 33vw" seed={index} />
      </span>
      <span className="block px-[9px] pb-3 pt-[7px] lg:px-[15px] lg:pb-4 lg:pt-2.5">
        <b className="block font-display text-[15px] font-bold leading-[1.18] [overflow-wrap:anywhere] lg:text-[19px]">{member.name}</b>
        {member.part && <span className={`mt-0.5 block text-[13.5px] font-extrabold leading-[1.32] lg:text-[14.5px] ${look.accent}`}>{member.part}</span>}
      </span>
    </>
  )
  const card = `group flex h-full flex-col overflow-hidden rounded-[20px] ${look.card}`
  return member.shareCode ? (
    <Link to={`/people/${member.shareCode}`} className={`news-card ${card}`}>
      {content}
    </Link>
  ) : (
    <div className={card}>{content}</div>
  )
}

/** Một dự án như khách xem; trang xem trước ở quản trị dùng lại. `back` là link quay về phía trên tên. */
export function ProjectArticle({ item, back }: { item: ProjectDetail; back?: ReactNode }) {
  const { label, mascot, field } = STAGES[item.stage]
  const productUrl = safeHttpUrl(item.projectUrl)
  const sourceUrl = safeHttpUrl(item.sourceUrl)
  const technologies = item.technologies ?? []
  const image = projectImage(item.thumbnailUrl)
  const { problem } = item
  const unnamed = item.memberCount - item.members.length
  const open = item.stage !== 'DONE'

  return (
    <article>
      <header className="relative bg-ink px-4 pb-[122px] pt-2 text-paper md:px-8 lg:pb-[74px] lg:pt-[18px]">
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img alt="" src="/assets/mascot/manh_dam.webp" width={484} height={600} className="pointer-events-none absolute -right-11 -top-4 w-[230px] max-w-none lg:-top-[34px] lg:right-[430px] lg:w-[480px]" />
        </div>
        <div className="relative mx-auto max-w-container-max">
          <img alt="" src="/assets/mascot/song_code.webp" width={371} height={380} className="pointer-events-none absolute -right-1 top-14 h-[126px] w-auto lg:hidden" />
          <div className="relative lg:min-h-[358px] lg:max-w-[min(520px,42vw)]">
            {back}
            <h1 className="mt-3.5 text-balance font-display text-[clamp(32px,11vw,44px)] font-extrabold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere] max-lg:pr-[130px] lg:mt-6 lg:text-[clamp(44px,6vw,76px)]">{item.title}</h1>
            <p className="mt-1 lg:mt-2">
              <span className="inline-block rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em] font-display text-[20px] font-extrabold leading-[1.1] lg:text-[32px]">{label}</span>
            </p>
            {item.summary && <p className="mt-3.5 text-[18px] font-bold leading-normal text-[#D3DEEC] max-lg:pr-[122px] lg:mt-[18px] lg:max-w-[470px] lg:text-[22px]">{item.summary}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-x-[22px] gap-y-2 lg:mt-[26px]">
              {productUrl ? (
                <a href={productUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('gold', '!min-h-14 !text-[18px] max-md:w-full')}>
                  Dùng thử
                  <Icon name="north_east" className="text-[21px]" />
                  <span className="sr-only"> (mở tab mới)</span>
                </a>
              ) : /umtoj/i.test(item.slug) ? (
                <UmtojLink className={buttonClass('gold', '!min-h-14 !text-[18px] max-md:w-full')}>Dùng thử</UmtojLink>
              ) : (
                item.memberCount > 0 && (
                  <a href="#team" className={buttonClass('gold', '!min-h-14 !text-[18px] max-lg:hidden')}>
                    Xem nhóm làm dự án
                    <Icon name="arrow_forward" className="text-[21px]" />
                  </a>
                )
              )}
              {(productUrl || /umtoj/i.test(item.slug)) && item.memberCount > 0 && (
                <a href="#team" className={`${lightLink} max-lg:hidden`}>
                  Xem nhóm làm dự án
                </a>
              )}
              {sourceUrl && (
                <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className={lightLink}>
                  Mã nguồn
                  <Icon name="north_east" className="text-[19px]" />
                  <span className="sr-only"> (mở tab mới)</span>
                </a>
              )}
              {item.stageNote && <b className="text-[17px]">{item.stageNote}</b>}
            </div>
          </div>
        </div>
      </header>

      <div className="relative mx-auto max-w-[1584px] px-4 md:px-8">
        <div className="relative z-[2] -mt-24 lg:absolute lg:bottom-0 lg:right-8 lg:mt-0 lg:w-[min(600px,47vw)] lg:translate-y-[84px]">
          <img alt="" src="/assets/mascot/song_code.webp" width={371} height={380} className="pointer-events-none absolute bottom-2.5 right-[calc(100%-22px)] z-[1] h-[188px] w-auto max-w-none max-lg:hidden" />
          {image ? (
            <div className="rounded-[20px] bg-apc-blue-pale p-3 lg:p-[22px]">
              <img alt={`Ảnh màn hình ${item.title}`} fetchPriority="high" width={1280} height={770} {...uploadedImage(image, '(min-width: 1024px) 600px, 100vw')} className="aspect-[1280/770] w-full rounded-xl object-cover object-top" />
            </div>
          ) : (
            <div className={`grid aspect-[1280/770] place-items-center rounded-[20px] ${field === 'bg-ink' ? 'bg-apc-blue-pale' : field}`}>
              <img alt="" src={`/assets/mascot/${mascot.file}.webp`} width={mascot.width} height={mascot.height} className="h-[78%] min-h-0 w-auto" />
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pt-8 md:px-8 lg:pt-32">
        <div className="mx-auto max-w-container-max">
          {problem && (
            <section className="mb-10 grid gap-4 lg:mb-16 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-12">
              <h2 className={`${headingClass} max-w-[360px] lg:max-w-[480px]`}>
                Dự án này <span className="text-apc-red">giải quyết chuyện gì?</span>
              </h2>
              <div>
                <p className="whitespace-pre-line text-[16.5px] leading-normal [overflow-wrap:anywhere] lg:text-[20px] lg:leading-[1.6]">{problem}</p>
                {technologies.length > 0 && (
                  <div className="mt-[18px] max-lg:hidden">
                    <Technologies items={technologies} />
                  </div>
                )}
              </div>
            </section>
          )}

          {item.features.length > 0 && (
            <section className="mb-10 lg:mb-16">
              <h2 className={headingClass}>
                {item.title} <span className="text-apc-red">có những gì?</span>
              </h2>
              <ul className="mt-4 grid grid-cols-2 gap-2.5 lg:mt-6 lg:grid-cols-4 lg:gap-4">
                {item.features.map((feature, index) => {
                  const look = FEATURES[index % FEATURES.length]!
                  return (
                    <li key={index} className={`rounded-[20px] px-3.5 pb-4 pt-3.5 lg:px-5 lg:pb-[22px] lg:pt-5 ${look.card}`}>
                      <img alt="" loading="lazy" src={`/assets/mascot/${look.image}.webp`} width={look.width} height={220} className="h-[72px] w-[82px] object-contain object-left lg:h-[88px] lg:w-[100px]" />
                      <h3 className="mb-[3px] mt-2.5 font-display text-[18px] font-bold leading-[1.15] lg:mt-3 lg:text-[21px]">{feature.title}</h3>
                      {feature.text && <p className="text-[15px] leading-[1.4] lg:text-[16.5px]">{feature.text}</p>}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {technologies.length > 0 && (
            <section className={`mb-10 lg:mb-16 ${problem ? 'lg:hidden' : ''}`}>
              <h2 className={`${headingClass} max-w-[320px] lg:max-w-none`}>
                Tụi mình làm <span className="text-apc-red">bằng công nghệ gì?</span>
              </h2>
              <div className="mt-4">
                <Technologies items={technologies} />
              </div>
            </section>
          )}

          {item.memberCount > 0 && (
            <section id="team" className="grid scroll-mt-24 lg:grid-cols-[1fr_auto] lg:items-end">
              <h2 className={headingClass}>
                {peopleCount(item.memberCount)} <span className="text-apc-red">{item.memberCount === 1 ? 'đang làm dự án này' : 'cùng xây dựng'}</span>
              </h2>
              <ul className="mt-4 grid grid-cols-3 gap-2.5 lg:col-span-2 lg:mt-6 lg:grid-cols-5 lg:gap-4">
                {item.members.map((member, index) => (
                  <li key={member.userId} className="min-w-0">
                    <MemberCard member={member} index={index} />
                  </li>
                ))}
                {open && (
                  <li className="max-lg:col-span-full">
                    <Link to="/recruitment" className="flex h-full min-h-16 items-center justify-center gap-2 rounded-[20px] bg-apc-gold p-3.5 text-center max-lg:justify-between max-lg:px-6 lg:flex-col">
                      <b className="font-display text-[20px] font-extrabold leading-[1.1] lg:text-[25px]">
                        {nextSeat(item.memberCount)} <br className="max-lg:hidden" />
                        dành cho bạn
                      </b>
                      <Icon name="arrow_forward" className="text-[28px]" />
                    </Link>
                  </li>
                )}
              </ul>
              {unnamed > 0 && (
                <p className="mt-3 text-[15px] text-muted lg:col-span-2">{item.members.length === 0 ? 'Các bạn trong nhóm chưa chọn hiện tên ở đây.' : `${unnamed} bạn trong nhóm chưa chọn hiện tên ở đây.`}</p>
              )}
              <Link to="/people" className="mt-2 inline-flex min-h-11 items-center justify-self-start whitespace-nowrap text-[17px] font-extrabold text-apc-red underline underline-offset-4 hover:text-apc-red-deep lg:col-start-2 lg:row-start-1 lg:mt-0">
                Xem ở Gương mặt →
              </Link>
            </section>
          )}
        </div>
      </div>
    </article>
  )
}
