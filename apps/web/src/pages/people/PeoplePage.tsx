import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { FacePhoto } from '../../components/FacePhoto'
import { FanpageLink } from '../../components/FanpageLink'
import { Icon } from '../../components/Icon'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { useKept } from '../../hooks/useKept'
import { useSiteContext } from '../../layouts/siteData'
import { yearLabel } from '../../lib/clubYear'
import { safeHttpUrl } from '../../lib/content'
import { type DepartmentLook, departmentLook } from '../../lib/departmentLook'
import { uploadedImage } from '../../lib/image'
import { cohortLabel } from '../portal/members/types'
import { type Alumnus, breakBefore, type DepartmentFaces, type Face, numberWord, type People, plainDepartment, splitUnplaced } from './types'

const FIRST_SHOWN = 5
/** ban chưa có ai hiện thì một câu nhắn chiếm hai cột */
const EMPTY_NOTE_COLUMNS = 2
/** giá trị của `?ban=` cho nhóm cựu thành viên */
const ALUMNI = 'cuu'
const ADVISORS = 'co-van'
const ADVISOR_LOOK = { ...departmentLook('nhan-su'), image: 'song_sach', width: 300 }

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties
const study = (face: Pick<Face, 'cohort' | 'major'>) => [cohortLabel(face.cohort), face.major].filter(Boolean).join(', ')

/** Trang Gương mặt (PAGE-PUB-20): chỉ người đã đồng ý. Lọc theo ban ngay trên web, giữ ở `?ban=`. */
export function PeoplePage() {
  const people = useApi<People>('/public/members')
  const [params, setParams] = useSearchParams()
  const { data } = people
  const wanted = params.get('ban') ?? ''
  const { departments: real, unplaced } = splitUnplaced(data?.departments ?? [])
  const advisors = data?.advisors ?? []
  const filter = data && (real.some((item) => item.code === wanted) || (wanted === ALUMNI && data.alumni.length > 0) || (wanted === ADVISORS && advisors.length > 0)) ? wanted : ''

  const chips = data && [
    { code: '', label: 'Cả nhà' },
    ...(advisors.length > 0 ? [{ code: ADVISORS, label: 'Cố vấn' }] : []),
    ...real.map((item) => ({ code: item.code, label: plainDepartment(item.name) })),
    ...(data.alumni.length > 0 ? [{ code: ALUMNI, label: 'Cựu thành viên' }] : []),
  ]
  const departments = real.map((item, index) => ({ ...item, look: departmentLook(item.code, index) }))
  const advisorGroup = advisors.length > 0 ? [{ code: ADVISORS, name: 'Cố vấn', description: 'Các anh chị đi trước, giúp tụi mình khi cần hỏi.', memberCount: advisors.length, items: advisors, look: ADVISOR_LOOK }] : []
  const groupsShown = [...advisorGroup, ...departments]

  const groups = [data?.board.length && 'Ban Chủ nhiệm', advisors.length > 0 && 'Ban Cố vấn', 'thành viên các ban', data?.alumni.length && 'cựu thành viên'].filter(Boolean)
  const about = `${groups.join(', ').replace(/, (?=[^,]*$)/, ' và ')} CLB APC.`

  return (
    <main className="-mb-14">
      <Seo title="Gương mặt APC" description={about.charAt(0).toUpperCase() + about.slice(1)} path="/people" />
      <section className="relative z-[1] bg-apc-gold px-4 pb-6 pt-[22px] text-ink md:px-8 lg:min-h-[509px] lg:pb-24 lg:pt-[46px]">
        <span aria-hidden className="absolute inset-0 overflow-hidden">
          <img alt="" src="/assets/mascot/manh_vang.webp" width={560} height={522} className="absolute -right-8 -top-6 w-[250px] max-w-none lg:-top-[34px] lg:left-[min(23vw,460px)] lg:right-auto lg:w-[480px]" />
        </span>
        <div className="relative mx-auto grid w-full max-w-container-max gap-x-10 lg:grid-cols-[minmax(0,480px)_minmax(0,690px)] lg:justify-between">
          <div className="min-w-0">
            <p className="font-code text-[15px] font-bold text-[#5A3B00]">
              <span aria-hidden className="opacity-60">
                {'// '}
              </span>
              gương mặt apc
            </p>
            <h1 className="mt-1.5 font-display text-[clamp(43px,6vw,76px)] font-extrabold leading-[1.02] tracking-[-0.025em] lg:mt-2">
              Thành viên
              <br />
              <span className="mt-[0.09em] inline-block whitespace-nowrap rounded-[0.12em] bg-apc-red px-[0.15em] pb-[0.05em] text-paper">CLB APC</span>
            </h1>
            <p className="mt-3 min-h-[1.5em] text-[17px] leading-normal lg:mt-[18px] lg:text-[19px]">{data && `Hiện có ${data.memberCount} bạn ở ${numberWord(departments.length)} ban.`}</p>
            {!chips ? (
              <div aria-hidden className="mt-4 h-[100px] lg:mt-6" />
            ) : (
              <div role="group" aria-label="Lọc theo ban" className="mt-4 flex flex-wrap gap-2 pb-1 lg:mt-6">
                {chips.map((chip) => (
                  <button
                    key={chip.code}
                    type="button"
                    aria-pressed={filter === chip.code}
                    onClick={() => setParams(chip.code ? { ban: chip.code } : {}, { replace: true })}
                    className={`min-h-11 min-w-11 shrink-0 whitespace-nowrap rounded-full px-[15px] text-[15.5px] font-bold transition-colors ${filter === chip.code ? 'bg-ink text-paper' : 'bg-soft text-ink hover:bg-paper'}`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {data && data.board.length > 0 && (
            <div className="mt-6 max-lg:-mb-[72px] lg:-mb-[188px] lg:mt-0 lg:self-end">
              <h2 className="mb-3 font-display text-[24px] font-extrabold leading-none lg:text-[29px]">
                Ban Chủ nhiệm{data.boardYear ? ` ${yearLabel(data.boardYear)}` : ''}
              </h2>
              <ul className="flex gap-2.5 lg:gap-4">
                {data.board.map((face, index) => (
                  <li key={face.shareCode} data-rv className="min-w-0 max-w-[calc((100%-20px)/3)] flex-1 lg:max-w-[220px]" style={delay(index * 80)}>
                    <BoardCard face={face} index={index} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section aria-label="Các ban" className={`px-4 md:px-8 ${data && data.board.length > 0 ? 'pt-[92px] lg:pt-[150px]' : 'pt-10 lg:pt-[72px]'}`}>
        <div className="mx-auto w-full max-w-container-max">
          <AsyncState loading={people.loading} error={people.error} empty={!data} onRetry={people.reload}>
            {filter === '' && unplaced.length > 0 && (
              <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:mb-10 lg:grid-cols-6 lg:gap-4">
                {unplaced.map((face, position) => (
                  <MemberCard key={face.shareCode} face={face} look={departmentLook('chua-vao-ban', 0)} seed={position} />
                ))}
              </div>
            )}
            {data && filter !== ALUMNI && <Departments key={filter} departments={filter ? groupsShown.filter((item) => item.code === filter) : groupsShown} />}
            {data && filter === '' && (
              <figure data-rv className="mt-8 overflow-hidden rounded-[20px] bg-ink text-paper lg:mt-10">
                <img alt="Tranh 3D: ba linh vật Lửa, Nắng, Sóng nằm cạnh nhau trên một bàn phím khổng lồ giữa trời đêm" loading="lazy" {...uploadedImage('/assets/home/photos/hackathon.jpg', '100vw')} width={1200} height={800} className="h-[200px] w-full object-cover object-[50%_38%] md:h-[300px] lg:h-[380px]" />
                <figcaption className="px-4 py-3">
                  <b className="block font-display text-[22px] font-bold leading-[1.12]">Sinh hoạt hằng tuần</b>
                  Mỗi tuần tụi mình gặp nhau một buổi.
                </figcaption>
              </figure>
            )}
          </AsyncState>
        </div>
      </section>
      {data && (filter === '' || filter === ALUMNI) ? <Alumni items={data.alumni} /> : <div className="h-28" />}
    </main>
  )
}

/** "Phó Chủ nhiệm" viết gọn trên điện thoại vì ba thẻ đứng chung một hàng. */
function BoardCard({ face, index }: { face: Face; index: number }) {
  return (
    <Link to={`/people/${face.shareCode}`} className="group block h-full overflow-hidden rounded-[20px] bg-ink text-paper max-lg:rounded-2xl">
      <span className="block h-[118px] overflow-hidden md:h-[220px] lg:h-[252px]">
        <FacePhoto src={face.avatarUrl} sizes="(min-width: 1024px) 220px, 32vw" seed={index} eager />
      </span>
      <span className="block px-2.5 pb-3 pt-2 lg:px-[15px] lg:pb-[15px] lg:pt-3">
        <b className="block font-display text-[15.5px] font-bold leading-[1.12] lg:text-[20px]">{face.fullName}</b>
        {face.title && (
          <span className="mt-0.5 block text-[14px] font-extrabold leading-[1.25] text-apc-gold-soft lg:text-[15px]">
            <span className="lg:hidden">{face.title.replace('Phó Chủ nhiệm', 'Phó CN')}</span>
            <span className="max-lg:hidden">{face.title}</span>
          </span>
        )}
        {study(face) && <span className="mt-1 block text-[15px] text-apc-blue-pale max-lg:hidden">{study(face)}</span>}
      </span>
    </Link>
  )
}

type StyledDepartment = DepartmentFaces & { look: DepartmentLook }

function Departments({ departments }: { departments: StyledDepartment[] }) {
  // Cả nhà: mỗi ban một hàng, bấm mới mở hết. Đã lọc còn một ban thì mở sẵn.
  const [expanded, setExpanded] = useKept<readonly string[]>('ban đang mở', departments.length === 1 ? departments.map((item) => item.code) : [])
  // Từ hai ban chưa có ai lên web trở lên thì gom vào một khung cuối lưới.
  const empty = departments.filter((item) => item.items.length === 0)
  const grouped = empty.length > 1 ? empty : []
  const shown = departments.filter((item) => !grouped.includes(item)).map((item) => ({ ...item, faces: expanded.includes(item.code) ? item.items : item.items.slice(0, FIRST_SHOWN) }))
  const breaks = breakBefore(shown.map((item) => 1 + (item.faces.length || (item.memberCount > 0 ? EMPTY_NOTE_COLUMNS : 0))))
  const toggle = (code: string) => setExpanded((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]))

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-3 md:grid-cols-3 lg:grid-cols-6 lg:gap-x-4 lg:gap-y-10">
      {shown.map((department, index) => {
        const isOpen = expanded.includes(department.code)
        const more = department.items.length > FIRST_SHOWN
        const label = isOpen ? 'Thu gọn' : `Xem cả ${department.items.length} bạn`
        return (
          <div key={department.code} role="group" aria-label={`Ban ${plainDepartment(department.name)}`} className="contents">
            <div
              data-rv
              className={`relative col-span-full flex min-h-[104px] flex-col rounded-[20px] py-3.5 pl-4 pr-[120px] lg:col-span-1 lg:min-h-[262px] lg:justify-end lg:px-4 lg:py-[18px] ${department.look.tile} ${index > 0 ? 'max-lg:mt-2.5' : ''} ${breaks.has(index) ? 'lg:col-start-1' : ''}`}
            >
              <img
                alt=""
                loading={index === 0 ? 'eager' : 'lazy'}
                src={`/assets/mascot/${department.look.image}.webp`}
                width={department.look.width}
                height={380}
                className="absolute bottom-0 right-2 h-[92px] w-auto max-w-[106px] object-contain object-bottom lg:-top-6 lg:bottom-auto lg:left-1/2 lg:right-auto lg:h-[156px] lg:max-w-[min(178px,94%)] lg:-translate-x-1/2"
              />
              <h2 className="font-display text-[24px] font-extrabold leading-none lg:text-[clamp(22px,2vw,29px)]">
                Ban <br className="max-lg:hidden" />
                {plainDepartment(department.name)}
              </h2>
              {department.description && <p className="mt-1.5 text-[15px] leading-[1.35] lg:hidden">{department.description}</p>}
              {more ? (
                <button type="button" aria-expanded={isOpen} onClick={() => toggle(department.code)} className="mt-1.5 inline-flex min-h-11 items-center gap-1.5 self-start text-left font-extrabold underline underline-offset-[3px] max-lg:hidden">
                  {label}
                  <Icon name={isOpen ? 'arrow_upward' : 'arrow_forward'} className="text-[19px]" />
                </button>
              ) : (
                <p className="mt-2 font-extrabold max-lg:hidden">{department.memberCount} bạn</p>
              )}
            </div>
            {department.faces.map((face, position) => (
              <MemberCard key={face.shareCode} face={face} look={department.look} seed={index * 3 + position} />
            ))}
            {department.faces.length === 0 && department.memberCount > 0 && (
              <p className="col-span-full rounded-[20px] bg-soft p-4 text-muted lg:col-span-2">Các bạn trong ban chưa lên web, hẹn gặp bạn ở buổi sinh hoạt.</p>
            )}
            {more && (
              <button type="button" aria-expanded={isOpen} onClick={() => toggle(department.code)} className="grid min-h-[120px] place-content-center justify-items-center gap-2 rounded-[20px] bg-apc-gold p-3 font-display text-[18px] font-bold text-ink lg:hidden">
                {label}
                <Icon name={isOpen ? 'arrow_upward' : 'arrow_forward'} className="text-[24px]" />
              </button>
            )}
          </div>
        )
      })}
      {grouped.length > 0 && (
        <div className="col-span-full rounded-[20px] bg-soft p-4">
          <ul className="flex flex-wrap gap-2">
            {grouped.map((department) => (
              <li key={department.code} className={`rounded-full px-4 py-1.5 font-display font-bold ${department.look.tile}`}>
                Ban {plainDepartment(department.name)}
              </li>
            ))}
          </ul>
          {grouped.some((department) => department.memberCount > 0) && <p className="mt-2.5 text-muted">Các bạn ở những ban này chưa lên web, hẹn gặp bạn ở buổi sinh hoạt.</p>}
        </div>
      )}
    </div>
  )
}

function MemberCard({ face, look, seed }: { face: Face; look: DepartmentLook; seed: number }) {
  const line = [face.title, cohortLabel(face.cohort)].filter(Boolean).join(', ')
  const note = face.quote ? `“${face.quote}”` : face.work
  return (
    <Link to={`/people/${face.shareCode}`} data-rv className={`group flex min-w-0 flex-col overflow-hidden rounded-[20px] text-ink ${look.card}`}>
      <span className="block h-[150px] shrink-0 overflow-hidden lg:h-[170px]">
        <FacePhoto src={face.avatarUrl} sizes="(min-width: 1024px) 230px, 46vw" seed={seed} />
      </span>
      <span className="block px-3.5 pb-4 pt-2.5 leading-[1.32] lg:px-[15px]">
        <b className="block font-display text-[17px] font-bold leading-[1.18] [overflow-wrap:anywhere] lg:text-[18px]">{face.fullName}</b>
        {line && <span className={`mt-0.5 block text-[14.5px] font-extrabold ${look.accent}`}>{line}</span>}
        {note && <span className="mt-1 line-clamp-4 text-[14.5px] max-lg:hidden">{note}</span>}
      </span>
    </Link>
  )
}

const ALUMNI_TONES = ['bg-apc-blue-pale', 'bg-apc-gold-pale', 'bg-apc-red-pale']

function Alumni({ items }: { items: Alumnus[] }) {
  const fanpage = safeHttpUrl(useSiteContext().about.data?.fanpage)
  return (
    <section className="mt-12 bg-soft px-4 pb-28 pt-10 md:px-8 lg:mt-[72px] lg:pt-[60px]">
      <div className="mx-auto w-full max-w-container-max">
        <div className="flex flex-wrap items-end justify-between gap-x-6">
          <h2 data-rv className="font-display text-[31px] font-extrabold leading-[1.05] tracking-[-0.02em] lg:text-[44px]">
            Cựu <span className="text-apc-red max-lg:block">thành viên</span>
          </h2>
          <YearsLink className="max-lg:hidden" />
        </div>
        {items.length > 0 ? (
          <ul className="mt-5 grid gap-3 md:grid-cols-2 lg:mt-6 lg:grid-cols-3 lg:gap-[18px]">
            {items.map((item, index) => (
              <li key={item.shareCode ?? item.avatarUrl ?? item.fullName} data-rv style={delay((index % 3) * 80)}>
                <AlumnusCard item={item} index={index} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-[17px] text-muted">Hiện chưa có ai, vì tụi mình chỉ đăng những anh chị đã đồng ý.</p>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="flex items-center gap-2 text-muted">
            <Icon name="verified_user" className="text-[22px] text-apc-blue" />
            Tên và ảnh chỉ hiện khi bạn ấy đồng ý.
          </p>
          <p className="font-bold">
            Từng ở GDSC-UMT hay APC mà chưa có tên?{' '}
            <FanpageLink url={fanpage} className="font-extrabold text-apc-blue underline">
              Nhắn tụi mình
            </FanpageLink>
          </p>
        </div>
        <YearsLink className="lg:hidden" />
      </div>
    </section>
  )
}

const YearsLink = ({ className }: { className: string }) => (
  <Link to="/about/years" className={`inline-flex min-h-11 items-center text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep ${className}`}>
    APC qua các năm →
  </Link>
)

function AlumnusCard({ item, index }: { item: Alumnus; index: number }) {
  const link = safeHttpUrl(item.link)
  const name = 'relative font-display text-[23px] font-bold leading-[1.12] after:absolute after:-inset-x-2 after:-inset-y-1'
  return (
    <article className="group grid h-full min-h-[150px] grid-cols-[minmax(0,38%)_minmax(0,1fr)] overflow-hidden rounded-[20px] bg-ink text-paper">
      <div className={`overflow-hidden ${ALUMNI_TONES[index % ALUMNI_TONES.length]}`}>
        <FacePhoto src={item.avatarUrl} sizes="190px" seed={index + 5} />
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-1 px-[18px] py-4 leading-[1.35]">
        <h3>
          {item.shareCode ? (
            <Link to={`/people/${item.shareCode}`} className={`${name} hover:underline`}>
              {item.fullName}
            </Link>
          ) : link ? (
            <a href={link} target="_blank" rel="noreferrer" className={`${name} hover:underline`}>
              {item.fullName}
              <span className="sr-only"> (mở tab mới)</span>
            </a>
          ) : (
            <span className={name}>{item.fullName}</span>
          )}
        </h3>
        {item.title && <p className="font-extrabold text-apc-gold-soft">{item.title}</p>}
        {item.currentJob && <p>Giờ là {item.currentJob.charAt(0).toLowerCase() + item.currentJob.slice(1)}</p>}
        {item.quote && <p className="font-bold">“{item.quote}”</p>}
        {study(item) && <p className="text-[15px] text-apc-blue-pale">{study(item)}</p>}
      </div>
    </article>
  )
}
