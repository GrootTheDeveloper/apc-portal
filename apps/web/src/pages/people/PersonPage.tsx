import { type CSSProperties, type ReactNode, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { CoverShapes } from '../../components/CoverShapes'
import { FacePhoto } from '../../components/FacePhoto'
import { Icon } from '../../components/Icon'
import { JoinStrip } from '../../components/JoinBand'
import { PersonalLinks } from '../../components/PersonalLinks'
import { Seo } from '../../components/Seo'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../hooks/useToast'
import { useSiteContext } from '../../layouts/siteData'
import { departmentLook } from '../../lib/departmentLook'
import { uploadedImage } from '../../lib/image'
import { copyText } from '../../lib/zalo'
import { NotFound } from '../NotFound'
import { cohortLabel } from '../portal/members/types'
import { Journey } from './Journey'
import { type Person, plainDepartment, roleTag } from './types'

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

const wrap = 'mx-auto w-full max-w-[1584px] px-4 md:px-8'
const heading = 'font-display text-[33px] font-extrabold leading-[1.1] tracking-[-0.015em] lg:text-[44px]'

/** Trang của một gương mặt theo mã chia sẻ (PAGE-PUB-19), cũng là nơi mã QR trên thẻ dẫn tới. Mục nào trống thì ẩn. */
export function PersonPage() {
  const { code } = useParams<{ code: string }>()
  const from = (useLocation().state as { from?: string } | null)?.from
  const back = from ? { to: from, label: 'Kết quả tìm kiếm' } : { to: '/people', label: 'Gương mặt' }
  // Mã gửi qua body POST; options phải ổn định giữa các lần render để useApi không gọi lại liên tục.
  const options = useMemo(() => ({ method: 'POST' as const, body: { code } }), [code])
  const { data: person, loading, error, reload } = useApi<Person>(code ? '/public/members/by-code' : null, options)
  const { round } = useSiteContext()
  const [failedCover, setFailedCover] = useState<string | null>(null)

  if (!code || error?.status === 404) return <NotFound />
  if (!person) {
    return (
      <main className="mx-auto w-full max-w-[1584px] px-4 py-10 md:px-8">
        <Seo title="Gương mặt APC" path={`/people/${code}`} robots="noindex, nofollow" />
        <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
          {null}
        </AsyncState>
      </main>
    )
  }

  const coverUrl = person.coverUrl
  const coverImage = (className: string) =>
    coverUrl && coverUrl !== failedCover ? <img {...uploadedImage(coverUrl, '100vw')} alt="" onError={() => setFailedCover(coverUrl)} className={`block w-full object-cover ${className}`} /> : null
  const cover = coverImage('absolute inset-0 h-full')

  return (
    <div key={code} className="max-sm:-mt-[72px] sm:contents">
      {/* Điện thoại: ai cũng một khung, dải bìa rồi tới ảnh tròn. Dải nằm trọn dưới thanh đầu trang để thấy đủ phần đã chọn. */}
      <div className="sticky top-0 z-0 bg-ink pt-[72px] sm:contents">{coverImage('aspect-[4/1] sm:hidden') ?? <CoverShapes className="aspect-[4/1] sm:hidden" />}</div>

      {/* Khung dính kết thúc sau dải mời, trước chân trang. */}
      <div className="relative z-10 flow-root sm:contents">
        <main>
          <Seo title={person.fullName} path={`/people/${code}`} robots="noindex, nofollow" />
          <Hero person={person} cover={cover} back={back} />
          <div className="flow-root bg-paper sm:contents">
            {person.journey && <Journey journey={person.journey} cohort={cohortLabel(person.cohort)} />}
            <Peers person={person} />
          </div>
        </main>
        <div className="flow-root bg-paper sm:contents">
          <JoinStrip band={{ lead: 'Bạn muốn sinh hoạt cùng tụi mình?', mark: 'Vào APC nhé.', image: 'nang_comat', width: 318, height: 420 }} round={round} />
        </div>
      </div>
    </div>
  )
}

/** Ai cũng có một vòng tròn: ảnh tách nền đứng trước vòng, ảnh thường nằm gọn trong vòng, chưa có ảnh thì linh vật mở cửa. */
function Portrait({ person }: { person: Person }) {
  const [broken, setBroken] = useState(false)
  const alt = `Ảnh của ${person.fullName}`
  if (person.avatarUrl && !person.avatarCutout) {
    return (
      <div data-rv className="my-6 aspect-square w-full max-w-[290px] self-center justify-self-center overflow-hidden rounded-full border-[7px] border-paper bg-apc-gold lg:max-w-[400px]">
        <FacePhoto src={person.avatarUrl} sizes="(min-width: 1024px) 400px, 290px" seed={person.fullName} alt={alt} eager />
      </div>
    )
  }
  const cutout = person.avatarUrl && !broken
  return (
    <div data-rv className="relative flex w-full items-end justify-center justify-self-center self-end lg:h-[452px]">
      {/* Vòng tròn bị mép dưới của phần đầu cắt bớt. */}
      <span aria-hidden className={`absolute -bottom-9 left-[4%] aspect-square w-[92%] rounded-full lg:-bottom-10 lg:left-5 lg:w-[400px] ${cutout ? 'bg-apc-gold' : 'bg-apc-blue-pale'}`} />
      {cutout ? (
        <img
          {...uploadedImage(person.avatarUrl!, '440px')}
          alt={alt}
          onError={() => setBroken(true)}
          className="relative aspect-square w-full object-contain object-bottom lg:w-[440px]"
        />
      ) : (
        <img alt="Linh vật đứng thay ảnh" src="/assets/mascot/lua_chao.webp" className="relative h-[300px] w-auto max-w-full object-contain object-bottom lg:h-[390px]" />
      )}
    </div>
  )
}

function Hero({ person, cover, back }: { person: Person; cover: ReactNode; back: { to: string; label: string } }) {
  const toast = useToast()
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
    <section className="relative bg-ink text-paper sm:overflow-hidden">
      {cover ? (
        <div className="hidden sm:contents">
          {cover}
          <span aria-hidden className="absolute inset-0 bg-ink/75" />
        </div>
      ) : (
        <img aria-hidden alt="" loading="lazy" src="/assets/mascot/manh_dam.webp" width={484} height={600} className="pointer-events-none absolute -right-10 -top-8 w-[400px] max-w-none max-md:hidden" />
      )}
      <div className={`${wrap} relative grid items-center sm:grid-cols-[minmax(0,320px)_minmax(0,1fr)] sm:gap-x-8 lg:grid-cols-[440px_minmax(0,1fr)] lg:gap-x-12`}>
        <div className="hidden sm:contents">
          <Portrait person={person} />
        </div>
        <div className={`absolute -top-10 right-4 h-[88px] w-[88px] overflow-hidden rounded-full border-4 border-ink sm:hidden ${person.avatarUrl ? 'bg-apc-gold' : 'bg-apc-blue-pale'}`}>
          <FacePhoto src={person.avatarUrl} sizes="88px" seed={person.fullName} eager />
        </div>
        {/* Điện thoại: khóa, ban và nút chia sẻ chung một hàng dưới tên. */}
        <div className="min-w-0 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2 max-sm:pb-4 max-sm:pt-1 sm:py-11">
          <Link data-back to={back.to} className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-paper hover:text-apc-gold-soft max-sm:mb-0 max-sm:mr-[104px]">
            <Icon name="arrow_back" className="text-[20px]" />
            {back.label}
          </Link>
          {(cohort || person.major) && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 max-sm:contents">
              {cohort && <span className="rounded-md bg-apc-gold px-2.5 py-px text-[15px] font-extrabold text-ink max-sm:order-2">{cohort}</span>}
              {person.major && <span className="text-[16px] font-bold max-sm:order-5 max-sm:w-full max-sm:text-[15px] max-sm:[overflow-wrap:anywhere]">Ngành {person.major.replace(/^ngành\s+/i, '')}</span>}
            </p>
          )}
          <h1 className="mb-1 mt-2 font-display text-[clamp(38px,5vw,66px)] font-extrabold leading-[1.08] tracking-[-0.015em] [overflow-wrap:anywhere] max-sm:order-1 max-sm:my-0 max-sm:w-full max-sm:text-[28px]">{person.fullName}</h1>
          <p className="inline-block rounded-lg bg-apc-red px-3 py-0.5 font-display text-[21px] font-extrabold leading-[1.35] max-sm:order-3 max-sm:min-w-0 max-sm:rounded-md max-sm:px-2.5 max-sm:py-px max-sm:text-[16px] max-sm:[overflow-wrap:anywhere] lg:text-[24px]">{roleTag(person)}</p>
          {person.quote && <p className="mt-4 font-display text-[20px] font-semibold leading-[1.35] [overflow-wrap:anywhere] max-sm:order-6 max-sm:mt-1 max-sm:w-full max-sm:text-[17.5px] lg:text-[22px]">“{person.quote}”</p>}
          <PersonalLinks compact links={person.links} pill="bg-paper/15 text-paper hover:text-paper" className="mt-4 max-sm:order-8 max-sm:mt-2.5 max-sm:w-full" />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-[18px] max-sm:contents">
            {person.skills.length > 0 && (
              <ul aria-label="Kỹ năng" className="flex min-w-0 flex-wrap gap-2 max-sm:order-7 max-sm:mt-2.5 max-sm:w-full max-sm:gap-1.5">
                {person.skills.map((skill) => (
                  <li key={skill} className="rounded-md bg-paper px-3 py-1.5 text-[15px] font-extrabold leading-snug text-[#0B4A94] [overflow-wrap:anywhere] max-sm:px-2.5 max-sm:py-1">
                    {skill}
                  </li>
                ))}
              </ul>
            )}
            <Button type="button" variant="light" aria-label="Chia sẻ trang này" className="!min-h-[46px] !text-[16px] max-sm:order-4 max-sm:ml-auto max-sm:!h-[46px] max-sm:!w-[46px] max-sm:!min-w-0 max-sm:!p-0 max-sm:!shadow-none sm:!px-5" onClick={() => void share()}>
              <Icon name="share" className="text-[21px]" />
              <span className="max-sm:hidden">Chia sẻ trang này</span>
            </Button>
          </div>
        </div>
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
    <section className="pb-10 pt-11 lg:pb-5 lg:pt-[60px]">
      <div className={wrap}>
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
