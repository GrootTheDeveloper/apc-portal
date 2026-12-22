import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { MemberPoster } from '../../../components/MemberPoster'
import { MARK_PIECES } from '../../../components/posterData'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { api } from '../../../lib/api'
import { exportCardPng } from './exportCard'

type Card = {
  fullName: string
  studentId: string | null
  department: string | null
  cohort: string | null
  avatarUrl: string | null
  shareUrl: string
  qrSvg: string
}

const STEPS = [
  { title: 'Quét QR là vào hồ sơ công khai', text: 'Thẻ là danh thiếp: đưa cho người khác quét để xem hồ sơ của bạn.' },
  { title: 'Bạn quyết định hiện gì', text: 'Tên, ảnh, kỹ năng chỉ hiện khi bạn bật trong ', link: true },
  { title: 'Tải thẻ về', text: 'Xuất thành ảnh để đăng mạng xã hội hoặc làm ảnh nền.' },
]

// Khung portal làm phẳng nút (.portal-area .btn); trang này theo đúng kiểu phím bấm của thiết kế nên ép lại.
const KEY_PRIMARY = 'mb-[5px] !min-h-12 !rounded-xl !px-5 !text-[17px] !shadow-[0_5px_0_#9A2A16] active:!shadow-[0_1px_0_#9A2A16]'
const KEY_OUTLINE =
  'mb-[5px] !min-h-12 !rounded-xl !px-5 !text-[17px] !shadow-[inset_0_0_0_2px_#081F3D,0_5px_0_#081F3D] active:!shadow-[inset_0_0_0_2px_#081F3D,0_1px_0_#081F3D]'

const Logo = ({ width, height }: { width: number; height: number }) => (
  <span aria-hidden style={{ width, height }} className="relative block flex-none">
    {MARK_PIECES.map((src) => (
      <img key={src} alt="" src={src} className="absolute inset-0 h-full w-full" />
    ))}
  </span>
)

/** Mặt sau 400×600: QR dẫn tới hồ sơ công khai và đường dẫn rút gọn. */
function CardBack({ card }: { card: Card }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(card.shareUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <article
      aria-label="Mặt sau thẻ thành viên"
      className="relative box-border flex h-[600px] w-[400px] max-w-full flex-none flex-col justify-between overflow-hidden rounded-[24px] bg-soft p-7 text-ink"
    >
      <div className="flex items-center justify-between">
        <p className="font-code text-[14px] font-bold text-apc-blue">{'// chia sẻ hồ sơ'}</p>
        <Logo width={30} height={37} />
      </div>
      <div className="text-center">
        <div className="mx-auto w-[268px] max-w-full rounded-[20px] bg-paper p-3">
          <img
            alt="Mã QR tới hồ sơ công khai của bạn"
            className="block aspect-square w-full"
            src={`data:image/svg+xml;utf8,${encodeURIComponent(card.qrSvg)}`}
          />
        </div>
        <p className="mt-4 font-display text-[26px] font-extrabold leading-[1.1]">Quét để xem hồ sơ của mình</p>
        <p className="mt-1.5 text-[15px] text-muted">Mở trang công khai của bạn trên APC. Chỉ hiện những gì bạn cho phép.</p>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-xl bg-paper px-4 py-3">
        <span className="min-w-0 font-code text-[13px] font-bold [overflow-wrap:anywhere]">{card.shareUrl.replace(/^https?:\/\//, '')}</span>
        <button type="button" className="whitespace-nowrap font-code text-[13px] font-bold text-apc-blue underline" onClick={() => void copy()}>
          {copied ? 'Đã sao chép' : 'Sao chép'}
        </button>
      </div>
    </article>
  )
}

/** Thẻ thành viên của chính mình: mặt trước, mặt sau (QR), hướng dẫn, tải thẻ, đổi mã chia sẻ. */
export function PortalCardPage() {
  const loaded = useApi<Card>('/portal/me/card')
  const [rotated, setRotated] = useState<Card | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState(false)
  const card = rotated ?? loaded.data

  const download = async () => {
    if (!card) return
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

  return (
    <main>
      <Seo title="Thẻ thành viên — APC Portal" robots="noindex, nofollow" path="/portal/card" />
      <AsyncState loading={loaded.loading} error={loaded.error} empty={false} onRetry={loaded.reload}>
        {card && (
          <div className="flex flex-wrap items-start justify-center gap-8">
            <div className="w-[400px] max-w-full flex-none">
              <MemberPoster
                fullName={card.fullName}
                department={card.department}
                cohort={card.cohort}
                studentId={card.studentId}
                avatarUrl={card.avatarUrl}
              />
            </div>
            <CardBack card={card} />
            <aside className="min-w-0 max-w-[420px] flex-[1_1_300px]">
              <p className="font-code text-[15px] font-bold text-apc-blue">{'// thẻ của tôi'}</p>
              <h1 className="mt-1.5 font-display text-[36px] font-extrabold leading-[1.05]">Thẻ thành viên APC</h1>
              <ul className="mt-3.5">
                {STEPS.map((step) => (
                  <li key={step.title} className="border-b-2 border-ink py-3">
                    <p className="font-extrabold">{step.title}</p>
                    <p className="mt-0.5 text-[15px] text-muted">
                      {step.text}
                      {step.link && (
                        <Link className="font-bold text-apc-blue underline" to="/portal/privacy">
                          Quyền riêng tư
                        </Link>
                      )}
                      {step.link && '.'}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button className={KEY_PRIMARY} disabled={downloading} onClick={() => void download()}>
                  {downloading ? 'Đang xuất ảnh…' : 'Tải thẻ về'}
                </Button>
                <Link className={buttonClass('outline', KEY_OUTLINE)} to="/portal/profile?edit=1">
                  Đổi ảnh chân dung
                </Link>
              </div>
              {downloadError && (
                <p role="alert" className="mt-2 text-[15px] font-bold text-apc-red">
                  Không xuất được ảnh thẻ. Bạn thử lại nhé.
                </p>
              )}
              <p className="mt-4 text-[14px] text-muted">
                Lộ link hoặc in nhầm thẻ?{' '}
                <button type="button" className="font-bold text-apc-blue underline" onClick={() => setConfirming(true)}>
                  Đổi mã chia sẻ
                </button>
              </p>
            </aside>
          </div>
        )}
      </AsyncState>
      <ConfirmDialog
        open={confirming}
        title="Đổi mã chia sẻ?"
        description="Link và mã QR cũ sẽ không mở được hồ sơ của bạn nữa. Thẻ đã in hay đã gửi cho ai cần cập nhật lại."
        confirmLabel="Đổi mã"
        reason="none"
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          setRotated(await api<Card>('/portal/me/card/rotate', { method: 'POST' }))
          setConfirming(false)
        }}
      />
    </main>
  )
}
