import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { MascotState } from '../../../components/MascotState'
import { PersonCard } from '../../../components/PersonCard'
import { Seo } from '../../../components/Seo'
import { StickyAction } from '../../../components/StickyAction'
import { useApi } from '../../../hooks/useApi'
import { useNotices } from '../../../layouts/notices'
import { api, ApiError } from '../../../lib/api'
import { formatDate } from '../../../lib/format'
import { PROFILE_EDIT } from '../../../lib/menu'
import { LevelChoice } from '../card/LevelChoice'
import type { MyCard } from '../card/types'

const KEY = 'w-full sm:!min-h-[54px] sm:!rounded-xl sm:!text-[17px]'
/** Laptop: chữ và nút bên trái, thẻ bên phải. */
const TWO_COLUMNS = 'lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-16 lg:pt-8'
const CARD_COLUMN = 'lg:col-start-2 lg:row-span-2 lg:row-start-1'
const textLink = 'inline-flex min-h-11 items-center font-extrabold text-apc-blue underline'

/** Lời mời lên trang Gương mặt (PAGE-MEM-24): xem thẻ, chọn mức hiện, trả lời một lần; đổi ý sau này ở Quyền riêng tư. */
export function FeaturedInvitePage() {
  const card = useApi<MyCard>('/portal/me/card')
  /** câu trả lời vừa gửi ở lần mở trang này */
  const [answered, setAnswered] = useState<'YES' | 'NO' | null>(null)
  const { data } = card

  return (
    <main className="mx-auto max-w-[440px] lg:max-w-[1040px]">
      <Seo title="Lời mời lên web" robots="noindex, nofollow" path="/portal/featured-invite" />
      <AsyncState loading={card.loading} error={card.error} empty={!data} onRetry={card.reload}>
        {data &&
          (answered === 'NO' ? (
            <NoCard title="Tụi mình hiểu rồi, cảm ơn bạn" text="Bạn sẽ không có mặt trên trang Gương mặt. Khi nào đổi ý, bạn tự bật ở mục Quyền riêng tư nhé." />
          ) : data.invited ? (
            <Invite
              card={data}
              onAnswer={(yes) => {
                setAnswered(yes ? 'YES' : 'NO')
                card.reload()
              }}
            />
          ) : data.web.name ? (
            <Shown card={data} justNow={answered === 'YES'} />
          ) : (
            <NoCard title="Bạn chưa có lời mời nào" text="Nếu muốn khách ghé web thấy mình, bạn tự bật ở mục Quyền riêng tư nhé." />
          ))}
      </AsyncState>
    </main>
  )
}

const NoCard = ({ title, text }: { title: string; text: string }) => (
  <MascotState
    kind="rest"
    heading="h1"
    title={title}
    text={text}
    action={
      <Link to="/portal/privacy" className={buttonClass('outline')}>
        Mở Quyền riêng tư
      </Link>
    }
  />
)

function Invite({ card, onAnswer }: { card: MyCard; onAnswer: (yes: boolean) => void }) {
  const notices = useNotices()
  const [level, setLevel] = useState<'NAME_PHOTO' | 'FULL'>('FULL')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function answer(value: 'NAME_PHOTO' | 'FULL' | 'DECLINE') {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await api('/portal/me/featured-invite', { body: { answer: value } })
      notices.reload()
      onAnswer(value !== 'DECLINE')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa gửi được câu trả lời, bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <div className={TWO_COLUMNS}>
      <div>
        <p className="font-code text-[15px] font-bold text-apc-blue">
          <span aria-hidden className="opacity-60">
            {'// '}
          </span>
          lời mời từ ban chủ nhiệm
        </p>
        <h1 className="mt-1 font-display text-[32px] font-extrabold leading-[1.05] [text-wrap:balance]">Cho APC giới thiệu bạn trên web nhé?</h1>
        <p className="mt-3 leading-normal">Khách ghé trang Gương mặt sẽ thấy ảnh, tên và vai trò của bạn, còn MSSV, số điện thoại hay email thì không hiện.</p>
      </div>

      <div className={CARD_COLUMN}>
        <h2 className="mb-3 mt-4 font-extrabold">Thẻ của bạn sẽ như thế này</h2>
        <PersonCard fullName={card.fullName} title={card.title} line={level === 'FULL' ? card.tagline : null} avatarUrl={card.avatarUrl} className="mx-auto w-[220px] -rotate-2 [--photo:230px] lg:w-[300px] lg:[--photo:300px]" />
        {!card.avatarUrl && <p className="mt-3 text-center text-[15px] text-muted">Bạn chưa có ảnh nên một linh vật đang đứng thay. Bạn thêm ảnh ở mục Sửa hồ sơ nhé.</p>}
      </div>

      <div>
        <h2 className="mb-2 mt-6 font-extrabold">Hiển thị trên web</h2>
        <LevelChoice value={level} onChange={setLevel} disabled={pending} />
        <p className="mt-2 text-[15px] text-muted">{level === 'FULL' ? 'Khách thấy thêm khóa, ngành, câu giới thiệu, kỹ năng, link và dự án của bạn.' : 'Khách chỉ thấy tên, ảnh và vai trò của bạn.'}</p>

        <Link to={PROFILE_EDIT} className={`${textLink} mt-3`}>
          Sửa hồ sơ trước
        </Link>
        <p className="text-[15px] text-muted">Sau này nếu đổi ý, bạn có thể chỉnh lại ở Quyền riêng tư.</p>
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
            {error}
          </p>
        )}
        {/* Hàng nút dính đáy trên điện thoại cao hai nút. */}
        <div className="mt-5 max-sm:pb-12">
          <StickyAction>
            <div className="grid w-full gap-1 sm:gap-2">
              <Button type="button" className={`${KEY} sm:!shadow-[0_4px_0_#9A2A16]`} disabled={pending} onClick={() => void answer(level)}>
                <Icon name="check" className="text-[21px]" />
                {pending ? 'Đang gửi' : 'Đồng ý, hiện lên web'}
              </Button>
              <Button type="button" variant="text" disabled={pending} onClick={() => void answer('DECLINE')}>
                Không, cảm ơn
              </Button>
            </div>
          </StickyAction>
        </div>
      </div>
    </div>
  )
}

function Shown({ card, justNow }: { card: MyCard; justNow: boolean }) {
  const center = (children: ReactNode, className = '') => <p className={`text-center ${className}`}>{children}</p>
  return (
    <div className={TWO_COLUMNS}>
      <div>
        <img alt="" src="/assets/mascot/song_ok.webp" width={387} height={420} className="mx-auto h-[124px] w-auto" />
        <h1 className="mt-2 text-center font-display text-[32px] font-extrabold leading-[1.05]">
          Bạn đã có
          <br />
          mặt trên web
        </h1>
        {center(justNow ? `Từ hôm nay ${formatDate(new Date()).slice(0, 5)}, khách ghé web đã có thể thấy bạn trên trang Gương mặt.` : 'Khách ghé web đang thấy bạn trên trang Gương mặt.', 'mt-3 leading-normal')}
      </div>
      <PersonCard fullName={card.fullName} title={card.title} line={card.web.profile ? card.tagline : null} avatarUrl={card.web.photo ? card.avatarUrl : null} className={`mx-auto mt-5 w-[210px] text-center [--photo:210px] lg:w-[300px] lg:[--photo:300px] ${CARD_COLUMN}`} />
      <div>
        <div className="mt-6 grid gap-2.5">
          <Link to={`/people/${card.shareCode}`} className={buttonClass('primary', `${KEY} sm:!shadow-[0_4px_0_#9A2A16]`)}>
            <Icon name="open_in_new" className="text-[21px]" />
            Xem trang của mình
          </Link>
          <Link to={PROFILE_EDIT} className={buttonClass('outline', KEY)}>
            <Icon name="edit" className="text-[21px]" />
            Sửa thẻ
          </Link>
        </div>
        {center(
          <Link to="/portal/privacy" className={textLink}>
            Quyền riêng tư
          </Link>,
          'mt-3',
        )}
      </div>
    </div>
  )
}
