import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FacePhoto } from '../../../components/FacePhoto'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { PROFILE_EDIT } from '../../../lib/menu'
import { copyText } from '../../../lib/zalo'
import { shortName } from '../feed/text'
import { cohortLabel } from '../members/types'
import { exportCardPng, MARK_PIECES } from './exportCard'
import type { MyCard } from './types'

// Khung portal làm phẳng nút; nút chính của trang này là phím bấm nên ép lại.
const KEY_PRIMARY = 'max-sm:!min-h-[52px] sm:!min-h-[50px] sm:!rounded-xl sm:!px-5 sm:!text-[17px] sm:!shadow-[0_4px_0_#9A2A16]'
const KEY_OUTLINE = 'sm:!min-h-[50px] sm:!rounded-xl'
const FACE = 'w-full overflow-hidden rounded-3xl text-paper sm:h-[560px]'

const shortUrl = (url: string) => url.replace(/^https?:\/\//, '')

/** Thẻ thành viên của mình (PAGE-MEM-19): mặt mã QR, mặt ảnh, tải về, đổi mã chia sẻ. */
export function PortalCardPage() {
  const loaded = useApi<MyCard>('/portal/me/card')
  const [rotated, setRotated] = useState<MyCard | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState(false)
  const card = rotated ?? loaded.data
  const onWeb = !!card?.shareUrl
  // Chưa có ảnh lẫn mã QR thì thẻ chưa có gì để tải.
  const canDownload = onWeb || !!card?.avatarUrl

  const download = async () => {
    if (!card || downloading) return
    setDownloading(true)
    setDownloadError(false)
    try {
      const url = URL.createObjectURL(await exportCardPng(card))
      const link = document.createElement('a')
      link.href = url
      link.download = 'the-thanh-vien-apc.png'
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setDownloadError(true)
    } finally {
      setDownloading(false)
    }
  }

  // Chưa có ảnh thì nút đỏ của màn là Thêm ảnh.
  const downloadButton = (
    <Button type="button" variant={card?.avatarUrl ? 'primary' : 'outline'} className={card?.avatarUrl ? KEY_PRIMARY : KEY_OUTLINE} disabled={downloading} onClick={() => void download()}>
      <Icon name="download" className="text-[21px]" />
      {downloading ? 'Đang tạo ảnh' : 'Tải thẻ về'}
    </Button>
  )
  const photoLink = (
    <Link className={buttonClass('outline', KEY_OUTLINE)} to={PROFILE_EDIT}>
      <Icon name="photo_camera" className="text-[21px]" />
      Đổi ảnh
    </Link>
  )
  const failed = downloadError && (
    <p role="alert" className="mt-2 rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
      Tụi mình chưa tạo được ảnh thẻ, bạn thử lại giúp nhé.
    </p>
  )

  return (
    <main>
      <Seo title="Thẻ của tôi" robots="noindex, nofollow" path="/portal/card" />
      <h1 className="mb-2.5 font-display text-[29px] font-extrabold leading-[1.05] lg:sr-only">Thẻ của tôi</h1>
      <AsyncState loading={loaded.loading} skeleton="cards" error={loaded.error} empty={false} onRetry={loaded.reload}>
        {card && (
          <div className="grid items-start gap-x-6 sm:grid-cols-2 lg:grid-cols-[minmax(0,380px)_minmax(0,380px)_minmax(280px,1fr)]">
            {/* Chưa có mã QR thì điện thoại đưa mặt ảnh lên đầu. */}
            <div className={`min-w-0 ${onWeb ? '' : 'max-sm:order-1 max-sm:mt-3'}`}>
              {card.shareUrl && card.qrSvg ? <CardBack name={shortName(card.fullName)} shareUrl={card.shareUrl} qrSvg={card.qrSvg} /> : <AskForQr invited={card.invited} />}
              {canDownload && (
                <div className="mt-3 grid sm:hidden">
                  {downloadButton}
                  {failed}
                </div>
              )}
            </div>
            <div className={`min-w-0 ${onWeb ? 'max-sm:mt-6' : ''}`}>
              <h2 className={`mb-2 font-extrabold ${onWeb ? 'sm:sr-only' : 'sr-only'}`}>Mặt ảnh</h2>
              <CardFront card={card} />
              {card.avatarUrl && <div className="mt-3 grid sm:hidden">{photoLink}</div>}
            </div>
            <aside className="min-w-0 max-lg:mt-6 max-sm:order-2 max-sm:mt-3 sm:max-lg:col-span-2">
              <p className="font-code text-[15px] font-bold text-apc-blue max-lg:hidden">
                <span aria-hidden className="opacity-60">
                  {'// '}
                </span>
                thẻ của tôi
              </p>
              <p aria-hidden className="mb-3 mt-1 font-display text-[clamp(32px,3.4vw,44px)] font-extrabold leading-[1.05] max-lg:hidden">
                Thẻ thành viên APC
              </p>
              <div className="max-sm:hidden">
                <Note title="Dùng như danh thiếp">Khi có người quét mã ở mặt sau thẻ, trang Gương mặt của bạn sẽ hiện ra.</Note>
                <Note title="Bạn chọn thông tin hiển thị">
                  Trang chỉ hiển thị khi bạn bật lên. {onWeb ? 'Hiện tại trang đang mở và không hiện MSSV hay số điện thoại của bạn.' : 'Hiện tại trang đang ẩn nên thẻ chưa có mã QR.'}
                </Note>
                {canDownload && (
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    {downloadButton}
                    {card.avatarUrl && photoLink}
                  </div>
                )}
                {failed}
                {canDownload && <p className="mt-3.5 text-[15px] text-muted">Khi tải về, bạn sẽ nhận một ảnh gồm {onWeb ? 'cả hai mặt thẻ' : 'mặt ảnh của thẻ'} để đăng lên mạng xã hội.</p>}
              </div>
              {onWeb && (
                <p className="text-center text-[15.5px] sm:hidden">
                  Trang Gương mặt của bạn đang hiển thị. <PrivacyLink>Quyền riêng tư</PrivacyLink>
                </p>
              )}
              <div className="mt-4 grid gap-1 text-[15.5px] max-sm:mt-1 max-sm:text-center">
                {onWeb && (
                  <p>
                    Bạn lo đường dẫn bị lộ hay thẻ bị in nhầm?{' '}
                    <button type="button" className="tap min-h-8 font-extrabold text-apc-blue underline" onClick={() => setConfirming(true)}>
                      Đổi mã chia sẻ
                    </button>
                  </p>
                )}
                <p className="max-sm:hidden">
                  {onWeb ? 'Bạn muốn ẩn trang?' : 'Bạn muốn mở trang?'} <PrivacyLink>Vào Quyền riêng tư</PrivacyLink>
                </p>
              </div>
            </aside>
          </div>
        )}
      </AsyncState>
      <ConfirmDialog
        open={confirming}
        title="Đổi mã chia sẻ?"
        description="Link và mã QR cũ sẽ không mở được trang của bạn nữa. Thẻ đã in hay đã gửi cho ai thì bạn cần gửi lại bản mới."
        confirmLabel="Đổi mã"
        reason="none"
        onClose={() => setConfirming(false)}
        onConfirm={async () => setRotated(await api<MyCard>('/portal/me/card/rotate', { method: 'POST' }))}
      />
    </main>
  )
}

const PrivacyLink = ({ children }: { children: ReactNode }) => (
  <Link to="/portal/privacy" className="font-extrabold text-apc-blue underline">
    {children}
  </Link>
)

const Note = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-t-2 border-ink py-3.5">
    <h2 className="font-display text-[20px] font-bold leading-[1.12]">{title}</h2>
    <p className="mt-0.5 text-muted">{children}</p>
  </section>
)

/** Mặt mã QR dẫn tới trang Gương mặt của mình. */
function CardBack({ name, shareUrl, qrSvg }: { name: string; shareUrl: string; qrSvg: string }) {
  const toast = useToast()
  return (
    <article aria-label="Mặt sau thẻ thành viên" className={`${FACE} flex min-h-[430px] flex-col items-center justify-between gap-2 bg-apc-blue p-[22px] text-center`}>
      <p className="self-start font-code text-[14.5px] font-bold text-apc-gold-pale">{'// quét để gặp mình'}</p>
      <div className="w-[226px] rounded-[22px] bg-paper p-[18px] sm:w-[286px] sm:max-w-full">
        <img alt="Mã QR tới trang Gương mặt của bạn" className="block aspect-square w-full [image-rendering:pixelated]" src={`data:image/svg+xml;utf8,${encodeURIComponent(qrSvg)}`} />
      </div>
      <div>
        <p className="font-display text-[23px] font-bold leading-[1.12]">Gương mặt APC của {name}</p>
        <p className="mt-1 text-[15px]">Trang chỉ hiển thị những thông tin bạn cho phép</p>
      </div>
      <div className="flex w-full items-center gap-2 rounded-xl bg-ink/25 p-1.5 pl-3.5">
        <span className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-left font-code text-[14px] font-bold">{shortUrl(shareUrl)}</span>
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[9px] bg-paper px-3 text-[15px] font-extrabold text-ink hover:bg-apc-blue-pale focus-visible:outline-paper"
          onClick={() => void copyText(shareUrl).then((copied) => toast(copied ? 'Đã sao chép link trang của bạn' : `Trình duyệt chưa cho chép, link của bạn là ${shortUrl(shareUrl)}`))}
        >
          <Icon name="content_copy" className="text-[19px]" />
          Sao chép
        </button>
      </div>
    </article>
  )
}

/** Trang Gương mặt đang ẩn thì chưa có mã QR: mời mở trang trước. */
const AskForQr = ({ invited }: { invited: boolean }) => (
  <section className="flex w-full flex-col items-center justify-center rounded-3xl bg-apc-blue px-[18px] py-[18px] text-center text-paper sm:h-[560px]">
    <span aria-hidden className="grid h-24 w-24 place-items-center rounded-2xl border-[3px] border-dashed border-paper/60 text-apc-blue-pale">
      <Icon name="qr_code_2" className="text-[58px]" />
    </span>
    <h2 className="mt-2.5 font-display text-[22px] font-bold leading-[1.15]">Bạn muốn thêm mã QR vào thẻ?</h2>
    <p className="mt-1 max-w-[320px]">Để có mã QR trên thẻ, bạn cho phép APC giới thiệu bạn trên web công khai nhé.</p>
    <Link to={invited ? '/portal/featured-invite' : '/portal/privacy'} className={buttonClass('light', 'mt-3.5 w-full max-w-[320px] !min-h-[50px] !rounded-xl')}>
      <Icon name="visibility" className="text-[20px]" />
      Xem trước
    </Link>
  </section>
)

/** Mặt ảnh: ảnh tràn, tên, vai, khóa. Không có MSSV vì ảnh này được đăng lên mạng. */
function CardFront({ card }: { card: MyCard }) {
  return (
    <article aria-label={`Thẻ thành viên ${card.fullName}`} className={`${FACE} relative flex flex-col bg-ink ${card.avatarUrl ? 'max-sm:h-[500px]' : ''}`}>
      <div className="min-h-0 flex-1">
        {card.avatarUrl ? (
          <FacePhoto key={card.avatarUrl} src={card.avatarUrl} sizes="380px" seed={card.fullName} alt={`Ảnh chân dung ${card.fullName}`} eager />
        ) : (
          <div className="grid h-full place-items-center pt-[62px] sm:pt-10">
            <PersonAvatar name={card.fullName} size={140} className="!bg-apc-gold !text-[88px] !font-extrabold !text-ink" />
          </div>
        )}
      </div>
      <p className="absolute left-3.5 top-3.5 flex items-center gap-2 rounded-[10px] bg-paper px-2 py-1.5 font-code text-[14px] font-bold text-ink">
        <span aria-hidden className="mark-stack w-[22px]">
          {MARK_PIECES.map((src) => (
            <img key={src} alt="" src={src} />
          ))}
        </span>
        APC · UMT
      </p>
      <p className="absolute right-3.5 top-3.5 rounded-full bg-apc-gold px-3 py-1 font-code text-[14px] font-bold text-ink">{yearLabel(schoolYearOf(new Date()))}</p>
      <div className="min-h-[134px] bg-ink px-[22px] pb-5 pt-4">
        <p className="font-display text-[clamp(25px,7vw,31px)] font-bold leading-[1.1] [overflow-wrap:anywhere]">{card.fullName}</p>
        {card.title && <p className="mt-0.5 font-extrabold text-apc-gold-soft">{card.title}</p>}
        {cohortLabel(card.cohort) && <p className="text-apc-blue-pale">{cohortLabel(card.cohort)}</p>}
        {!card.avatarUrl && (
          <Link to={PROFILE_EDIT} className={buttonClass('primary', 'mt-3.5 w-full !min-h-[50px] !rounded-xl')}>
            <Icon name="add_a_photo" className="text-[21px]" />
            Thêm ảnh
          </Link>
        )}
      </div>
    </article>
  )
}
