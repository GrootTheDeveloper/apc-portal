import { type ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { PROFILE_EDIT } from '../../../lib/menu'
import { canSave, saveFile } from '../../../lib/saveFile'
import { copyText } from '../../../lib/zalo'
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from './exportCard'
import type { MyCard } from './types'

// Khung portal làm phẳng nút; nút chính của trang này là phím bấm nên ép lại.
const KEY_PRIMARY = 'max-sm:!min-h-[52px] sm:!min-h-[50px] sm:!rounded-xl sm:!px-5 sm:!text-[17px] sm:!shadow-[0_4px_0_#9A2A16]'
const KEY_OUTLINE = '!min-h-[50px] !rounded-xl'

const SIDES = [
  { value: 'front', label: 'Mặt trước', file: 'the-thanh-vien-apc.png' },
  { value: 'back', label: 'Mặt sau', file: 'the-thanh-vien-apc-mat-sau.png' },
] as const

const shortUrl = (url: string) => url.replace(/^https?:\/\//, '')

/** Thẻ thành viên của mình (PAGE-MEM-19): xem thẻ, tải về, đổi mã chia sẻ. */
export function PortalCardPage() {
  const loaded = useApi<MyCard>('/portal/me/card')
  const [rotated, setRotated] = useState<MyCard | null>(null)
  const [confirming, setConfirming] = useState(false)
  const card = rotated ?? loaded.data
  const { pictures, failed, redraw } = usePictures(card)
  const [side, setSide] = useState<(typeof SIDES)[number]>(SIDES[0])
  const picture = pictures?.[side.value]
  const onWeb = !!card?.shareUrl
  const hasPhoto = !!card?.avatarUrl

  return (
    <main>
      <Seo title="Thẻ của tôi" robots="noindex, nofollow" path="/portal/card" />
      <h1 className="portal-title">Thẻ của tôi</h1>
      <AsyncState loading={loaded.loading} error={loaded.error} empty={false} onRetry={loaded.reload}>
        {card && (
          <div className="grid items-start gap-6 md:grid-cols-[minmax(0,440px)_minmax(280px,1fr)] lg:gap-10">
            <article aria-label={`Thẻ thành viên ${card.fullName}`}>
              <div role="group" aria-label="Chọn mặt thẻ" className="mb-3 flex gap-2">
                {SIDES.map((item) => (
                  <button key={item.value} type="button" aria-pressed={side === item} className={pillClass(side === item)} onClick={() => setSide(item)}>
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="aspect-[4/5] w-full overflow-hidden rounded-3xl bg-soft">
                {picture && <img alt={`${side.label} thẻ của ${card.fullName}${onWeb && side.value === 'front' ? ', có mã QR tới trang Gương mặt' : ''}`} src={picture.url} width={CARD_WIDTH} height={CARD_HEIGHT} className="block h-full w-full" />}
                {failed && (
                  <div role="alert" className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center font-bold">
                    Tụi mình chưa tạo được ảnh thẻ, bạn thử lại giúp nhé.
                    <Button type="button" variant="outline" className={KEY_OUTLINE} onClick={redraw}>
                      Thử lại
                    </Button>
                  </div>
                )}
              </div>
            </article>
            <div className="min-w-0 md:pt-[56px]">
              <div className="flex flex-wrap gap-2.5 max-sm:grid">
                {/* Chưa có ảnh thì nút đỏ của màn là Thêm ảnh. */}
                {!hasPhoto && (
                  <Link className={buttonClass('primary', KEY_PRIMARY)} to={PROFILE_EDIT}>
                    <Icon name="add_a_photo" className="text-[21px]" />
                    Thêm ảnh
                  </Link>
                )}
                <Button type="button" variant={hasPhoto ? 'primary' : 'outline'} className={hasPhoto ? KEY_PRIMARY : KEY_OUTLINE} disabled={!picture} onClick={() => picture && canSave() && saveFile(picture.blob, side.file)}>
                  <Icon name="download" className="text-[21px]" />
                  {side.value === 'front' ? 'Tải mặt trước' : 'Tải mặt sau'}
                </Button>
                {hasPhoto && (
                  <Link className={buttonClass('outline', KEY_OUTLINE)} to={PROFILE_EDIT}>
                    <Icon name="photo_camera" className="text-[21px]" />
                    Đổi ảnh
                  </Link>
                )}
              </div>
              {card.shareUrl ? <ShareLink url={card.shareUrl} /> : <AskForQr invited={card.invited} />}
              <div className="mt-6">
                {onWeb && <Note title="Dùng như danh thiếp">Khi có người quét mã trên thẻ, trang Gương mặt của bạn sẽ hiện ra.</Note>}
                <Note title="Bạn chọn thông tin hiển thị">
                  {onWeb ? 'Trang Gương mặt của bạn đang mở và không hiện MSSV hay số điện thoại.' : 'Trang Gương mặt của bạn đang ẩn nên thẻ chưa có mã QR.'} <PrivacyLink>Vào Quyền riêng tư</PrivacyLink>
                </Note>
                {onWeb && (
                  <Note title="Bạn lo thẻ bị in nhầm hay lộ đường dẫn?">
                    <button type="button" className="tap min-h-8 font-extrabold text-apc-blue underline" onClick={() => setConfirming(true)}>
                      Đổi mã chia sẻ
                    </button>
                  </Note>
                )}
              </div>
            </div>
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

type Picture = { blob: Blob; url: string }

/** Vẽ hai mặt thẻ thành ảnh; trang và tệp tải về dùng chung. */
function usePictures(card: MyCard | null | undefined) {
  const [pictures, setPictures] = useState<{ front: Picture; back: Picture } | null>(null)
  const [failed, setFailed] = useState(false)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!card) return
    const urls: string[] = []
    let gone = false
    const keep = (blob: Blob): Picture => {
      const url = URL.createObjectURL(blob)
      urls.push(url)
      return { blob, url }
    }
    drawCard(card).then(
      ({ front, back }) => !gone && setPictures({ front: keep(front), back: keep(back) }),
      () => !gone && setFailed(true),
    )
    return () => {
      gone = true
      setPictures(null)
      setFailed(false)
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [card, turn])
  return { pictures, failed, redraw: () => setTurn((value) => value + 1) }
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

/** Đường dẫn trang Gương mặt, cùng nơi với mã QR trên thẻ. */
function ShareLink({ url }: { url: string }) {
  const toast = useToast()
  return (
    <div className="mt-5 flex items-center gap-2 rounded-xl bg-soft p-1.5 pl-3.5">
      <span className="min-w-0 flex-1 truncate font-code text-[14px] font-bold">{shortUrl(url)}</span>
      <button
        type="button"
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[9px] bg-paper px-3 text-[15px] font-extrabold text-ink hover:bg-apc-blue-pale"
        onClick={() => void copyText(url).then((copied) => toast(copied ? 'Đã sao chép link trang của bạn' : `Trình duyệt chưa cho chép, link của bạn là ${shortUrl(url)}`))}
      >
        <Icon name="content_copy" className="text-[19px]" />
        Sao chép
      </button>
    </div>
  )
}

/** Trang Gương mặt đang ẩn thì chưa có mã QR: mời mở trang trước. */
const AskForQr = ({ invited }: { invited: boolean }) => (
  <section className="mt-5 rounded-[20px] bg-apc-blue p-5 text-paper">
    <h2 className="font-display text-[22px] font-bold leading-[1.15]">Bạn muốn thêm mã QR vào thẻ?</h2>
    <p className="mt-1">Để có mã QR trên thẻ, bạn cho phép APC giới thiệu bạn trên web công khai nhé.</p>
    <Link to={invited ? '/portal/featured-invite' : '/portal/privacy'} className={buttonClass('light', 'mt-3.5 !min-h-[50px] !rounded-xl')}>
      <Icon name="visibility" className="text-[20px]" />
      Xem trước
    </Link>
  </section>
)
