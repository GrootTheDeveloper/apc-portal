import { type CSSProperties, useState } from 'react'
import { Link } from 'react-router-dom'

import { Eyebrow } from '../../../components/Eyebrow'
import { FacePhoto } from '../../../components/FacePhoto'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useSiteText } from '../../../hooks/useSite'
import { SectionWait } from '../SectionWait'
import { useEndlessRow } from '../useEndlessRow'

type Face = {
  fullName: string
  title: string | null
  isBoard: boolean
  cohort: string | null
  major: string | null
  quote: string | null
  shareCode: string
  avatarUrl: string | null
}

/** Ban Chủ nhiệm giới thiệu khóa, ngành; các bạn khác thì câu nói của mình, chưa viết thì cũng khóa, ngành. */
function faceNote({ isBoard, cohort, major, quote }: Face) {
  const study = [cohort, major].filter(Boolean).join(', ')
  return quote && !isBoard ? `“${quote}”` : study
}

function FaceCard({ face, index, hidden = false }: { face: Face; index: number; hidden?: boolean }) {
  const note = faceNote(face)
  return (
    <Link to={`/people/${face.shareCode}`} tabIndex={hidden ? -1 : undefined} className="group flex h-full flex-col overflow-hidden rounded-[20px] text-paper">
      <span className={`block h-[190px] overflow-hidden lg:h-[clamp(190px,32vh,280px)] ${face.isBoard ? 'bg-apc-gold-pale' : 'bg-apc-blue-pale'}`}>
        <FacePhoto src={face.avatarUrl} sizes="(min-width: 1024px) 240px, 160px" seed={index} />
      </span>
      <span className="block flex-1 bg-ink px-[15px] pb-[15px] pt-3">
        <b className="block font-display text-[18px] font-bold leading-[1.12] lg:text-[21px]">{face.fullName}</b>
        {face.title && <span className="mt-0.5 block text-[15px] font-extrabold leading-snug text-apc-gold-soft">{face.title}</span>}
        {note && <span className="mt-1 line-clamp-3 text-[15px] leading-snug text-apc-blue-pale max-lg:hidden">{note}</span>}
      </span>
    </Link>
  )
}

/** Ít hơn chừng này thì một lượt không đủ lấp bề ngang, nên đứng yên. */
const LOOP_FROM = 7
const SECONDS_EACH = 4

/** Gương mặt APC: mọi thành viên đã đồng ý hiện tên, chạy vòng liên tục, kéo về phía nào cũng không hết. Chưa có ai (hoặc đang tải, lỗi) thì ẩn hẳn mục. */
export function FacesSection() {
  const t = useSiteText('home')
  const { data, loading } = useApi<{ items: Face[] }>('/public/members/featured')
  const items = data?.items ?? []
  const [paused, setPaused] = useState(false)
  const loop = items.length >= LOOP_FROM
  const row = useEndlessRow(loop)
  if (loading) return <SectionWait />
  if (items.length === 0) return null

  const cards = (hidden: boolean) =>
    items.map((face, index) => (
      <li key={`${face.shareCode}${hidden}`} aria-hidden={hidden || undefined} className={`w-[170px] shrink-0 lg:w-[240px] ${hidden ? 'faces-copy' : ''}`}>
        <FaceCard face={face} index={index} hidden={hidden} />
      </li>
    ))

  return (
    <section id="faces" className="screen flex items-center bg-paper px-4 py-[clamp(40px,8vh,96px)] md:px-8">
      <div className="mx-auto w-full min-w-0 max-w-container-max">
        <div className="flex items-end justify-between gap-6" data-rv>
          <div>
            <Eyebrow className="text-apc-blue">gương mặt apc</Eyebrow>
            <h2 className="mt-2 font-display text-[clamp(36px,min(4.4vw,8vh),68px)] font-extrabold leading-[0.98] tracking-[-0.02em]">
              {t('faces.title')} <span className="text-apc-red">{t('faces.mark')}</span>
            </h2>
          </div>
          {loop && (
            <button type="button" aria-label={paused ? 'Cho dải ảnh chạy tiếp' : 'Dừng dải ảnh'} onClick={() => setPaused(!paused)} className="faces-pause grid h-11 w-11 shrink-0 place-items-center rounded-full bg-soft text-ink hover:bg-apc-blue-pale">
              <Icon name={paused ? 'play_arrow' : 'pause'} className="text-[24px]" />
            </button>
          )}
        </div>
        <div ref={row} className="faces-window mt-5 lg:mt-7" data-rv>
          <ul className={`flex w-max ${loop ? 'faces-track' : ''} ${paused ? 'is-paused' : ''}`} style={{ '--run': `${items.length * SECONDS_EACH}s` } as CSSProperties}>
            {cards(false)}
            {loop && cards(true)}
          </ul>
        </div>
        <Link className="mt-5 inline-flex min-h-11 items-center text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep" to="/people">
          Xem mọi người →
        </Link>
      </div>
    </section>
  )
}
