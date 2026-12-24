import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { yearLabel } from '../../lib/clubYear'
import { eventIcon } from '../../lib/eventVisual'
import { monthYear } from '../../lib/format'
import { uploadedImage } from '../../lib/image'
import { projectImage } from '../../lib/project'
import { capitalize } from '../../lib/when'
import { PROJECT_STAGES } from '../portal/members/types'
import {
  isNewcomer,
  type Journey as JourneyData,
  type JourneyAward,
  type JourneyProject,
  type JourneyYear,
  monthLabel,
  numberWord,
  pinnedFirst,
  plainDepartment,
  splitRank,
} from './types'

const section = 'mx-auto w-full max-w-[1584px] px-4 pt-11 md:px-8 lg:pt-[60px]'
const heading = 'font-display text-[33px] font-extrabold leading-[1.1] tracking-[-0.015em] lg:text-[44px]'
const ROWS = 6

/** Thành tích, dự án và đóng góp theo năm học. Mục nào trống thì ẩn. */
export function Journey({ journey, cohort }: { journey: JourneyData; cohort: string | null }) {
  const { pins, awards, years } = journey
  const projects = pinnedFirst(journey.projects, pins)
  if (isNewcomer(journey)) return <Newcomer projects={projects} year={years[0]!} />
  return (
    <>
      {awards.length > 0 && <Awards awards={awards} pins={pins} />}
      {projects.length > 0 && (
        <section className={section}>
          <Heading lead="Dự án" mark="tham gia" />
          <ul className={`mt-6 grid gap-6 ${projects.length > 1 ? 'lg:grid-cols-2' : ''}`}>
            {projects.map((project) => (
              <li key={project.key} data-rv className="min-w-0">
                <ProjectCard project={project} wide={projects.length === 1} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {years.length > 0 && (
        <section className={section}>
          <Heading lead="Đóng góp" mark="theo năm học" />
          <div className="mt-[22px]">
            {years.map((year) => (
              <Year key={year.year} year={year} pins={pins} cohort={cohort} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function Heading({ lead, mark }: { lead: string; mark: string }) {
  return (
    <h2 data-rv className={heading}>
      {lead} <span className="text-apc-red">{mark}</span>
    </h2>
  )
}

function Confirmed({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[15px] font-extrabold ${className}`}>
      <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-apc-blue text-paper">
        <Icon name="check" className="text-[15px]" />
      </span>
      {children}
    </span>
  )
}

function Awards({ awards, pins }: { awards: JourneyAward[]; pins: string[] }) {
  const [all, setAll] = useState(false)
  const ordered = pinnedFirst(awards, pins)
  const top = ordered[0]!
  const rest = ordered.slice(1)
  const [rank, name] = splitRank(top.title)
  const alone = rest.length === 0
  return (
    <section className={section}>
      <Heading lead="Thành" mark="tích" />
      <p data-rv className="mt-0.5 text-[16px] text-muted">
        Giải có dấu xanh là giải Ban Chủ nhiệm APC đã xem và xác nhận.
      </p>
      <div className={`mt-6 grid gap-5 lg:gap-10 ${alone ? '' : 'lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'}`}>
        <article data-rv className={`flex min-w-0 flex-col rounded-[20px] bg-apc-gold px-5 pb-6 pt-[22px] [overflow-wrap:anywhere] lg:px-8 lg:pb-[30px] lg:pt-7 ${alone ? 'lg:flex-row lg:items-center lg:gap-12' : ''}`}>
          {!alone && pins.includes(top.key) && <PinnedNote />}
          <img alt="" src="/assets/mascot/vat_cuocthi.webp" className={`mx-auto w-[190px] py-5 lg:w-[300px] lg:max-w-[78%] ${alone ? 'lg:mx-0 lg:py-0' : 'my-auto'}`} />
          <div className="flex min-w-0 flex-col items-start">
            {alone && pins.includes(top.key) && <PinnedNote />}
            {rank && (
              <p className={`text-balance font-display font-extrabold leading-[0.95] tracking-[-0.03em] ${rank.length > 12 ? 'text-[clamp(40px,4.4vw,64px)]' : 'text-[clamp(56px,7vw,104px)]'}`}>{rank}</p>
            )}
            {name && <h3 className="mt-2 text-pretty font-display text-[clamp(25px,2.3vw,34px)] font-bold leading-[1.15]">{capitalize(name)}</h3>}
            <p className="mt-2 font-bold">{monthYear(top.year, top.month)}</p>
            <p className="font-bold">{top.organizer}</p>
            <Confirmed className="mt-3.5 rounded-full bg-paper py-1.5 pl-2.5 pr-3.5 text-ink">Ban Chủ nhiệm đã xác nhận</Confirmed>
          </div>
        </article>
        {!alone && (
          <div className="flex min-w-0 flex-col">
            <ul className="flex flex-1 flex-col border-b-2 border-ink">
              {(all ? rest : rest.slice(0, ROWS)).map((award) => (
                <AwardRow key={award.key} award={award} />
              ))}
            </ul>
            {!all && rest.length > ROWS && (
              <Button type="button" variant="outline" className="mt-4 self-start max-sm:self-stretch" onClick={() => setAll(true)}>
                Xem thêm {rest.length - ROWS} giải
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function PinnedNote() {
  return (
    <p className="flex items-center gap-2 text-[15px] font-extrabold">
      <Icon name="push_pin" className="text-[18px]" />
      Được ghim lên đầu trang
    </p>
  )
}

function AwardRow({ award }: { award: JourneyAward }) {
  const [rank, name] = splitRank(award.title)
  return (
    <li className="grid flex-1 grid-cols-[56px_minmax(0,1fr)] items-start gap-x-4 gap-y-1 border-t-2 border-ink pb-3.5 pt-[15px] [overflow-wrap:anywhere] sm:grid-cols-[78px_minmax(0,1fr)_auto] sm:items-center">
      <span className="font-display text-[21px] font-extrabold leading-tight text-muted sm:text-[26px]">{award.year}</span>
      <div className="min-w-0">
        <h3 className="font-display text-[19.5px] font-bold leading-tight sm:text-[22px]">
          {rank && <b className="font-extrabold text-apc-red">{rank}</b>} {name}
        </h3>
        <p className="text-[15px] text-muted">{[award.month && `Tháng ${award.month}`, award.organizer].filter(Boolean).join(', ')}</p>
      </div>
      <Confirmed className="whitespace-nowrap text-apc-blue max-sm:col-start-2">Đã xác nhận</Confirmed>
    </li>
  )
}

/** `wide`: ảnh và chữ nằm ngang, dùng khi thẻ đứng một mình trên màn rộng. */
function ProjectCard({ project, wide }: { project: JourneyProject; wide: boolean }) {
  const thumbnail = projectImage(project.thumbnailUrl)
  const object = project.stage === 'BUILDING' || project.stage === 'COMING_SOON' ? 'workshop' : 'hackathon'
  const part = project.part?.trim()
  return (
    <Link to={`/projects/${project.slug}`} className={`group grid h-full overflow-hidden rounded-[20px] bg-apc-blue-pale text-ink hover:text-ink ${wide ? 'lg:grid-cols-2' : 'content-start'}`}>
      {thumbnail ? (
        <span className={`relative block h-[190px] lg:h-[230px] ${wide ? 'lg:h-auto lg:min-h-[280px]' : ''}`}>
          <img {...uploadedImage(thumbnail, '(min-width: 1024px) 760px, 100vw')} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        </span>
      ) : (
        <span className={`grid h-[190px] place-items-center bg-apc-blue lg:h-[230px] ${wide ? 'lg:h-auto lg:min-h-[280px]' : ''}`}>
          <img alt="" loading="lazy" src={`/assets/mascot/vat_${object}.webp`} className="h-[170px] object-contain" />
        </span>
      )}
      <span className={`block px-[18px] pb-[22px] pt-[18px] [overflow-wrap:anywhere] lg:px-[26px] lg:pb-6 lg:pt-5 ${wide ? 'lg:self-center' : ''}`}>
        <span className="inline-block rounded-md bg-apc-blue px-2.5 py-px text-[15px] font-extrabold text-paper">{PROJECT_STAGES[project.stage].label}</span>
        <b className={`mb-0.5 mt-2 block font-display text-[32px] font-extrabold leading-[1.15] group-hover:underline ${wide ? 'lg:text-[44px]' : ''}`}>{project.title}</b>
        <span className="block">
          {part && <b>{/[.!?]$/.test(part) ? part : `${part}.`} </b>}
          {project.summary}
        </span>
      </span>
    </Link>
  )
}

function Year({ year, pins, cohort }: { year: JourneyYear; pins: string[]; cohort: string | null }) {
  const events = pinnedFirst(year.organized, pins)
  const { joined } = year
  return (
    <div data-rv className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-4 border-t-2 border-ink pb-[30px] pt-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div className="[overflow-wrap:anywhere]">
        <h3 className="font-display text-[30px] font-extrabold leading-[1.15]">{yearLabel(year.year)}</h3>
        {year.title && <p className="font-extrabold text-apc-red">{year.title}</p>}
        {events.length > 0 && <p className="text-[16px] text-muted">Tổ chức {numberWord(events.length)} hoạt động</p>}
      </div>
      {(events.length > 0 || joined) && (
        <div className="grid min-w-0 content-start gap-6">
          {events.length > 0 && (
            <ul className="grid gap-[18px] sm:grid-cols-2 sm:gap-5 md:grid-cols-3">
              {events.map((event) => (
                <li key={event.key} className="min-w-0">
                  <Link to={`/events/${event.slug}`} className="group block text-ink [overflow-wrap:anywhere] hover:text-ink">
                    <span className="grid h-[190px] place-items-center overflow-hidden rounded-[20px] bg-apc-gold-pale lg:h-[200px]">
                      {event.coverImageUrl ? (
                        <img {...uploadedImage(event.coverImageUrl, '(min-width: 768px) 400px, 100vw')} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <img alt="" loading="lazy" src={eventIcon(event.eventType).src} className="h-[140px] object-contain" />
                      )}
                    </span>
                    <b className="mt-2.5 block font-display text-[21px] font-bold leading-[1.2] group-hover:underline">{event.title}</b>
                    <span className="text-[15px] text-muted">{event.note ?? event.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {joined && (
            <div>
              <b className="block text-balance font-display text-[24px] font-extrabold leading-[1.2] lg:text-[36px]">Vào CLB {monthLabel(joined.at)}</b>
              {(cohort || joined.department) && (
                <p className="mt-1.5">
                  {[cohort && `Thuộc ${cohort}`, joined.department && `${cohort ? 's' : 'S'}inh hoạt ở Ban ${plainDepartment(joined.department)}`].filter(Boolean).join(', ')}.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Bạn mới: dự án đang làm đứng cạnh ô năm học đầu tiên. */
function Newcomer({ projects, year }: { projects: JourneyProject[]; year: JourneyYear }) {
  const project = projects[0]
  return (
    <section className={section}>
      <Heading lead="Đang" mark="góp sức" />
      <div className={`mt-6 grid gap-6 ${project ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]' : ''}`}>
        {project && (
          <ul className="grid min-w-0 gap-6">
            {projects.map((item) => (
              <li key={item.key} data-rv>
                <ProjectCard project={item} wide />
              </li>
            ))}
          </ul>
        )}
        <div data-rv className="flex flex-col justify-center rounded-[20px] bg-soft px-[30px] py-7 [overflow-wrap:anywhere]">
          <h3 className="font-display text-[38px] font-extrabold leading-[1.1]">{yearLabel(year.year)}</h3>
          <p className="mb-2 font-extrabold text-apc-red">{year.title ?? 'Thành viên CLB'}</p>
          {project ? <p>Tham gia làm {project.title} cùng các bạn trong dự án.</p> : year.joined && <p>Vào CLB {monthLabel(year.joined.at)}.</p>}
        </div>
      </div>
    </section>
  )
}
